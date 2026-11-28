import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

/**
 * Mesure de perf automatisée, dans Chromium (Pixel 7 émulé), sur une vraie partie :
 * le bot joue le niveau 9 (le plus chargé) pendant une fenêtre de mesure.
 * - Travail par image : temps passé dans `session.frame` (simulation + rendu + HUD).
 * - Allocations : profileur d'échantillonnage du tas V8 (objets ramassés compris),
 *   rapporté au nombre d'images.
 * Les seuils sont larges (machines de CI lentes, rendu logiciel) : ils attrapent une
 * régression grossière, pas une variation de quelques pourcents. Les chiffres sont
 * écrits dans test-results/perf.json et joints au rapport.
 *
 * Ce n'est pas une mesure sur un vrai téléphone : le processeur reste celui de la machine.
 */

const WARMUP_MS = 6000;
const WINDOW_MS = 8000;
const MAX_P95_WORK_MS = 25;
// Mesuré en local : ~34 Ko par image (dont l’essentiel vient des appels Canvas eux-mêmes).
const MAX_KB_PER_FRAME = 70;

type Probe = { times: number[] };
type Win = {
  __kevspire: { app: { frames: number }; session: { frame(dt: number): void; state: { enemies: unknown[]; projectiles: unknown[]; phase: string } } | null };
  __probe?: Probe;
};

const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

test('perf : travail par image et allocations pendant une vague chargée (niveau 9)', async ({ page }, info) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?level=9&bot=1&speed=2&seed=5');
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).__kevspire?.session !== null), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(WARMUP_MS);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  await page.evaluate(() => {
    const w = window as unknown as Win;
    const s = w.__kevspire.session!;
    const probe: Probe = { times: [] };
    w.__probe = probe;
    const original = s.frame.bind(s);
    s.frame = (dt: number) => {
      const t0 = performance.now();
      original(dt);
      probe.times.push(performance.now() - t0);
    };
  });
  const framesBefore = await page.evaluate(() => (window as unknown as Win).__kevspire.app.frames);
  await cdp.send('HeapProfiler.startSampling', {
    samplingInterval: 512,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await page.waitForTimeout(WINDOW_MS);
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const result = await page.evaluate(() => {
    const w = window as unknown as Win;
    return {
      frames: w.__kevspire.app.frames,
      times: w.__probe!.times,
      enemies: w.__kevspire.session?.state.enemies.length ?? 0,
      phase: w.__kevspire.session?.state.phase ?? '?',
    };
  });

  let bytes = 0;
  for (const s of profile.samples) bytes += s.size;
  const frames = result.frames - framesBefore;
  const sorted = [...result.times].sort((a, b) => a - b);
  const report = {
    frames,
    fps: Math.round((frames / WINDOW_MS) * 1000),
    workMs: { p50: +pct(sorted, 0.5).toFixed(2), p95: +pct(sorted, 0.95).toFixed(2), max: +(sorted.at(-1) ?? 0).toFixed(2) },
    kbPerFrame: +(bytes / 1024 / Math.max(1, frames)).toFixed(2),
    enemiesAtEnd: result.enemies,
    phaseAtEnd: result.phase,
  };
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/perf.json', JSON.stringify(report, null, 2));
  await info.attach('perf.json', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  console.log('perf', JSON.stringify(report));

  expect(frames).toBeGreaterThan(60);
  expect(report.workMs.p95).toBeLessThan(MAX_P95_WORK_MS);
  expect(report.kbPerFrame).toBeLessThan(MAX_KB_PER_FRAME);
});
