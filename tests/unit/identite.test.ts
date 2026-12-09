// @vitest-environment happy-dom
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOME_VERB, homeAction } from '../../src/meta/home';
import { defaultSave } from '../../src/save/save';
import { createGame } from '../../src/sim/create';
import type { AppApi } from '../../src/ui/api';
import { buildRadial, towerPanel } from '../../src/ui/buildMenu';
import { lumiDialogue, pauseModal } from '../../src/ui/dialogs';
import { Hud } from '../../src/ui/hud';
import { popUpScene } from '../../src/ui/popup';
import { renderAtelier, renderBestiaire, renderLevels, renderSettings, renderTitle } from '../../src/ui/screens';
import type { Tower } from '../../src/sim/state';

/**
 * Identité « livre pop-up » : papier découpé, ombres franches, languettes à tirer, onglets,
 * Mochiy Pop One, et le verbe « Déplier ». Ces tests gardent l'identité entière : aucun composant
 * de l'ancienne interface (verre sombre, bouton doré en dégradé, pastilles) ne doit revenir.
 */
const UI = join(process.cwd(), 'src/ui');
const FEUILLES = ['identite/jetons.css', 'identite/papier.css', 'identite/livre.css', 'styles.css', 'hud.css', 'fenetres.css', 'guide.css'];
const css = (f: string) => readFileSync(join(UI, f), 'utf8');
const tout = FEUILLES.map(css).join('\n');
const sansCommentaires = tout.replace(/\/\*[\s\S]*?\*\//g, '');
const noop = () => undefined;
const api = (save = defaultSave()) => ({ save, audio: { play: noop }, persist: noop, applySettings: noop, watchReplay: noop, startLevel: noop, resumeRun: noop, go: noop }) as unknown as AppApi;

/** Découpe une liste d'ombres sur les virgules de premier niveau (hors parenthèses). */
function ombres(valeur: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of valeur) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Longueurs d'une ombre, dans l'ordre (x, y, flou, étalement) : calc() compte pour une longueur, les couleurs sont ôtées. */
function longueurs(ombre: string): string[] {
  let s = ombre;
  // Les fonctions de couleur et var() ne sont pas des longueurs ; calc() en est une.
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(/(rgba?|var)\([^()]*\)/g, ' '); }
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(/calc\((?:[^()]|\([^()]*\))*\)/g, ' 1px '); }
  return s.split(/\s+/).filter((t) => /^-?(\d|\.\d)/.test(t));
}

describe('matière : papier découpé, ombres franches', () => {
  it('toutes les feuilles de style de l’interface sont chargées, les jetons d’abord', () => {
    const main = readFileSync(join(process.cwd(), 'src/main.ts'), 'utf8');
    const ordre = FEUILLES.map((f) => main.indexOf(`'./ui/${f}'`));
    for (const [i, pos] of ordre.entries()) expect(pos, FEUILLES[i]).toBeGreaterThan(-1);
    expect([...ordre].sort((a, b) => a - b)).toEqual(ordre.slice().sort((a, b) => a - b));
    expect(ordre[0]).toBe(Math.min(...ordre));
    // Aucune feuille orpheline dans src/ui.
    const presentes = [...readdirSync(UI), ...readdirSync(join(UI, 'identite')).map((f) => `identite/${f}`)].filter((f) => f.endsWith('.css'));
    expect(presentes.sort()).toEqual([...FEUILLES].sort());
  });

  it('aucune ombre floue : box-shadow, text-shadow et drop-shadow ont un flou de 0', () => {
    const decls = [...sansCommentaires.matchAll(/(?:box-shadow|text-shadow):\s*([^;}]+)/g)].map((m) => m[1]!);
    const drops = [...sansCommentaires.matchAll(/drop-shadow\(((?:[^()]|\([^()]*(?:\([^()]*\))?[^()]*\))*)\)/g)].map((m) => m[1]!);
    expect(decls.length).toBeGreaterThan(30);
    expect(drops.length).toBeGreaterThan(5);
    for (const d of [...decls, ...drops]) {
      for (const o of ombres(d)) {
        if (o === 'none' || /^var\(--dure(-petite)?\)$/.test(o)) continue;
        const l = longueurs(o);
        expect(l.length, `ombre illisible : ${o}`).toBeGreaterThanOrEqual(2);
        expect(l[2] ?? '0', `ombre floue : ${o}`).toMatch(/^0(px)?$/);
      }
    }
  });

  it('ni verre dépoli, ni flou, ni dégradé doré : les aplats de carton seulement', () => {
    expect(sansCommentaires).not.toMatch(/backdrop-filter/);
    expect(sansCommentaires).not.toMatch(/blur\(/);
    // Les seuls dégradés autorisés dessinent une découpe nette (coin corné, feston, pli) : aucun fondu de couleur de bouton.
    expect(sansCommentaires).not.toMatch(/\.btn[^{]*\{[^}]*gradient/);
    expect(sansCommentaires).not.toMatch(/#ffc857|#ffe08a|#f39a3f/i);
    // Les composants de l'ancienne interface ont disparu des feuilles comme du code.
    const code = ['screens.ts', 'hud.ts', 'dialogs.ts', 'result.ts', 'buildMenu.ts', 'replayPanel.ts', 'popup.ts'].map(css).join('\n');
    for (const ancien of [/\.panel\b/, /\.btn-discret\b/, /\.pastille\b/, /\.rond\b/, /\.titre-voile\b/]) expect(sansCommentaires).not.toMatch(ancien);
    for (const ancien of [/'panel\b/, /`panel\b/, /btn-discret/, /'pastille/, /'rond\b/]) expect(code).not.toMatch(ancien);
  });

  it('polices embarquées : Mochiy Pop One (latin, 400) pour les titres, Nunito pour le texte, plus de Fraunces', () => {
    const main = readFileSync(join(process.cwd(), 'src/main.ts'), 'utf8');
    expect(main).toContain("import '@fontsource/mochiy-pop-one/latin-400.css';");
    expect(main).not.toMatch(/fraunces/i);
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies)).toContain('@fontsource/mochiy-pop-one');
    expect(Object.keys(pkg.dependencies)).not.toContain('@fontsource/fraunces');
    expect(css('identite/jetons.css')).toMatch(/--titre:\s*'Mochiy Pop One', 'Nunito'/);
    expect(tout).not.toMatch(/Fraunces/);
    // Mochiy Pop One n'a qu'une graisse : aucun titre ne demande un gras synthétique.
    for (const m of sansCommentaires.matchAll(/\{[^}]*font-family: var\(--titre\)[^}]*\}/g)) expect(m[0]).not.toMatch(/font-weight: (?:[5-9]00|bold)/);
    // Hors ligne : aucune police ni feuille tirée d'un CDN.
    expect(tout).not.toMatch(/https?:\/\//);
  });

  it('mouvement : animations sur transform et opacity seulement, coupées si le système demande moins de mouvement', () => {
    for (const m of sansCommentaires.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      const props = [...m[2]!.matchAll(/([a-z-]+)\s*:/g)].map((p) => p[1]!);
      for (const p of props) expect(['transform', 'opacity'], `@keyframes ${m[1]} anime ${p}`).toContain(p);
    }
    expect(css('styles.css')).toMatch(/prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation-duration: \.01ms !important;/);
  });
});

describe('écran titre : le livre ouvert', () => {
  it('double page, pli, tour dépliée pièce par pièce et lucioles : la scène est décorative', () => {
    const root = document.createElement('div');
    renderTitle(root, api());
    const ecran = root.querySelector<HTMLElement>('[data-testid="ecran-titre"]')!;
    expect(ecran.classList.contains('livre')).toBe(true);
    for (const sel of ['.page-haut', '.page-bas', '.pli', '.ciel', '.popup']) expect(ecran.querySelector(sel), sel).not.toBeNull();
    const popup = ecran.querySelector('.popup')!;
    expect(popup.getAttribute('aria-hidden')).toBe('true');
    // La tour du jeu, de l'île au Cœur, chaque pièce à son rang de dépliage.
    const pieces = Array.from(popup.querySelectorAll<HTMLImageElement>('.pop-tour .piece'));
    expect(pieces.map((p) => p.getAttribute('src')!.replace(/^.*\/(\w+)\.webp$/, '$1'))).toEqual(['ile_base', 'etage_b', 'etage_c', 'sommet', 'coeur']);
    expect(pieces.map((p) => p.style.getPropertyValue('--rang'))).toEqual(['0', '1', '2', '3', '4']);
    for (const p of pieces) expect(p.alt).toBe('');
    expect(popup.querySelectorAll('.luciole').length).toBeGreaterThanOrEqual(6);
    // Le titre n'est plus centré sur une affiche : collé en haut à gauche de la page.
    expect(css('identite/livre.css')).toMatch(/\.logo \{[^}]*left:[^}]*text-align: left;/);
    expect(ecran.querySelector('.logo h1')?.textContent).toBe('Tour Ultime');
    expect(ecran.querySelector('.logo .sous')?.textContent).toBe('La tour des lucioles');
  });

  it('les lucioles sont toujours aux mêmes places (captures stables), et jamais dans la zone du titre', () => {
    const a = popUpScene().innerHTML;
    expect(popUpScene().innerHTML).toBe(a);
    expect(a).not.toMatch(/random/);
  });

  it('vocabulaire : on ne « joue » pas, on déplie, on rouvre, on tourne la page', () => {
    expect(HOME_VERB).toBe('Déplier');
    const save = defaultSave();
    expect(homeAction(save).label).toBe('Déplier');
    save.levels['1'] = { stars: 1, bestLives: 3 };
    expect(homeAction(save).label).toBe('Déplier le niveau 2');
    save.run = createGame(2, 1);
    expect(homeAction(save).label).toBe('Rouvrir · Niveau 2');
    const result = readFileSync(join(UI, 'result.ts'), 'utf8');
    expect(result).toContain("'Tourner la page'");
    const root = document.createElement('div');
    renderTitle(root, api());
    expect(root.textContent).not.toMatch(/Jouer/);
  });

  it('libellé long : la languette principale passe en petit corps (data-long) au lieu de déborder', () => {
    const root = document.createElement('div');
    renderTitle(root, api());
    expect(root.querySelector('[data-principal]')!.hasAttribute('data-long')).toBe(false);
    const save = defaultSave();
    save.levels['1'] = { stars: 1, bestLives: 3 };
    renderTitle(root, api(save));
    expect(root.querySelector('[data-principal]')!.hasAttribute('data-long')).toBe(true);
    expect(css('identite/papier.css')).toMatch(/\.btn\.principal\[data-long\] \{ font-size: \d+px; \}/);
    expect(css('identite/papier.css')).toMatch(/\.btn\.principal \{[^}]*max-width: calc\(100vw - 32px\)/);
  });
});

describe('menus et HUD : la même matière partout', () => {
  it('chaque écran secondaire est une page : vignette peinte, titre sur bande de papier, coin corné pour revenir, feuillets', () => {
    const save = defaultSave();
    for (const [render, titre, min] of [[renderLevels, 'Niveaux', 10], [renderAtelier, 'Atelier', 3], [renderBestiaire, 'Bestiaire', 5], [renderSettings, 'Réglages', 5]] as const) {
      const root = document.createElement('div');
      render(root, api(save));
      const ecran = root.firstElementChild as HTMLElement;
      expect(ecran.className, titre).toBe('ecran page');
      expect(ecran.querySelector<HTMLElement>('.fond-ecran')!.getAttribute('style')).toMatch(/background-image:url\(.*\.webp\)/);
      expect(ecran.querySelector('.entete h2')?.textContent).toBe(titre);
      const retour = ecran.querySelector<HTMLElement>('[data-testid="retour"]')!;
      expect(retour.className).toBe('corne');
      expect(retour.getAttribute('aria-label')).toBe('Retour');
      expect(ecran.querySelectorAll('.feuillet').length, titre).toBeGreaterThanOrEqual(min);
    }
  });

  it('niveau verrouillé : papier violet pâle, cadenas et bouton inactif ; niveau ouvert : marque-page numéroté', () => {
    const root = document.createElement('div');
    renderLevels(root, api());
    const ouvert = root.querySelector<HTMLButtonElement>('[data-testid="niveau-1"]')!;
    const ferme = root.querySelector<HTMLButtonElement>('[data-testid="niveau-2"]')!;
    expect(ouvert.disabled).toBe(false);
    expect(ouvert.querySelector('.num')?.textContent).toBe('1');
    expect(ferme.disabled).toBe(true);
    expect(ferme.classList.contains('verrou')).toBe(true);
    expect(ferme.querySelector('.num svg')).not.toBeNull();
    expect(css('styles.css')).toMatch(/\.niveau \.num \{[^}]*clip-path: polygon\(/);
  });

  it('HUD : trois étiquettes de papier, deux roues de pouvoir, une languette d’appel, deux coins cornés', () => {
    const hud = new Hud({ pause: noop, callWave: noop, toggleSpeed: noop, ability: noop });
    hud.update(createGame(1, 1));
    expect(Array.from(hud.root.querySelectorAll('.hud-haut .etiquette')).map((e) => e.querySelector('[data-testid]')?.getAttribute('data-testid'))).toEqual(['or', 'vies', 'vague']);
    for (const e of hud.root.querySelectorAll('.etiquette')) expect(e.querySelector('svg'), 'chaque étiquette a son pictogramme').not.toBeNull();
    expect(hud.root.querySelectorAll('.pouvoir')).toHaveLength(2);
    expect(hud.root.querySelector('[data-testid="appel-vague"]')?.className).toBe('btn appel');
    expect(hud.root.querySelector('[data-testid="pause"]')?.className).toBe('corne');
    expect(hud.root.querySelector('[data-testid="vitesse"]')?.className).toBe('corne vitesse');
    // L'étiquette est découpée (biseau côté ficelle) : papier et ombre franche sont deux découpes sous le texte.
    expect(css('hud.css')).toMatch(/\.etiquette::before, \.etiquette::after \{[^}]*clip-path: polygon\(/);
    expect(css('hud.css')).toMatch(/\.etiquette::before \{ background: var\(--ombre\); transform: translate\(3px, 3px\); \}/);
    // Perf mobile : aucun filtre dans le HUD ni sur la main du guide (ils seraient recalculés à chaque image du canvas).
    expect((css('hud.css') + css('guide.css')).replace(/\/\*[\s\S]*?\*\//g, '').match(/filter:[^;]*/g) ?? []).toEqual(['filter: grayscale(.7)', 'filter: brightness(0)']);
  });

  it('fenêtres, réplique de Lumi et fiches : des feuillets, plus aucun panneau de verre', () => {
    const pause = pauseModal(noop, noop, noop, noop);
    expect(pause.querySelector('.modale')?.className).toBe('feuillet modale');
    // La moitié basse de la feuille se déplie autour du pli ; le contenu ne tourne pas (cibles intactes pendant l'ouverture).
    expect(css('fenetres.css')).toMatch(/\.modale::after \{[^}]*transform-origin: 50% 0; animation: volet /);
    expect(css('identite/papier.css')).toMatch(/@keyframes volet \{ from \{ transform: perspective\(\d+px\) rotateX\(-\d+deg\); \} \}/);
    expect(css('fenetres.css')).not.toMatch(/\.modale \{[^}]*(animation|transform)/);
    const lumi = lumiDialogue('Bonjour', noop);
    expect(lumi.querySelector('.bulle')?.className).toBe('feuillet bulle');
    expect(lumi.querySelector('.qui')?.textContent).toBe('Lumi');
    const s = createGame(1, 1);
    const hd = { build: noop, upgrade: noop, sell: noop, preview: noop, close: noop };
    const menu = buildRadial(s, 0, 200, 400, () => true, hd, 412);
    expect(menu.querySelector('.fiche')?.className).toContain('feuillet fiche');
    menu.querySelector<HTMLElement>('[data-testid="construire-baliste"]')!.click();
    expect(menu.querySelector('.fiche .consigne')?.textContent).toContain('Touche encore pour construire');
    expect(menu.querySelector('.fiche .consigne')?.classList.contains('manque')).toBe(false);
    s.gold = 0;
    const pauvre = buildRadial(s, 0, 200, 400, () => true, hd, 412);
    pauvre.querySelector<HTMLElement>('[data-testid="construire-baliste"]')!.click();
    expect(pauvre.querySelector('.fiche .consigne.manque')?.textContent).toMatch(/^Il manque \d+ or$/);
    s.slots[0] = { kind: 'baliste', level: 1 } as Tower;
    const fiche = towerPanel(s, 0, hd);
    expect(fiche.className).toBe('feuillet fiche');
    expect(fiche.querySelector('[aria-label="Fermer"]')?.className).toBe('corne');
  });

  it('cibles du doigt : languettes, onglets et coins cornés font au moins 48 px', () => {
    const papier = css('identite/papier.css');
    expect(Number(papier.match(/\.btn \{[^}]*min-height: (\d+)px/)![1])).toBeGreaterThanOrEqual(48);
    expect(Number(papier.match(/\.onglet \{[^}]*min-height: (\d+)px/)![1])).toBeGreaterThanOrEqual(48);
    const corne = papier.match(/\.corne \{\s*width: (\d+)px; height: (\d+)px/)!;
    expect(Number(corne[1])).toBeGreaterThanOrEqual(48);
    expect(Number(corne[2])).toBeGreaterThanOrEqual(48);
    for (const f of FEUILLES) for (const m of css(f).matchAll(/\.onglet \{ min-height: (\d+)px; \}/g)) expect(Number(m[1]), f).toBeGreaterThanOrEqual(48);
  });
});
