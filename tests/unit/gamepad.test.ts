// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { handlePad, moveFocus } from '../../src/game/pad';
import type { PadHost } from '../../src/game/pad';
import { firstPad, PadReader, REPEAT_DELAY, REPEAT_EVERY } from '../../src/input/gamepad';
import type { PadAction, PadLike } from '../../src/input/gamepad';
import type { KeyAction } from '../../src/input/keyboard';
import { h } from '../../src/ui/dom';

/** Manette simulée : boutons 0..16 relâchés, sticks au centre. */
function pad(pressed: number[] = [], axes: number[] = [0, 0, 0, 0]): PadLike {
  return { buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })), axes };
}

describe('manette : lecture des boutons', () => {
  it('donne un appui par front montant, jamais de clic automatique quand on tient A', () => {
    const r = new PadReader();
    const out: PadAction[] = [];
    expect(r.read(pad([0]), 0, out)).toEqual(['a']);
    for (let t = 0.1; t < 3; t += 0.1) expect(r.read(pad([0]), t, out)).toEqual([]);
    expect(r.read(pad(), 3, out)).toEqual([]);
    expect(r.read(pad([0]), 3.1, out)).toEqual(['a']);
  });

  it('suit la disposition standard (A B X Y, gâchettes, Start, croix)', () => {
    const names: [number, PadAction][] = [[0, 'a'], [1, 'b'], [2, 'x'], [3, 'y'], [4, 'lb'], [5, 'rb'], [6, 'lt'], [7, 'rt'], [9, 'start'], [12, 'haut'], [13, 'bas'], [14, 'gauche'], [15, 'droite']];
    for (const [b, name] of names) expect(new PadReader().read(pad([b]), 0, [])).toEqual([name]);
    // Select (8) et les clics de stick n'ont pas d'action.
    expect(new PadReader().read(pad([8, 10, 11]), 0, [])).toEqual([]);
  });

  it('les gâchettes analogiques comptent à mi-course', () => {
    const p = pad();
    (p.buttons as { pressed: boolean; value: number }[])[7] = { pressed: false, value: 0.8 };
    expect(new PadReader().read(p, 0, [])).toEqual(['rt']);
  });

  it('le stick gauche vaut la croix, avec une zone morte', () => {
    expect(new PadReader().read(pad([], [0.2, -0.3]), 0, [])).toEqual([]);
    expect(new PadReader().read(pad([], [0, -0.9]), 0, [])).toEqual(['haut']);
    expect(new PadReader().read(pad([], [0.9, 0]), 0, [])).toEqual(['droite']);
    expect(new PadReader().read(pad([], [-0.9, 0.9]), 0, [])).toEqual(['bas', 'gauche']);
  });

  it('une direction tenue se répète après un délai, à cadence fixe', () => {
    const r = new PadReader();
    const hits: number[] = [];
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      if (r.read(pad([13]), t, []).includes('bas')) hits.push(t);
    }
    expect(hits[0]).toBe(0);
    expect(hits[1]).toBeCloseTo(REPEAT_DELAY, 5);
    expect(hits[2]! - hits[1]!).toBeCloseTo(REPEAT_EVERY, 5);
  });

  it('manette débranchée : tout est relâché, sans action', () => {
    const r = new PadReader();
    r.read(pad([0]), 0, []);
    expect(r.read(null, 0.1, [])).toEqual([]);
    expect(r.read(pad([0]), 0.2, [])).toEqual(['a']);
  });

  it('réutilise le tableau de sortie (aucune allocation par image)', () => {
    const r = new PadReader();
    const out: PadAction[] = [];
    expect(r.read(pad([0]), 0, out)).toBe(out);
    expect(r.read(pad(), 0.1, out)).toBe(out);
    expect(out).toEqual([]);
  });

  it('firstPad ignore les places vides et les navigateurs sans manette', () => {
    const p = pad();
    expect(firstPad(undefined)).toBeNull();
    expect(firstPad({ getGamepads: () => [] })).toBeNull();
    expect(firstPad({ getGamepads: () => [null, p as unknown as Gamepad] })).toBe(p);
  });
});

type TestHost = { -readonly [K in keyof PadHost]: PadHost[K] } & { keys: KeyAction[]; backs: number; pauses: number };

function host(over: Partial<PadHost> = {}): TestHost {
  const o = {
    inGame: true, aiming: false, paused: false, keys: [] as KeyAction[], backs: 0, pauses: 0,
    focusScope: () => null as HTMLElement | null,
    key(a: KeyAction) { o.keys.push(a); },
    back() { o.backs++; },
    openPause() { o.pauses++; },
    ...over,
  };
  return o;
}

function menu(): { root: HTMLElement; buttons: HTMLButtonElement[] } {
  const buttons = ['Jouer', 'Atelier', 'Réglages'].map((t) => h('button', {}, t) as HTMLButtonElement);
  const root = h('div', {}, ...buttons);
  document.body.replaceChildren(root);
  return { root, buttons };
}

describe('manette : ce que fait chaque bouton', () => {
  it('en partie, la croix et les boutons donnent les commandes du clavier', () => {
    const hst = host();
    for (const a of ['haut', 'bas', 'gauche', 'droite', 'lb', 'rb', 'x', 'y', 'lt', 'rt'] as PadAction[]) handlePad(a, hst);
    expect(hst.keys).toEqual(['monter', 'descendre', 'balconPrecedent', 'balconSuivant', 'balconPrecedent', 'balconSuivant', 'vague', 'vitesse', 'eclat', 'rafale']);
  });

  it('A frappe au réticule seulement pendant la visée', () => {
    const hst = host();
    handlePad('a', hst);
    expect(hst.keys).toEqual([]);
    hst.aiming = true;
    handlePad('a', hst);
    expect(hst.keys).toEqual(['frapper']);
  });

  it('B revient (comme le bouton retour) ; Start met en pause puis reprend', () => {
    const hst = host();
    handlePad('b', hst);
    handlePad('start', hst);
    expect([hst.backs, hst.pauses]).toEqual([1, 1]);
    hst.paused = true;
    handlePad('start', hst);
    expect([hst.backs, hst.pauses]).toEqual([2, 1]);
  });

  it('dans un menu, la croix promène le focus en boucle et A valide', () => {
    const { root, buttons } = menu();
    const clicked = vi.fn();
    buttons[2]!.addEventListener('click', clicked);
    const hst = host({ inGame: false, focusScope: () => root });
    handlePad('bas', hst);
    expect(document.activeElement).toBe(buttons[0]);
    handlePad('droite', hst);
    handlePad('bas', hst);
    expect(document.activeElement).toBe(buttons[2]);
    handlePad('bas', hst);
    expect(document.activeElement).toBe(buttons[0]);
    handlePad('haut', hst);
    expect(document.activeElement).toBe(buttons[2]);
    handlePad('a', hst);
    expect(clicked).toHaveBeenCalledTimes(1);
    // Hors partie, les boutons de jeu ne font rien.
    handlePad('x', hst);
    expect(hst.keys).toEqual([]);
  });

  it('A sans focus se place d\'abord sur la première action', () => {
    const { root, buttons } = menu();
    const clicked = vi.fn();
    buttons[0]!.addEventListener('click', clicked);
    (document.activeElement as HTMLElement | null)?.blur();
    handlePad('a', host({ inGame: false, focusScope: () => root }));
    expect(document.activeElement).toBe(buttons[0]);
    expect(clicked).not.toHaveBeenCalled();
  });

  it('menu de tourelle ouvert : la croix reste dans le menu, X appelle toujours la vague', () => {
    const { root, buttons } = menu();
    const hst = host({ focusScope: () => root });
    handlePad('droite', hst);
    expect(document.activeElement).toBe(buttons[0]);
    handlePad('x', hst);
    handlePad('rb', hst);
    expect(hst.keys).toEqual(['vague', 'balconSuivant']);
  });

  it('un curseur de volume se règle à gauche et à droite, la croix haut/bas en sort', () => {
    const input = h('input', { type: 'range', min: '0', max: '100', value: '95' }) as HTMLInputElement;
    const next = h('button', {}, 'Suivant');
    const root = h('div', {}, input, next);
    document.body.replaceChildren(root);
    const changes = vi.fn();
    input.addEventListener('change', changes);
    input.focus();
    const hst = host({ inGame: false, focusScope: () => root });
    handlePad('droite', hst);
    expect(input.value).toBe('100');
    handlePad('gauche', hst);
    handlePad('gauche', hst);
    expect(input.value).toBe('80');
    expect(changes).toHaveBeenCalledTimes(3);
    handlePad('bas', hst);
    expect(document.activeElement).toBe(next);
  });

  it('la bulle de Lumi (elle-même un bouton) se passe avec A', () => {
    const bulle = h('div', { role: 'button', tabindex: '0' }, 'Bonjour');
    document.body.replaceChildren(bulle);
    const clicked = vi.fn();
    bulle.addEventListener('click', clicked);
    (document.activeElement as HTMLElement | null)?.blur();
    handlePad('a', host({ focusScope: () => bulle }));
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('moveFocus sans bouton ne fait rien', () => {
    expect(moveFocus(h('div', {}), 1, true)).toBeNull();
  });
});
