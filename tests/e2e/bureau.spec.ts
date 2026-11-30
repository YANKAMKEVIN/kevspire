import { expect, test } from '@playwright/test';
import { freshStart, shot } from './captures';

/** Captures de référence sur ordinateur (1280×720) : le jeu reste lisible sur un écran large. */

test('captures bureau : titre, niveaux, partie et pause avec les raccourcis clavier', async ({ page }) => {
  await freshStart(page);
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await shot(page, 'titre');
  await page.getByTestId('jouer').click();
  await expect(page.getByTestId('niveau-1')).toBeVisible();
  await shot(page, 'niveaux');
  await page.getByTestId('niveau-1').click();
  await page.getByTestId('dialogue').click();
  await expect(page.getByTestId('dialogue')).toHaveCount(0);
  await shot(page, 'partie-hud');
  await page.keyboard.press('p');
  await expect(page.getByTestId('raccourcis')).toBeVisible();
  await shot(page, 'partie-pause');
});
