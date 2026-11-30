import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Petits téléphones et paysage : chaque bouton visible reste dans l'écran et fait au moins 44 px
 * dans les deux sens (cible du doigt), sur les menus comme en partie.
 */
async function audit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bad: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`débord horizontal ${document.documentElement.scrollWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>('button, [role=button], input:not([type=file]), a[href]')) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      const name = el.dataset.testid ?? el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 20);
      if (b.width < 44 || b.height < 44) bad.push(`${name} ${Math.round(b.width)}×${Math.round(b.height)}`);
      if (b.left < 0 || b.right > innerWidth + 0.5) bad.push(`${name} coupé (${Math.round(b.left)} → ${Math.round(b.right)})`);
    }
    return bad;
  });
}

const tailles = [
  { nom: 'iPhone SE (320 px)', viewport: { width: 320, height: 568 } },
  { nom: 'Android 360 px', viewport: { width: 360, height: 740 } },
  { nom: 'Pixel 7 couché', viewport: { width: 915, height: 412 } },
];

for (const t of tailles) {
  test(`cibles ≥ 44 px et rien de coupé : ${t.nom}`, async ({ page }) => {
    await page.setViewportSize(t.viewport);
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByTestId('ecran-titre')).toBeVisible();
    const vus: Record<string, string[]> = {};
    vus.titre = await audit(page);
    for (const ecran of ['jouer', 'atelier', 'bestiaire', 'reglages']) {
      await page.getByTestId(ecran).click();
      await expect(page.getByTestId('retour')).toBeVisible();
      vus[ecran] = await audit(page);
      await page.getByTestId('retour').click();
    }
    await page.getByTestId('jouer').click();
    await page.getByTestId('niveau-1').click();
    await page.getByTestId('dialogue').click();
    await expect(page.getByTestId('vitesse')).toBeVisible();
    vus.partie = await audit(page);
    await page.getByTestId('pause').click();
    await expect(page.getByTestId('pause-modale')).toBeVisible();
    vus.pause = await audit(page);
    expect(vus).toEqual({ titre: [], jouer: [], atelier: [], bestiaire: [], reglages: [], partie: [], pause: [] });
  });
}

test('réglages : choisir la qualité ou les vibrations garde le focus sur le bouton', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('reglages').click();
  await page.getByTestId('qualite-eco').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('qualite-eco')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('qualite-eco')).toBeFocused();
  await page.getByRole('button', { name: 'Vibrations' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Vibrations' })).toBeFocused();
});
