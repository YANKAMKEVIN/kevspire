import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

type Win = {
  __kevspire: {
    app: { save: { levels: Record<string, unknown>; upgrades: unknown; run: unknown; bestEndlessWave: number } };
    session: { state: { slots: unknown[]; time: number; phase: string; lives: number }; replay: { entries: unknown[] }; slotScreen(n: number): { x: number; y: number } } | null;
  };
};

/** Progression telle que l'application la garde (étoiles, améliorations, record). */
const progress = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as Win).__kevspire.app.save;
  return JSON.stringify({ levels: s.levels, upgrades: s.upgrades, best: s.bestEndlessWave });
});

/** Clique « Exporter le rejeu » et renvoie le fichier téléchargé (nom et contenu). */
async function exportReplay(page: Page): Promise<{ name: string; text: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('exporter-rejeu').click()]);
  const path = await download.path();
  return { name: download.suggestedFilename(), text: await readFile(path, 'utf8') };
}

/** Réglages › Ouvrir un rejeu, avec le contenu donné. */
async function openReplay(page: Page, text: string): Promise<void> {
  await page.getByTestId('fichier-rejeu').setInputFiles({ name: 'rejeu.json', mimeType: 'application/json', buffer: Buffer.from(text) });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
});

test('rejeu d’une victoire : exporter, vérifier, revoir sans toucher la progression', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?level=1&bot=1&speed=16&seed=7');
  await expect(page.getByTestId('victoire')).toBeVisible({ timeout: 120_000 });
  const file = await exportReplay(page);
  expect(file.name).toMatch(/^kevspire-rejeu-niveau-1-[\d-]+\.json$/);
  const json = JSON.parse(file.text) as { format: string; replay: { entries: unknown[]; endHash: string } };
  expect(json.format).toBe('kevspire-rejeu');
  expect(json.replay.entries.length).toBeGreaterThan(5);
  expect(json.replay.endHash).not.toBe('');

  await page.getByTestId('menu').click();
  await page.getByTestId('retour').click();
  const before = await progress(page);
  await page.getByTestId('reglages').click();
  await openReplay(page, file.text);
  const result = page.getByTestId('rejeu-resultat');
  await expect(result).toHaveAttribute('data-etat', 'fidele');
  await expect(result).toContainText('Niveau 1');
  await expect(result).toContainText('victoire');

  await page.getByTestId('revoir-rejeu').click();
  await expect(page.getByTestId('or')).toBeVisible();
  // Le rappel « tu regardes un rejeu » est là dès le début (il n'apparaissait qu'en changeant de vitesse).
  await expect(page.getByTestId('indice')).toContainText('Rejeu');
  // Lecture seule : toucher un balcon n'ouvre aucun menu de construction.
  await page.waitForTimeout(300);
  const p = await page.evaluate(() => (window as unknown as Win).__kevspire.session!.slotScreen(3));
  await page.mouse.click(p.x, p.y - 10);
  await expect(page.getByTestId('construire-baliste')).toHaveCount(0);

  await expect(page.getByTestId('fin-rejeu')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('fin-rejeu')).toContainText('Victoire');
  await expect(page.getByTestId('victoire')).toHaveCount(0);
  expect(await progress(page)).toBe(before);
  expect(await page.evaluate(() => (window as unknown as Win).__kevspire.app.save.run)).toBeNull();

  await page.getByTestId('retour-reglages').click();
  await expect(page.getByTestId('ouvrir-rejeu')).toBeVisible();
  expect(errors).toEqual([]);
});

test('rejeu exporté depuis la pause : la partie revue s’arrête au même endroit', async ({ page }) => {
  await page.goto('/?level=2&seed=3');
  await page.getByTestId('dialogue').click();
  const p = await page.evaluate(() => (window as unknown as Win).__kevspire.session!.slotScreen(0));
  await page.mouse.click(p.x, p.y - 10);
  await page.getByTestId('construire-baliste').click();
  await page.getByTestId('construire-baliste').click();
  await page.getByTestId('appel-vague').click();
  await expect(page.getByTestId('nouvelle-brumame')).toBeVisible();
  await page.getByTestId('compris').click();
  await page.waitForTimeout(1500);
  await page.getByTestId('pause').click();
  const file = await exportReplay(page);
  const json = JSON.parse(file.text) as { replay: { entries: { cmd: { c: string } }[] } };
  expect(json.replay.entries.map((e) => e.cmd.c)).toEqual(['build', 'callWave']);
  // L'export ne met pas fin à la partie : on peut reprendre.
  await page.getByTestId('continuer').click();
  await expect(page.getByTestId('pause-modale')).toHaveCount(0);
  const entries = await page.evaluate(() => (window as unknown as Win).__kevspire.session!.replay.entries.length);
  expect(entries).toBe(2);

  await page.goto('/?speed=8');
  await page.getByTestId('reglages').click();
  await openReplay(page, file.text);
  await expect(page.getByTestId('rejeu-resultat')).toHaveAttribute('data-etat', 'fidele');
  await expect(page.getByTestId('rejeu-resultat')).toContainText('partie en cours');
  await page.getByTestId('revoir-rejeu').click();
  await expect(page.getByTestId('fin-rejeu')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('fin-rejeu')).toContainText('arrêté en cours de partie');
  const towers = await page.evaluate(() => (window as unknown as Win).__kevspire.session!.state.slots.filter(Boolean).length);
  expect(towers).toBe(1);
  // « Revoir » relance la même partie depuis le début.
  await page.getByTestId('revoir').click();
  await expect(page.getByTestId('fin-rejeu')).toHaveCount(0);
  await expect(page.getByTestId('fin-rejeu')).toBeVisible({ timeout: 60_000 });
});

test('un fichier abîmé ou trafiqué est refusé ou signalé, sans planter', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByTestId('reglages').click();
  const result = page.getByTestId('rejeu-resultat');

  await openReplay(page, 'pas du json');
  await expect(result).toHaveAttribute('data-etat', 'refuse');
  await expect(result).toContainText('Rejeu refusé');
  await expect(page.getByTestId('revoir-rejeu')).toHaveCount(0);

  await openReplay(page, JSON.stringify({ format: 'autre-jeu', replay: {} }));
  await expect(result).toContainText('pas un rejeu de Tour Ultime');

  // Un vrai rejeu (partie neuve, aucune commande) dont l'empreinte a été modifiée.
  await page.goto('/?level=1&seed=1');
  await page.getByTestId('dialogue').click();
  await page.getByTestId('pause').click();
  const file = await exportReplay(page);
  const raw = JSON.parse(file.text) as { replay: { endHash: string } };
  raw.replay.endHash = 'trafique';
  await page.goto('/');
  await page.getByTestId('reglages').click();
  await openReplay(page, JSON.stringify(raw));
  await expect(result).toHaveAttribute('data-etat', 'divergent');
  await expect(result).toContainText('empreinte');
  expect(errors).toEqual([]);
});
