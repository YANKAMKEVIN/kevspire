import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { measureContrast, smallTargets } from './contraste';

/**
 * Identité « livre pop-up », mesurée dans le navigateur : police de titre réellement chargée (accents
 * français compris), livre ouvert en portrait comme en paysage, feuillets qui se déplient sans rétrécir
 * leurs cibles, ombres franches, et rien qui déborde avec les libellés les plus longs.
 */
interface Win {
  __kevspire: { app: { save: { levels: Record<string, { stars: number; bestLives: number }>; run: unknown }; persist(): void } };
}

async function fresh(page: Page, path = '/'): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveTitle(/Tour Ultime/);
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
}

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('identité : Mochiy Pop One est embarquée et dessine les accents français (aucun repli)', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator('.logo h1').evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Mochiy Pop One"?/);
  expect(await page.evaluate(() => document.fonts.check('400 20px "Mochiy Pop One"'))).toBe(true);
  // Chaque lettre accentuée des titres du jeu a son dessin dans la police : sa largeur diffère de celle des deux replis.
  const manquants = await page.evaluate(async () => {
    await document.fonts.load('400 40px "Mochiy Pop One"');
    const g = document.createElement('canvas').getContext('2d')!;
    const width = (font: string, ch: string) => { g.font = font; return g.measureText(ch).width; };
    return [...'éèêëàâçùûôîïœÉÈÀÇŒ’…!?·'].filter((ch) =>
      width('40px "Mochiy Pop One", monospace', ch) === width('40px monospace', ch) && width('40px "Mochiy Pop One", serif', ch) === width('40px serif', ch));
  });
  expect(manquants).toEqual([]);
  // Le fichier de police vient de l'appli (hors ligne), pas d'un CDN.
  const sources = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\.woff2?$/.test(n)));
  expect(sources.some((s) => /mochiy-pop-one-latin-400/.test(s))).toBe(true);
  for (const s of sources) expect(new URL(s).origin).toBe(new URL(page.url()).origin);
});

test('identité : le livre ouvert en portrait (page debout, pli, page à plat, tour dépliée, lucioles)', async ({ page }) => {
  // Mouvement réduit : la tour est dépliée d'emblée, on mesure sa pose finale.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await expect.poll(() => page.locator('.pop-tour .piece').evaluateAll((els) => els.every((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
  const haut = await box(page, '.page-haut');
  const pli = await box(page, '.pli');
  const hero = await box(page, '[data-principal]');
  const logo = await box(page, '.logo h1');
  // La page debout occupe le haut ; la languette est sur la page à plat, sous le pli.
  expect(Math.abs(haut.y + haut.height - pli.y)).toBeLessThanOrEqual(1);
  expect(hero.y).toBeGreaterThan(pli.y + pli.height);
  // Le titre n'est pas centré : il est collé en haut à gauche, de travers.
  expect(logo.x + logo.width / 2).toBeLessThan(390 / 2);
  expect(await page.locator('.logo').evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  // La tour : cinq pièces empilées du pli vers le haut, toutes visibles dans l'écran, chacune à ombre franche.
  const pieces = await page.locator('.pop-tour .piece').evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, filter: getComputedStyle(e).filter, loaded: (e as HTMLImageElement).naturalWidth > 0 };
  }));
  expect(pieces).toHaveLength(5);
  for (const p of pieces) {
    expect(p.loaded).toBe(true);
    expect(p.top).toBeGreaterThanOrEqual(0);
    expect(p.left).toBeGreaterThanOrEqual(0);
    expect(p.right).toBeLessThanOrEqual(390);
    expect(p.filter).toMatch(/drop-shadow\(rgb\(31, 15, 54\) [\d.]+px [\d.]+px 0px\)/);
    expect(p.filter).not.toMatch(/blur/);
  }
  for (let i = 1; i < 4; i++) expect(pieces[i]!.top).toBeLessThan(pieces[i - 1]!.top);
  expect(pieces[0]!.bottom).toBeGreaterThan(pli.y - 30);
  // La tour ne passe jamais sous le titre ni sous son sous-titre.
  const sous = await box(page, '.logo .sous');
  for (const p of pieces) expect(p.top).toBeGreaterThan(sous.y + sous.height - 4);
  expect(await page.locator('.luciole').count()).toBeGreaterThanOrEqual(6);
});

test('identité : téléphone couché, le livre s’ouvre en double page sans rien superposer', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await fresh(page);
  await expect(page.getByTestId('ecran-titre')).toBeVisible();
  await expect.poll(() => page.locator('.pop-tour .piece').evaluateAll((els) => els.every((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
  const haut = await box(page, '.page-haut');
  const hero = await box(page, '[data-principal]');
  const logo = await box(page, '.logo');
  const sous = await box(page, '.logo .sous');
  // Tour à gauche, titre et languettes à droite du pli.
  expect(haut.width).toBeCloseTo(422, 0);
  expect(hero.x).toBeGreaterThan(422);
  expect(logo.x).toBeGreaterThan(422);
  expect(hero.width).toBeGreaterThanOrEqual(240);
  expect(hero.height).toBeGreaterThanOrEqual(52);
  expect(overlap(hero, sous)).toBe(false);
  const onglets = await page.locator('.onglet').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number; right: number; bottom: number }));
  expect(onglets).toHaveLength(4);
  for (const o of onglets) {
    expect(overlap(hero, o)).toBe(false);
    expect(o.x).toBeGreaterThan(422);
    expect(o.right).toBeLessThanOrEqual(844);
    expect(o.bottom).toBeLessThanOrEqual(390);
    expect(o.height).toBeGreaterThanOrEqual(48);
  }
  // La tour finit de se déplier (cinq pièces, 120 ms d'écart) avant d'être mesurée.
  await page.waitForTimeout(1200);
  for (const p of await page.locator('.pop-tour .piece').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { top: number; right: number }))) {
    expect(p.top).toBeGreaterThanOrEqual(0);
    expect(p.right).toBeLessThanOrEqual(430);
  }
  const c = await measureContrast(page);
  expect(c.low).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);
});

for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`identité : les libellés les plus longs tiennent dans la languette (${vp.width} × ${vp.height})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await fresh(page);
    const hero = page.locator('[data-principal]');
    const fits = async (texte: string) => {
      await expect(hero).toHaveText(texte);
      const m = await hero.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const t = range.getBoundingClientRect();
        return { left: r.left, right: r.right, height: r.height, tLeft: t.left, tRight: t.right, lines: Math.round(t.height / parseFloat(getComputedStyle(el).fontSize)) };
      });
      expect(m.left, texte).toBeGreaterThanOrEqual(0);
      expect(m.right, texte).toBeLessThanOrEqual(vp.width);
      // Le texte reste entre le pli en pointillés et le trou de la languette, sur une seule ligne.
      expect(m.tLeft, texte).toBeGreaterThanOrEqual(m.left + 20);
      expect(m.tRight, texte).toBeLessThanOrEqual(m.right - 30);
      expect(m.lines, texte).toBe(1);
      const c = await measureContrast(page);
      expect(c.low, texte).toEqual([]);
    };
    // Joueur revenu, puis partie en attente (libellé le plus long), puis campagne finie.
    await page.evaluate(() => { const a = (window as unknown as Win).__kevspire.app; a.save.levels['1'] = { stars: 2, bestLives: 12 }; a.persist(); });
    await page.reload();
    await fits('Déplier le niveau 2');
    await page.evaluate(() => { const a = (window as unknown as Win).__kevspire.app; for (let i = 2; i <= 9; i++) a.save.levels[String(i)] = { stars: 3, bestLives: 20 }; a.persist(); });
    await page.reload();
    await fits('Déplier l’Ascension');
    // L'Ascension commence sans présentation : première vague lancée, on quitte, la partie reste en attente.
    await hero.tap();
    await page.getByTestId('appel-vague').tap();
    await page.getByTestId('compris').tap();
    await page.getByTestId('pause').tap();
    await page.getByTestId('quitter').tap();
    await expect(page.getByTestId('pause-modale')).toHaveCount(0);
    await page.goto('/');
    await expect(page.getByTestId('ecran-titre')).toBeVisible();
    await fits('Rouvrir · Ascension');
  });
}

test('identité : une fenêtre se déplie sans rétrécir ses cibles, sur deux épaisseurs de carton, et le HUD s’efface dessous', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fresh(page, '/?level=1&seed=1');
  await page.getByTestId('dialogue').tap();
  // HUD : étiquettes de papier découpé (encre sur crème) et leur ombre franche, sans aucun filtre en jeu.
  const tag = await page.locator('.etiquette').first().evaluate((el) => {
    const papier = getComputedStyle(el, '::after');
    const ombre = getComputedStyle(el, '::before');
    return [getComputedStyle(el).color, papier.backgroundColor, papier.clipPath !== 'none', ombre.backgroundColor, ombre.transform];
  });
  expect(tag).toEqual(['rgb(42, 22, 69)', 'rgb(255, 244, 220)', true, 'rgb(31, 15, 54)', 'matrix(1, 0, 0, 1, 3, 3)']);
  expect(await page.locator('.hud, .hud *').evaluateAll((els) => els.filter((e) => getComputedStyle(e).filter !== 'none' || getComputedStyle(e).backdropFilter !== 'none').length)).toBe(0);
  await page.getByTestId('pause').tap();
  await expect(page.getByTestId('pause-modale')).toBeVisible();
  // Dès la première image de l'ouverture, les languettes ont leur taille de doigt.
  expect(await smallTargets(page)).toEqual([]);
  const sheet = await page.locator('.modale').evaluate((el) => {
    const volet = getComputedStyle(el, '::after');
    return { transform: getComputedStyle(el).transform, anim: volet.animationName, ombre: volet.boxShadow, flou: getComputedStyle(el.parentElement!).backdropFilter };
  });
  expect(sheet.transform).toBe('none');
  expect(sheet.anim).toBe('volet');
  expect(sheet.ombre).toBe('rgb(245, 138, 42) 5px 5px 0px 0px, rgb(31, 15, 54) 10px 11px 0px 0px');
  expect(sheet.flou).toBe('none');
  await expect(page.getByTestId('or')).toBeHidden();
  await page.getByTestId('continuer').tap();
  await expect(page.getByTestId('or')).toBeVisible();
});
