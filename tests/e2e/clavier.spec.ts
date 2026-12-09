import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Une partie entière au clavier, sans souris ni doigt (projet « bureau ») :
 * menus au Tab/Entrée, balcons aux flèches, raccourcis de la pause, visée de l'Éclat.
 */
type Win = { __kevspire: { session: { selected: number; speed: number; state: { slots: ({ kind: string; level: number } | null)[]; phase: string; abilities: Record<'eclat' | 'rafale', { cooldown: number }> } } } };
const session = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as Win).__kevspire.session;
  return { selected: s.selected, speed: s.speed, phase: s.state.phase, towers: s.state.slots.filter(Boolean).length, eclat: s.state.abilities.eclat.cooldown, rafale: s.state.abilities.rafale.cooldown };
});
const gold = async (page: Page) => Number(await page.getByTestId('or').textContent());
const focusedTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? null);

/** Appuie sur Tab jusqu'à ce que l'élément voulu ait le focus (échoue après 20 appuis). */
async function tabTo(page: Page, testid: string): Promise<void> {
  for (let i = 0; i < 20; i++) {
    if (await focusedTestId(page) === testid) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`${testid} jamais atteint au clavier`);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Tour Ultime/);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
});

test('au clavier : du titre à la première vague sans toucher la souris', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await tabTo(page, 'jouer');
  await page.keyboard.press('Enter');
  await tabTo(page, 'niveau-1');
  await page.keyboard.press('Enter');

  // Lumi : la bulle a le focus, Entrée fait continuer.
  await expect(page.getByTestId('dialogue')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dialogue')).toHaveCount(0);

  // Flèche droite : premier balcon, menu ouvert, focus sur une tourelle. Entrée = aperçu, Entrée = construire.
  const start = await gold(page);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('construire-baliste')).toBeVisible();
  await expect(page.getByTestId('construire-baliste')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.fiche')).toContainText('Touche encore pour construire');
  await page.keyboard.press('Enter');
  await expect.poll(() => gold(page)).toBe(start - 60);
  expect((await session(page)).towers).toBe(1);

  // Le même balcon revient au clavier : fiche de la tourelle, focus sur « améliorer » (jamais sur « vendre »).
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('fiche-tourelle')).toBeVisible();
  await expect(page.getByTestId('ameliorer')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fiche-tourelle')).toHaveCount(0);

  // Balcon suivant puis précédent : on circule sans rien construire.
  await page.keyboard.press('ArrowRight');
  const first = (await session(page)).selected;
  await page.keyboard.press('ArrowRight');
  expect((await session(page)).selected).not.toBe(first);
  await page.keyboard.press('ArrowLeft');
  expect((await session(page)).selected).toBe(first);
  await page.keyboard.press('Escape');

  // F : vitesse ; V : appeler la vague ; la fiche de la nouvelle Brumâme se ferme avec Échap.
  await page.keyboard.press('f');
  expect((await session(page)).speed).toBe(2);
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  expect((await session(page)).speed).toBe(1);
  await page.keyboard.press('v');
  await expect(page.getByTestId('nouvelle-brumame')).toBeVisible();
  await expect(page.getByTestId('compris')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('nouvelle-brumame')).toHaveCount(0);
  expect((await session(page)).phase).toBe('wave');

  // 1 : visée de l'Éclat avec réticule ; Entrée frappe au centre. 2 : Rafale.
  await page.keyboard.press('1');
  await expect(page.getByTestId('indice')).toContainText('Entrée');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('indice')).toBeHidden();
  expect((await session(page)).eclat).toBeGreaterThan(0);
  await page.keyboard.press('2');
  expect((await session(page)).rafale).toBeGreaterThan(0);

  // P : pause, focus sur « Continuer », Tab reste dans la fenêtre, raccourcis affichés ; Échap reprend.
  await page.keyboard.press('p');
  const pause = page.getByTestId('pause-modale');
  await expect(pause).toBeVisible();
  await expect(pause).toHaveAttribute('role', 'dialog');
  await expect(page.getByTestId('continuer')).toBeFocused();
  await expect(page.getByTestId('raccourcis')).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press(i % 2 ? 'Shift+Tab' : 'Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="pause-modale"]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(pause).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('au clavier : Échap annule la visée, puis ouvre et ferme la pause', async ({ page }) => {
  await page.goto('/?level=1&seed=3');
  await expect(page.getByTestId('dialogue')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dialogue')).toHaveCount(0);
  await page.keyboard.press('v');
  // Attendre la fiche : un Échap trop tôt ouvrirait la pause (la Brumâme n'est pas encore apparue).
  await expect(page.getByTestId('compris')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('nouvelle-brumame')).toHaveCount(0);
  await page.keyboard.press('&');
  await expect(page.getByTestId('pouvoir-eclat')).toHaveClass(/actif/);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pouvoir-eclat')).not.toHaveClass(/actif/);
  expect((await session(page)).eclat).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-modale')).toBeVisible();
  // Pendant la pause, les raccourcis de jeu ne font rien.
  await page.keyboard.press('2');
  expect((await session(page)).rafale).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-modale')).toHaveCount(0);
});

test('au clavier : le choix de l’étage se fait au Tab et à l’Entrée, Échap ne le saute pas', async ({ page }) => {
  // Une baliste posée au clavier, vague appelée en accéléré (×16) jusqu'au choix du nouvel étage.
  await page.goto('/?level=1&seed=1&speed=16');
  await expect(page.getByTestId('dialogue')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('construire-baliste')).toHaveCount(0);
  await page.keyboard.press('v');
  await expect(page.getByTestId('compris')).toBeFocused();
  await page.keyboard.press('Enter');
  const choice = page.getByTestId('choix-etage');
  await expect(choice).toBeVisible({ timeout: 60_000 });
  await expect(choice).toHaveAttribute('aria-modal', 'true');
  // Échap ne fait pas sauter le choix : il faut choisir un étage.
  await page.keyboard.press('Escape');
  await expect(choice).toBeVisible();
  await expect(page.getByTestId('etage-0')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('etage-1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(choice).toHaveCount(0);
});
