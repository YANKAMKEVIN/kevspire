import type { Page } from '@playwright/test';
import sharp from 'sharp';

/**
 * Mesure réelle du contraste des textes à l'écran : chaque texte est rendu transparent le temps
 * d'une capture, on lit les pixels du fond sous lui (décor, dégradés et flous compris), puis on
 * compose sa couleur (alpha et opacités des parents inclus) sur ce fond. Rapport WCAG.
 */
interface TextBox {
  text: string;
  where: string;
  color: [number, number, number];
  alpha: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const lum = (c: number[]): number => {
  const f = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!);
};
const ratio = (a: number[], b: number[]): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** Éléments vivants masqués pendant la mesure : lucioles au hasard et bandeau de vague qui passe. */
const MASK = '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; animation-play-state: paused !important; caret-color: transparent !important; } .lucioles, .bandeau { visibility: hidden !important; }';

async function textBoxes(page: Page): Promise<TextBox[]> {
  return page.evaluate(() => {
    const out: TextBox[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (!text || !el) continue;
      // Éléments inactifs (bouton grisé, niveau verrouillé) et bandeau de passage : hors mesure.
      if (el.closest('[disabled], .off, .verrou, .bandeau')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      let opacity = 1;
      let hidden = false;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        opacity *= Number(s.opacity);
        if (s.display === 'none' || s.visibility === 'hidden') hidden = true;
      }
      const cs = getComputedStyle(el);
      const fill = (cs.webkitTextFillColor.match(/[\d.]+/g) ?? []).map(Number);
      const col = (cs.color.match(/[\d.]+/g) ?? []).map(Number);
      // Texte en dégradé (logo) : pas de couleur unie à mesurer.
      if (hidden || (fill[3] ?? 1) === 0) continue;
      out.push({ text: text.slice(0, 32), where: `${el.tagName.toLowerCase()}.${el.className}`, color: [col[0] ?? 0, col[1] ?? 0, col[2] ?? 0], alpha: (col[3] ?? 1) * opacity, x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return out;
  });
}

export interface ContrastReport {
  /** Nombre de textes mesurés. */
  count: number;
  /** Plus faible contraste mesuré. */
  min: number;
  /** Textes sous le seuil, avec leur rapport. */
  low: string[];
}

/** Contraste de tous les textes visibles (10e centile des pixels du fond : une étincelle isolée ne compte pas). */
export async function measureContrast(page: Page, threshold = 4.5): Promise<ContrastReport> {
  const boxes = await textBoxes(page);
  const style = await page.addStyleTag({ content: MASK });
  let png: Buffer;
  try {
    png = await page.screenshot({ scale: 'css' });
  } finally {
    await style.evaluate((e) => (e as Element).remove());
  }
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const report: ContrastReport = { count: 0, min: 21, low: [] };
  for (const t of boxes) {
    const ratios: number[] = [];
    const x1 = Math.min(info.width - 1, Math.ceil(t.x + t.w));
    // La boîte d'une ligne dépasse l'encre des lettres (interligne) : on mesure son cœur, pas le
    // liseré d'une étiquette qui l'effleure en haut et en bas.
    const inset = t.h * 0.15;
    const y1 = Math.min(info.height - 1, Math.floor(t.y + t.h - inset));
    for (let y = Math.max(0, Math.ceil(t.y + inset)); y <= y1; y += 2) {
      for (let x = Math.max(0, Math.floor(t.x)); x <= x1; x += 2) {
        const i = (y * info.width + x) * info.channels;
        const bg = [data[i]!, data[i + 1]!, data[i + 2]!];
        ratios.push(ratio(t.color.map((v, k) => v * t.alpha + bg[k]! * (1 - t.alpha)), bg));
      }
    }
    if (ratios.length === 0) continue;
    ratios.sort((a, b) => a - b);
    const r = ratios[Math.floor(ratios.length * 0.1)]!;
    report.count++;
    report.min = Math.min(report.min, r);
    if (r < threshold) report.low.push(`${r.toFixed(2)}:1 « ${t.text} » (${t.where})`);
  }
  return report;
}

/** Cibles tactiles visibles de moins de 44 × 44 px. */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, [role=button], input:not([type=file]), a[href]')) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      if (b.width < 44 || b.height < 44) bad.push(`${el.dataset.testid ?? el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 20)} ${Math.round(b.width)}×${Math.round(b.height)}`);
    }
    return bad;
  });
}
