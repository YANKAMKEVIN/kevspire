import { expect, test } from '@playwright/test';
import { freshStart, shot, tapSlot } from './captures';

/** Captures de référence sur téléphone (Pixel 7) : chaque écran et chaque fenêtre du jeu. */

test('captures : écrans de menu', async ({ page }) => {
  await freshStart(page);
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await shot(page, 'titre');
  await page.getByTestId('jouer').click();
  await expect(page.getByTestId('niveau-1')).toBeVisible();
  await shot(page, 'niveaux');
  await page.getByTestId('retour').click();
  await page.getByTestId('atelier').click();
  await expect(page.getByTestId('eclats')).toBeVisible();
  await shot(page, 'atelier');
  await page.getByTestId('retour').click();
  await page.getByTestId('bestiaire').click();
  await shot(page, 'bestiaire');
  await page.getByTestId('retour').click();
  await page.getByTestId('reglages').click();
  await expect(page.getByTestId('ouvrir-rejeu')).toBeVisible();
  await shot(page, 'reglages');
});

test('captures : en partie (dialogue, menu radial, fiche, nouvelle Brumâme, pause, choix d’étage)', async ({ page }) => {
  await freshStart(page, '/?level=1&seed=1');
  await expect(page.getByTestId('dialogue')).toBeVisible();
  await shot(page, 'partie-dialogue');
  await page.getByTestId('dialogue').click();
  await expect(page.getByTestId('dialogue')).toHaveCount(0);
  await shot(page, 'partie-hud');

  await tapSlot(page, 0);
  await page.getByTestId('construire-baliste').click();
  await expect(page.locator('.fiche')).toBeVisible();
  await shot(page, 'partie-menu-radial');
  await page.getByTestId('construire-baliste').click();
  await tapSlot(page, 0);
  await expect(page.getByTestId('fiche-tourelle')).toBeVisible();
  await shot(page, 'partie-fiche-tourelle');
  await page.getByRole('button', { name: 'Fermer' }).click();

  await page.getByTestId('appel-vague').click();
  await expect(page.getByTestId('nouvelle-brumame')).toBeVisible();
  await shot(page, 'partie-nouvelle-brumame');
  await page.getByTestId('compris').click();

  await page.getByTestId('pause').click();
  await expect(page.getByTestId('pause-modale')).toBeVisible();
  await shot(page, 'partie-pause');
  await page.getByTestId('continuer').click();

  await page.getByTestId('vitesse').click();
  await page.getByTestId('vitesse').click();
  await expect(page.getByTestId('choix-etage')).toBeVisible({ timeout: 90_000 });
  await shot(page, 'partie-choix-etage');
});

test('captures : victoire', async ({ page }) => {
  await freshStart(page, '/?level=1&bot=1&speed=16&seed=1');
  await expect(page.getByTestId('victoire')).toBeVisible({ timeout: 120_000 });
  await shot(page, 'victoire');
});

test('captures : défaite', async ({ page }) => {
  await freshStart(page, '/?level=1&seed=1&speed=16');
  await page.getByTestId('dialogue').click();
  // Raccourci de test : le Cœur n'a plus qu'une vie et personne ne défend.
  await page.evaluate(() => { (window as unknown as { __kevspire: { session: { state: { lives: number } } } }).__kevspire.session.state.lives = 1; });
  await page.getByTestId('appel-vague').click();
  await page.getByTestId('compris').click();
  await expect(page.getByTestId('defaite')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'defaite');
});
