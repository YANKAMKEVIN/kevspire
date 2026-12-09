import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { WIN_TITLES } from '../../src/meta/praise';
import { tapSlot } from './captures';
import { measureContrast, smallTargets } from './contraste';

/**
 * Grille tirée du top 10 mobile, mesurée sur le téléphone émulé : accueil à une seule grande languette sous
 * le pouce, deux touchers au plus avant de jouer, premier geste guidé par la main fantôme en moins
 * de 10 s (puis plus jamais), contrastes réels des textes, cibles d'au moins 44 px, victoire qui
 * arrive en file et défaite qui dit pourquoi.
 */
interface Win {
  __kevspire: {
    app: { screen: string; save: { tutorialDone: boolean } };
    session: { state: { phase: string; lives: number; slots: ({ kind: string } | null)[] } };
  };
}
const app = (page: Page) => page.evaluate(() => {
  const k = (window as unknown as Win).__kevspire;
  return { screen: k.app.screen, tutorialDone: k.app.save.tutorialDone };
});
const tower = (page: Page, slot: number) => page.evaluate((s) => (window as unknown as Win).__kevspire.session.state.slots[s]?.kind ?? null, slot);
/** Drapeau du tutoriel tel qu'il est écrit dans la sauvegarde (enveloppe { sum, data }). */
const savedFlag = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('kevspire.save');
  return raw ? (JSON.parse((JSON.parse(raw) as { data: string }).data) as { tutorialDone: boolean; version: number }) : null;
});

async function fresh(page: Page, path = '/'): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveTitle(/Tour Ultime/);
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
}

/** Aucun texte sous 4,5:1, aucune cible sous 44 px sur l'écran affiché. */
async function checkScreen(page: Page, name: string): Promise<void> {
  const c = await measureContrast(page);
  expect(c.count, `${name} : des textes ont été mesurés`).toBeGreaterThan(0);
  expect(c.low, `${name} : textes sous 4,5:1`).toEqual([]);
  expect(await smallTargets(page), `${name} : cibles sous 44 px`).toEqual([]);
}

for (const vp of [{ width: 412, height: 915 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
  test(`grille : accueil à un seul gros bouton sous le pouce (${vp.width} × ${vp.height})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await fresh(page);
    await expect(page.getByTestId('ecran-titre')).toBeVisible();
    // Une seule languette d'action, orange ; le reste (niveaux, atelier, bestiaire, réglages) : quatre onglets du livre.
    const hero = page.locator('[data-principal]');
    await expect(hero).toHaveCount(1);
    await expect(hero).toHaveText('Déplier');
    await expect(page.locator('[data-testid="ecran-titre"] .btn')).toHaveCount(1);
    await expect(page.locator('[data-testid="ecran-titre"] .onglet')).toHaveCount(4);
    // L'orange est la seule couleur d'action : en aplat (plus aucun dégradé), et jamais sur un onglet.
    expect(await hero.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backgroundImage])).toEqual(['rgb(245, 138, 42)', 'none']);
    for (const b of await page.locator('.onglet').all()) {
      const [couleur, image] = await b.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backgroundImage]);
      expect(couleur).not.toBe('rgb(245, 138, 42)');
      expect(image).toBe('none');
    }
    // Centré entre 72 et 79 % de la hauteur, au moins 240 × 52.
    const b = (await hero.boundingBox())!;
    const centre = (b.y + b.height / 2) / vp.height;
    expect(centre).toBeGreaterThanOrEqual(0.72);
    expect(centre).toBeLessThanOrEqual(0.79);
    expect(b.width).toBeGreaterThanOrEqual(240);
    expect(b.height).toBeGreaterThanOrEqual(52);
    expect(Math.abs(b.x + b.width / 2 - vp.width / 2)).toBeLessThanOrEqual(1);
    // Rien ne se chevauche ni ne déborde.
    const small = await page.locator('.onglet').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { top: number; left: number; right: number; bottom: number }));
    for (const s of small) {
      expect(s.top).toBeGreaterThan(b.y + b.height + 5);
      expect(s.left).toBeGreaterThanOrEqual(0);
      expect(s.right).toBeLessThanOrEqual(vp.width);
      expect(s.bottom).toBeLessThanOrEqual(vp.height);
    }
    await checkScreen(page, 'accueil');
  });
}

test('grille : deux touchers avant de jouer, premier geste guidé en moins de 10 s, puis la main disparaît pour de bon', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await fresh(page);
  const t0 = Date.now();
  await page.goto('/');
  let taps = 0;

  // Toucher 1 : « Déplier » lance le niveau 1, sans carte ni écran intermédiaire.
  await page.locator('[data-principal]').tap();
  taps++;
  await expect(page.getByTestId('dialogue')).toBeVisible();
  expect((await app(page)).screen).toBe('jeu');
  await expect(page.getByTestId('guide')).toBeHidden();
  // Toucher 2 : la phrase de Lumi (une seule bulle, pas un mur de texte).
  expect((await page.locator('.dialogue .bulle').innerText()).length).toBeLessThan(200);
  await page.getByTestId('dialogue').tap();
  taps++;
  await expect(page.getByTestId('dialogue')).toHaveCount(0);

  // La main fantôme désigne un balcon : cible éclairée, reste assombri, consigne courte.
  const guide = page.getByTestId('guide');
  const hand = page.getByTestId('main-guide');
  await expect(hand).toBeVisible();
  await expect(guide).toHaveAttribute('data-etape', 'balcon');
  await expect(page.getByTestId('consigne-guide')).toHaveText('Touche ce balcon');
  expect(await hand.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  expect(await page.locator('.tuto-cible').evaluate((el) => getComputedStyle(el).boxShadow)).toContain('rgba(10, 8, 28, 0.5)');
  const view = page.viewportSize()!;
  const hb = (await hand.boundingBox())!;
  expect(hb.y).toBeGreaterThan(0);
  expect(hb.y + hb.height).toBeLessThan(view.height);
  // La consigne (encre sur bandelette anis) est lisible.
  const label = await page.getByTestId('consigne-guide').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(label).toEqual(['rgb(42, 22, 69)', 'rgb(185, 227, 75)']);

  // Premier geste : toucher en plein sur la main ouvre le balcon (elle ne vole aucun toucher).
  await page.touchscreen.tap(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await expect(page.getByTestId('construire-baliste')).toBeVisible();
  expect(Date.now() - t0, 'premier geste de jeu en moins de 10 s').toBeLessThan(10_000);
  expect(taps, 'touchers avant de jouer').toBeLessThanOrEqual(2);

  // La main passe sur la Baliste (aperçu), puis sur sa confirmation : on touche le bout de son doigt.
  const fingertip = async () => {
    const r = (await hand.boundingBox())!;
    const down = (await hand.getAttribute('data-sens')) === 'bas';
    return { x: r.x + 15, y: down ? r.y + r.height - 4 : r.y + 4 };
  };
  await expect(guide).toHaveAttribute('data-etape', 'tourelle');
  await expect(page.getByTestId('consigne-guide')).toHaveText('Choisis la Baliste');
  await expect(page.getByTestId('construire-baliste')).toBeVisible();
  // L'éventail finit de s'ouvrir (rebond) avant que la main ne se pose.
  await page.waitForTimeout(450);
  let p = await fingertip();
  await page.touchscreen.tap(p.x, p.y);
  await expect(guide).toHaveAttribute('data-etape', 'construire');
  await expect(page.locator('.fiche')).toContainText('Touche encore pour construire');
  // La fiche ne recouvre jamais l'éventail.
  const fiche = (await page.locator('.fiche').boundingBox())!;
  const baliste = (await page.getByTestId('construire-baliste').boundingBox())!;
  expect(fiche.y + fiche.height <= baliste.y || fiche.y >= baliste.y + baliste.height).toBe(true);
  expect((await app(page)).tutorialDone).toBe(false);
  p = await fingertip();
  await page.touchscreen.tap(p.x, p.y);
  await expect.poll(() => tower(page, 2)).toBe('baliste');

  // Premier geste accompli : le drapeau est écrit dans la sauvegarde versionnée.
  expect((await app(page)).tutorialDone).toBe(true);
  await expect.poll(async () => (await savedFlag(page))?.tutorialDone).toBe(true);
  expect((await savedFlag(page))?.version).toBe(3);

  // La main accompagne encore le lancement de la vague (retournée : la cible est en bas), puis s'en va.
  await expect(guide).toHaveAttribute('data-etape', 'vague');
  await expect(hand).toHaveAttribute('data-sens', 'bas');
  await expect(page.getByTestId('consigne-guide')).toHaveText('Lance la première vague');
  p = await fingertip();
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.getByTestId('nouvelle-brumame')).toBeVisible();
  await expect(page.getByTestId('main-guide')).toHaveCount(0);
  await expect(page.getByTestId('guide')).toHaveCount(0);

  // Elle ne revient pas : ni au niveau 1 relancé, ni après rechargement.
  await page.goto('/?level=1&seed=2');
  await page.getByTestId('dialogue').tap();
  await expect(page.getByTestId('vitesse')).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.getByTestId('main-guide')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('grille : contrastes mesurés à l’écran (4,5:1) et cibles d’au moins 44 px, des menus à la partie', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  for (const [id, name] of [['jouer', 'niveaux'], ['atelier', 'atelier'], ['bestiaire', 'bestiaire'], ['reglages', 'réglages']] as const) {
    await page.getByTestId(id).tap();
    await expect(page.getByTestId('retour')).toBeVisible();
    await checkScreen(page, name);
    await page.getByTestId('retour').tap();
  }
  await page.locator('[data-principal]').tap();
  await expect(page.getByTestId('dialogue')).toBeVisible();
  await page.waitForTimeout(450);
  await checkScreen(page, 'présentation de Lumi');
  await page.getByTestId('dialogue').tap();

  // Première tourelle posée : la consigne de la main et le bouton de vague éclairé sont lisibles.
  await tapSlot(page, 2);
  await page.getByTestId('construire-baliste').tap();
  await page.getByTestId('construire-baliste').tap();
  await expect(page.getByTestId('guide')).toHaveAttribute('data-etape', 'vague');
  const guided = await measureContrast(page);
  expect(guided.low.filter((l) => /Lance la première vague|Lancer la vague|quand tu es prêt/.test(l)), 'consigne et bouton éclairé').toEqual([]);
  await page.getByTestId('appel-vague').tap();
  await expect(page.getByTestId('nouvelle-brumame')).toBeVisible();
  await page.waitForTimeout(450);
  await checkScreen(page, 'nouvelle Brumâme');
  await page.getByTestId('compris').tap();
  await page.getByTestId('pause').tap();
  await expect(page.getByTestId('pause-modale')).toBeVisible();
  await page.waitForTimeout(450);
  await checkScreen(page, 'pause');
  await page.getByTestId('quitter').tap();

  // Partie neuve sans guidage (le tutoriel est fait) : HUD, éventail avec sa fiche, fiche de tourelle.
  await page.goto('/?level=1&seed=1');
  await page.getByTestId('dialogue').tap();
  await expect(page.getByTestId('vitesse')).toBeVisible();
  await expect(page.getByTestId('guide')).toHaveCount(0);
  await checkScreen(page, 'partie');
  await tapSlot(page, 3);
  await page.getByTestId('construire-baliste').tap();
  await expect(page.locator('.fiche')).toBeVisible();
  await page.waitForTimeout(450);
  await checkScreen(page, 'éventail de construction');
  await page.getByTestId('construire-baliste').tap();
  await tapSlot(page, 3);
  await expect(page.getByTestId('fiche-tourelle')).toBeVisible();
  await page.waitForTimeout(300);
  await checkScreen(page, 'fiche de tourelle');
});

test('grille : la victoire arrive en file, nomme la performance et finit sur ce qui attend le joueur', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fresh(page, '/?level=1&bot=1&speed=16&seed=1');
  const win = page.getByTestId('victoire');
  await expect(win).toBeVisible({ timeout: 120_000 });
  // Les boutons répondent tout de suite : la fête ne bloque pas la main.
  await expect(page.getByTestId('suivant')).toBeEnabled();
  expect(WIN_TITLES).toContain(await page.getByTestId('titre-victoire').innerText());
  await expect(page.getByTestId('exploit')).toContainText(/\d+ Brumâmes dissipées/);
  await expect(page.getByTestId('suite')).toHaveText('Nouvelle tourelle au niveau 2 : Mortier à braises.');

  // Un élément toutes les 300 ms ; la récompense en dernier ; la fête dure entre 1,5 et 2 s.
  const filed = page.locator('[data-testid="victoire"] .file > [style*="--i"]');
  const items = await filed.evaluateAll((els) => els.map((e) => ({
    rank: Number((e as HTMLElement).style.getPropertyValue('--i')), id: (e as HTMLElement).dataset.testid ?? e.className,
    delay: parseFloat(getComputedStyle(e).animationDelay), duration: parseFloat(getComputedStyle(e).animationDuration),
  })));
  expect(items.length).toBeGreaterThanOrEqual(6);
  expect(items.map((i) => i.rank).sort((a, b) => a - b)).toEqual(items.map((_, i) => i));
  for (const i of items) expect(i.delay).toBeCloseTo(i.rank * 0.3, 2);
  const last = items.reduce((a, b) => (b.rank > a.rank ? b : a));
  expect(last.id).toBe('suite');
  expect(last.delay + last.duration).toBeGreaterThanOrEqual(1.5);
  expect(last.delay + last.duration).toBeLessThanOrEqual(2);

  // Une fois tout arrivé : compteurs à leur valeur, textes lisibles, cibles larges.
  await expect(page.getByTestId('suite')).toHaveCSS('opacity', '1');
  await page.waitForTimeout(900);
  const counters = await page.locator('.bilan [data-valeur]').evaluateAll((els) => els.map((e) => [e.textContent?.replace('+', ''), (e as HTMLElement).dataset.valeur]));
  for (const [shown, value] of counters) expect(shown).toBe(value);
  await checkScreen(page, 'victoire');
});

test('grille : mouvement réduit, la file arrive d’un seul coup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fresh(page, '/?level=1&bot=1&speed=16&seed=1');
  await expect(page.getByTestId('victoire')).toBeVisible({ timeout: 120_000 });
  const delays = await page.locator('[data-testid="victoire"] .file > [style*="--i"]').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).animationDelay)));
  expect(delays.length).toBeGreaterThanOrEqual(6);
  for (const d of delays) expect(d).toBe(0);
});

test('grille : la défaite est courte, dit pourquoi et se relance en un toucher', async ({ page }) => {
  await fresh(page, '/?level=1&seed=1&speed=16');
  await page.getByTestId('dialogue').tap();
  // Raccourci de test : le Cœur n'a plus qu'une vie et personne ne défend ; la première Brumâme passe.
  await page.evaluate(() => { (window as unknown as Win).__kevspire.session.state.lives = 1; });
  await page.getByTestId('appel-vague').tap();
  await page.getByTestId('compris').tap();
  const lost = page.getByTestId('defaite');
  await expect(lost).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('pourquoi')).toHaveText('Le Cœur a perdu ses 20 vies à la vague 1 sur 6.');
  await expect(page.getByTestId('regle')).toContainText('Brèche principale : Grignot');
  await expect(page.getByTestId('regle')).toContainText('grimpe par les murs');
  expect((await lost.locator('.modale').innerText()).length).toBeLessThan(330);
  await page.waitForTimeout(450);
  await checkScreen(page, 'défaite');
  // Un toucher : la partie repart de zéro.
  await page.getByTestId('rejouer').tap();
  await expect(page.getByTestId('dialogue')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Win).__kevspire.session.state)).toMatchObject({ phase: 'prep', lives: 20 });
});
