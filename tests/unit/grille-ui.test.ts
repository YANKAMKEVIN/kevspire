// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Tutorial } from '../../src/game/tutorial';
import type { TutorialHost } from '../../src/game/tutorial';
import { verdict } from '../../src/meta/praise';
import { defaultSave } from '../../src/save/save';
import { createGame } from '../../src/sim/create';
import type { GameState, Tower } from '../../src/sim/state';
import type { AppApi } from '../../src/ui/api';
import { focusables } from '../../src/ui/focus';
import { GuideOverlay } from '../../src/ui/guideOverlay';
import { resultModal } from '../../src/ui/result';
import { renderTitle } from '../../src/ui/screens';

// Sous happy-dom, import.meta.url n'est pas un chemin de fichier : on part de la racine du dépôt.
const css = (f: string) => readFileSync(join(process.cwd(), 'src/ui', f), 'utf8');
const noop = () => undefined;

function api(save = defaultSave()) {
  const calls = { startLevel: vi.fn(), resumeRun: vi.fn(), go: vi.fn() };
  const a = { save, audio: { play: noop }, persist: noop, applySettings: noop, watchReplay: noop, ...calls } as unknown as AppApi;
  return { a, calls };
}

describe('accueil : une seule grande languette, le reste en onglets', () => {
  it('nouveau joueur : « Déplier » lance le niveau 1 en un toucher', () => {
    const root = document.createElement('div');
    const { a, calls } = api();
    renderTitle(root, a);
    expect(root.querySelectorAll('.btn')).toHaveLength(1);
    const main = root.querySelector<HTMLElement>('[data-principal]')!;
    expect(main.textContent).toBe('Déplier');
    expect(main.dataset.testid).toBe('principal');
    main.click();
    expect(calls.startLevel).toHaveBeenCalledWith(1);
    expect(calls.go).not.toHaveBeenCalled();
    // Niveaux, atelier, bestiaire, réglages : quatre onglets du livre, chacun avec un pictogramme et un libellé.
    const small = Array.from(root.querySelectorAll<HTMLElement>('.onglet'));
    expect(small.map((b) => b.dataset.testid)).toEqual(['jouer', 'atelier', 'bestiaire', 'reglages']);
    for (const b of small) expect(b.querySelector('svg') && b.textContent).toBeTruthy();
    small[0]!.click();
    expect(calls.go).toHaveBeenCalledWith('levels');
  });

  it('joueur revenu : « Déplier le niveau N », ou « Rouvrir » quand une partie attend', () => {
    const save = defaultSave();
    save.levels['1'] = { stars: 2, bestLives: 12 };
    const root = document.createElement('div');
    const one = api(save);
    renderTitle(root, one.a);
    const next = root.querySelector<HTMLElement>('[data-principal]')!;
    expect(next.textContent).toBe('Déplier le niveau 2');
    next.click();
    expect(one.calls.startLevel).toHaveBeenCalledWith(2);

    save.run = createGame(2, 1);
    const two = api(save);
    renderTitle(root, two.a);
    const resume = root.querySelector<HTMLElement>('[data-principal]')!;
    expect(resume.textContent).toBe('Rouvrir · Niveau 2');
    expect(resume.dataset.testid).toBe('reprendre');
    resume.click();
    expect(two.calls.resumeRun).toHaveBeenCalledOnce();
    expect(root.querySelectorAll('.btn')).toHaveLength(1);
  });
});

function finished(phase: 'won' | 'lost', lives: number): GameState {
  const s = createGame(1, 4);
  s.phase = phase;
  s.lives = lives;
  s.stats.kills = 74;
  s.stats.goldEarned = 771;
  return s;
}

describe('fin de partie : la file et l’échec court', () => {
  const handlers = { next: noop, retry: noop, menu: noop, exportReplay: noop };

  it('victoire : un élément toutes les 300 ms, la prochaine récompense en dernier', () => {
    const s = finished('won', 20);
    const v = verdict({ save: defaultSave(), state: s, stars: 3, firstWin: true, newBest: true, leaks: {} });
    const el = resultModal(s, { stars: 3, eclats: 3, endless: false, hasNext: true }, v, handlers);
    expect(el.dataset.testid).toBe('victoire');
    const filed = Array.from(el.querySelectorAll<HTMLElement>('.file > [style*="--i"]'));
    const ranks = filed.map((e) => Number(e.style.getPropertyValue('--i')));
    expect([...ranks].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5]);
    const last = filed[ranks.indexOf(5)]!;
    expect(last.dataset.testid).toBe('suite');
    expect(last.textContent).toContain('Mortier à braises');
    expect(filed[ranks.indexOf(0)]!.tagName).toBe('H3');
    expect(el.querySelector('[data-testid="exploit"]')?.textContent).toContain('74 Brumâmes dissipées');
    // Les étoiles sont aussi annoncées en toutes lettres.
    expect(el.querySelector('.grosses-etoiles')?.getAttribute('aria-label')).toBe('3 étoiles sur 3');
    // Les compteurs du bilan défilent jusqu'à leur valeur.
    expect(Array.from(el.querySelectorAll<HTMLElement>('.bilan [data-valeur]')).map((b) => b.dataset.valeur)).toEqual(['74', '771', '3']);
    expect(focusables(el)[0]?.dataset.testid).toBe('suivant');
    expect(css('fenetres.css')).toMatch(/\.file > \[style\*="--i"\] \{[^}]*animation-delay: calc\(var\(--i\) \* \.3s\)/);
    expect(css('styles.css')).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.file > \[style\*="--i"\][^{]*\{ animation-delay: 0s !important; \}/);
  });

  it('dernier niveau ou Ascension : « Rejouer » devient le bouton principal', () => {
    const s = finished('won', 20);
    const v = verdict({ save: defaultSave(), state: s, stars: 3, firstWin: false, newBest: false, leaks: {} });
    const el = resultModal(s, { stars: 3, eclats: 0, endless: false, hasNext: false }, v, handlers);
    expect(el.querySelector('[data-testid="suivant"]')).toBeNull();
    expect(focusables(el).map((b) => b.dataset.testid)).toEqual(['rejouer', 'menu', 'exporter-rejeu']);
    expect(el.querySelectorAll('.btn:not(.secondaire):not(.discret)')).toHaveLength(1);
  });

  it('défaite : elle dit pourquoi, sans file d’attente, et se relance en un toucher', () => {
    const s = finished('lost', 0);
    s.waveIndex = 2;
    const retry = vi.fn();
    const v = verdict({ save: defaultSave(), state: s, stars: 0, firstWin: true, newBest: false, leaks: { grignot: 20 } });
    const el = resultModal(s, { stars: 0, eclats: 0, endless: false, hasNext: true }, v, { ...handlers, retry });
    expect(el.dataset.testid).toBe('defaite');
    expect(el.querySelector('[data-testid="pourquoi"]')?.textContent).toBe('Le Cœur a perdu ses 20 vies à la vague 3 sur 6.');
    expect(el.querySelector('[data-testid="regle"]')?.textContent).toContain('Brèche principale : Grignot (20 vies prises).');
    expect(el.querySelectorAll('[style*="--i"]')).toHaveLength(0);
    expect(el.querySelector('.bilan')).toBeNull();
    const first = focusables(el)[0]!;
    expect(first.textContent).toBe('Réessayer');
    first.click();
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe('main fantôme', () => {
  it('ne reçoit jamais le doigt : on touche la cible à travers elle', () => {
    const o = new GuideOverlay();
    expect(o.root.style.pointerEvents).toBe('none');
    expect(css('guide.css')).toMatch(/\.tuto \* \{ pointer-events: none; \}/);
    // Le reste est assombri par une ombre, jamais par l'opacité (une animation d'entrée l'écraserait).
    expect(css('guide.css')).toMatch(/\.tuto-cible \{[^}]*box-shadow:[^;]*200vmax/);
    expect(o.root.style.display).toBe('none');
    o.show({ x: 100, y: 300, w: 80, h: 80, round: true, dx: 0, dy: 2 }, 'Touche ce balcon', 'balcon');
    expect(o.root.style.display).toBe('block');
    expect(o.root.dataset.etape).toBe('balcon');
    expect(o.root.querySelector('[data-testid="consigne-guide"]')?.textContent).toBe('Touche ce balcon');
    const hand = o.root.querySelector<HTMLElement>('[data-testid="main-guide"]')!;
    expect(hand.querySelector('svg')).not.toBeNull();
    // Le bout du doigt (15 px du bord gauche de la main) se pose sur la cible.
    expect(hand.style.left).toBe('85px');
    expect(hand.style.top).toBe('302px');
    o.hide();
    expect(o.root.style.display).toBe('none');
  });

  function host(state: GameState): TutorialHost & { blocked: boolean } {
    return { state, blocked: false, aiming: false, focusScope: null, cam: { scale: 0.7 }, slotScreen: () => ({ x: 100, y: 400 }) };
  }

  it('n’apparaît que pour un nouveau joueur au niveau 1', () => {
    const parent = document.createElement('div');
    const done = defaultSave();
    done.tutorialDone = true;
    expect(Tutorial.start(parent, done, createGame(1, 1), false, noop)).toBeNull();
    expect(Tutorial.start(parent, defaultSave(), createGame(2, 1), false, noop)).toBeNull();
    expect(Tutorial.start(parent, defaultSave(), createGame(1, 1), true, noop)).toBeNull();
    expect(parent.children).toHaveLength(0);
    expect(Tutorial.start(parent, defaultSave(), createGame(1, 1), false, noop)).not.toBeNull();
    expect(parent.querySelector('[data-testid="main-guide"]')).not.toBeNull();
  });

  it('désigne le balcon, écrit le drapeau à la première tourelle, puis disparaît à la première vague', () => {
    const parent = document.createElement('div');
    document.body.append(parent);
    const save = defaultSave();
    const state = createGame(1, 1);
    const onDone = vi.fn();
    const t = Tutorial.start(parent, save, state, false, onDone)!;
    const h = host(state);
    const root = parent.querySelector<HTMLElement>('[data-testid="guide"]')!;

    expect(t.update(h)).toBe(true);
    expect(root.dataset.etape).toBe('balcon');
    expect(root.style.display).toBe('block');
    // Le cercle éclairé a la taille de la zone qui répond au doigt (rayon 64 × échelle, moins le liseré).
    expect(root.querySelector<HTMLElement>('.tuto-cible')!.style.width).toBe('84px');
    expect(save.tutorialDone).toBe(false);

    // Une fenêtre s'ouvre (Lumi, pause) : la main s'efface sans rien décider.
    h.blocked = true;
    expect(t.update(h)).toBe(true);
    expect(root.style.display).toBe('none');
    h.blocked = false;

    // Première tourelle posée : le drapeau est écrit une seule fois.
    state.slots[2] = { kind: 'baliste', level: 1 } as Tower;
    state.stats.towersBuilt = 1;
    expect(t.update(h)).toBe(true);
    expect(t.update(h)).toBe(true);
    expect(save.tutorialDone).toBe(true);
    expect(onDone).toHaveBeenCalledOnce();

    // Première vague lancée : terminé.
    state.phase = 'wave';
    expect(t.update(h)).toBe(false);
    t.destroy();
    expect(parent.querySelector('[data-testid="main-guide"]')).toBeNull();
    parent.remove();
  });
});
