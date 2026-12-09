import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * À la manette seule (projet « bureau ») : une manette simulée remplace navigator.getGamepads,
 * on appuie sur ses boutons comme un joueur (appui tenu deux images, puis relâché).
 */
const BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, start: 9, haut: 12, bas: 13, gauche: 14, droite: 15 } as const;
type Btn = keyof typeof BTN;
type FakePad = { buttons: { pressed: boolean; value: number }[]; axes: number[] };
type Win = {
  __pad: FakePad;
  __kevspire: { app: { frames: number }; session: { selected: number; speed: number; state: { slots: unknown[]; phase: string; abilities: Record<'eclat' | 'rafale', { cooldown: number }> } } | null };
};

const frames = (page: Page) => page.evaluate(() => (window as unknown as Win).__kevspire.app.frames);

/** Attend que la boucle du jeu ait dessiné `n` images (la manette est lue à chaque image). */
async function waitFrames(page: Page, n: number): Promise<void> {
  const start = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThanOrEqual(start + n);
}

async function press(page: Page, b: Btn): Promise<void> {
  await page.evaluate((i) => { const p = (window as unknown as Win).__pad.buttons[i]!; p.pressed = true; p.value = 1; }, BTN[b]);
  await waitFrames(page, 2);
  await page.evaluate((i) => { const p = (window as unknown as Win).__pad.buttons[i]!; p.pressed = false; p.value = 0; }, BTN[b]);
  await waitFrames(page, 2);
}

/** Appuie sur la croix vers le bas jusqu'à ce que l'élément voulu ait le focus (20 appuis au plus). */
async function padTo(page: Page, testid: string): Promise<void> {
  for (let i = 0; i < 20; i++) {
    if (await page.evaluate(() => document.activeElement?.getAttribute('data-testid')) === testid) return;
    await press(page, 'bas');
  }
  throw new Error(`${testid} jamais atteint à la manette`);
}

const session = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as Win).__kevspire.session!;
  return { selected: s.selected, speed: s.speed, phase: s.state.phase, towers: s.state.slots.filter(Boolean).length, eclat: s.state.abilities.eclat.cooldown, rafale: s.state.abilities.rafale.cooldown };
});
const gold = async (page: Page) => Number(await page.getByTestId('or').textContent());

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { id: 'manette de test', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as unknown as Win).__pad = pad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null] });
  });
  await page.goto('/');
  await expect(page).toHaveTitle(/Tour Ultime/);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('gamepadconnected')));
});

test('à la manette : menus, construction, vague, pouvoirs et pause sans clavier ni souris', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Titre → niveaux → niveau 1 : la croix promène le focus (anneau visible), A valide.
  await padTo(page, 'jouer');
  const outline = await page.getByTestId('jouer').evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe('solid');
  await press(page, 'a');
  await padTo(page, 'niveau-1');
  await press(page, 'a');

  // Lumi : A fait continuer.
  await expect(page.getByTestId('dialogue')).toBeVisible();
  await press(page, 'a');
  await expect(page.getByTestId('dialogue')).toHaveCount(0);

  // Croix droite : premier balcon, menu ouvert sur la baliste ; A = aperçu, A = construire.
  const start = await gold(page);
  await press(page, 'droite');
  await expect(page.getByTestId('construire-baliste')).toBeFocused();
  await press(page, 'a');
  await expect(page.locator('.fiche')).toContainText('Touche encore pour construire');
  await press(page, 'a');
  await expect.poll(() => gold(page)).toBe(start - 60);
  expect((await session(page)).towers).toBe(1);

  // Menu de tourelle : la croix reste dedans ; RB change de balcon, B ferme le menu.
  await press(page, 'droite');
  await expect(page.getByTestId('ameliorer')).toBeFocused();
  const first = (await session(page)).selected;
  await press(page, 'rb');
  expect((await session(page)).selected).not.toBe(first);
  await press(page, 'lb');
  expect((await session(page)).selected).toBe(first);
  await press(page, 'b');
  await expect(page.getByTestId('fiche-tourelle')).toHaveCount(0);
  expect((await session(page)).selected).toBe(-1);

  // Y : vitesse ; X : vague ; la fiche de la nouvelle Brumâme se ferme avec A.
  await press(page, 'y');
  expect((await session(page)).speed).toBe(2);
  await press(page, 'y');
  await press(page, 'y');
  expect((await session(page)).speed).toBe(1);
  await press(page, 'x');
  await expect(page.getByTestId('nouvelle-brumame')).toBeVisible();
  await expect(page.getByTestId('compris')).toBeFocused();
  await press(page, 'a');
  await expect(page.getByTestId('nouvelle-brumame')).toHaveCount(0);
  expect((await session(page)).phase).toBe('wave');

  // LT : visée de l'Éclat (aide adaptée à la manette), A frappe au réticule ; RT : Rafale.
  await press(page, 'lt');
  await expect(page.getByTestId('indice')).toContainText('A : frapper');
  await press(page, 'a');
  await expect(page.getByTestId('indice')).toBeHidden();
  expect((await session(page)).eclat).toBeGreaterThan(0);
  await press(page, 'rt');
  expect((await session(page)).rafale).toBeGreaterThan(0);

  // Start : pause avec l'aide-mémoire de la manette ; la croix reste dans la fenêtre ; Start reprend.
  await press(page, 'start');
  const pause = page.getByTestId('pause-modale');
  await expect(pause).toBeVisible();
  await expect(page.getByTestId('raccourcis-manette')).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await press(page, i % 2 ? 'haut' : 'bas');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="pause-modale"]'))).toBe(true);
  }
  await press(page, 'start');
  await expect(pause).toHaveCount(0);

  // B ouvre la pause, B la referme.
  await press(page, 'b');
  await expect(pause).toBeVisible();
  await press(page, 'b');
  await expect(pause).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('à la manette : B revient au titre, les réglages se règlent à la croix et sont gardés', async ({ page }) => {
  await padTo(page, 'reglages');
  await press(page, 'a');
  const volume = page.getByRole('slider').first();
  await expect(volume).toBeVisible();
  // Descendre jusqu'au premier curseur, puis le baisser de deux crans.
  for (let i = 0; i < 20 && !(await volume.evaluate((el) => el === document.activeElement)); i++) await press(page, 'bas');
  await expect(volume).toBeFocused();
  const before = Number(await volume.inputValue());
  await press(page, 'gauche');
  await press(page, 'gauche');
  expect(Number(await volume.inputValue())).toBe(before - 20);
  await press(page, 'b');
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  // Le réglage a été sauvegardé.
  await page.reload();
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await page.getByTestId('reglages').click();
  expect(Number(await page.getByRole('slider').first().inputValue())).toBe(before - 20);
});

test('à la manette : la souris ou le doigt effacent l’anneau de focus de la manette', async ({ page }) => {
  await press(page, 'bas');
  await expect(page.locator('html')).toHaveClass(/manette/);
  await page.mouse.click(5, 5);
  await expect(page.locator('html')).not.toHaveClass(/manette/);
});
