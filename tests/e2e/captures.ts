import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Captures de référence de l'interface (DOM). Le canvas vivant (tour, Brumâmes, particules)
 * et les lucioles placées au hasard sont masqués : on compare les écrans, menus et fenêtres.
 * Régénérer après un changement visible voulu : npx playwright test captures --update-snapshots
 */
export const HIDE_LIVE = '#game, .lucioles { visibility: hidden !important; } .bandeau { display: none !important; }';

export async function shot(page: Page, name: string): Promise<void> {
  // Souris hors de l'interface : aucun survol ne change l'image.
  await page.mouse.move(0, 0);
  // Masque posé le temps de la capture seulement : un canvas caché ne reçoit plus les touchers.
  await page.evaluate(async (css) => {
    const el = document.createElement('style');
    el.id = 'captures-masque';
    el.textContent = css;
    document.head.append(el);
    await document.fonts.ready;
  }, HIDE_LIVE);
  try {
    await expect(page).toHaveScreenshot(`${name}.png`);
  } finally {
    await page.evaluate(() => document.getElementById('captures-masque')?.remove());
  }
}

export async function freshStart(page: Page, path = '/'): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page).toHaveTitle(/Tour Ultime/);
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
}

/** Touche un balcon (position écran donnée par la session). */
export async function tapSlot(page: Page, slot: number): Promise<void> {
  const p = await page.evaluate((s) => (window as unknown as { __kevspire: { session: { slotScreen(n: number): { x: number; y: number } } } }).__kevspire.session.slotScreen(s), slot);
  await page.mouse.click(p.x, p.y - 10);
}
