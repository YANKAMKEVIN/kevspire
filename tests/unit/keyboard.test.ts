import { describe, expect, it } from 'vitest';
import { slotPos } from '../../src/data/geometry';
import { handleKey } from '../../src/game/keys';
import type { KeyHost } from '../../src/game/keys';
import { slotAt, slotsTopDown } from '../../src/game/slots';
import { cycleSlot, keyAction } from '../../src/input/keyboard';
import type { KeyAction, KeyInfo } from '../../src/input/keyboard';
import { Camera } from '../../src/render/camera';
import { slotAvailable } from '../../src/sim/commands';
import { createGame } from '../../src/sim/create';

const key = (k: string, extra: Partial<KeyInfo> = {}): KeyAction | null =>
  keyAction({ key: k, inField: false, onButton: false, targeting: false, ctrl: false, ...extra });

describe('clavier : touche → action', () => {
  it('donne une touche à chaque commande du doigt', () => {
    expect(key('Escape')).toBe('echap');
    expect(key('p')).toBe('pause');
    expect(key('P')).toBe('pause');
    expect(key('ArrowUp')).toBe('monter');
    expect(key('PageDown')).toBe('descendre');
    expect(key('ArrowRight')).toBe('balconSuivant');
    expect(key('ArrowLeft')).toBe('balconPrecedent');
    expect(key('v')).toBe('vague');
    expect(key('f')).toBe('vitesse');
    expect(key('1')).toBe('eclat');
    expect(key('2')).toBe('rafale');
  });

  it('marche aussi sur un clavier AZERTY sans Maj (& et é)', () => {
    expect(key('&')).toBe('eclat');
    expect(key('é')).toBe('rafale');
  });

  it('Entrée et Espace ne frappent qu’en visée, et jamais à la place d’un bouton', () => {
    expect(key('Enter')).toBeNull();
    expect(key(' ')).toBeNull();
    expect(key('Enter', { targeting: true })).toBe('frapper');
    expect(key(' ', { targeting: true })).toBe('frapper');
    expect(key('Enter', { targeting: true, onButton: true })).toBeNull();
  });

  it('laisse les champs de saisie et les raccourcis du navigateur tranquilles', () => {
    expect(key('v', { inField: true })).toBeNull();
    expect(key('ArrowLeft', { inField: true })).toBeNull();
    expect(key('Escape', { inField: true })).toBe('echap');
    expect(key('p', { ctrl: true })).toBeNull();
    expect(key('Escape', { ctrl: true })).toBeNull();
    expect(key('x')).toBeNull();
    expect(key('Tab')).toBeNull();
  });
});

describe('clavier : parcours des balcons', () => {
  it('boucle dans les deux sens et part du bon bout sans sélection', () => {
    const list = [4, 5, 2, 3, 0, 1];
    expect(cycleSlot(list, -1, 1)).toBe(4);
    expect(cycleSlot(list, -1, -1)).toBe(1);
    expect(cycleSlot(list, 4, 1)).toBe(5);
    expect(cycleSlot(list, 1, 1)).toBe(4);
    expect(cycleSlot(list, 4, -1)).toBe(1);
    expect(cycleSlot(list, 99, 1)).toBe(4);
    expect(cycleSlot([], -1, 1)).toBe(-1);
  });

  it('range les balcons disponibles du sommet vers le bas', () => {
    const s = createGame(1, 1);
    const list = slotsTopDown(s);
    expect(list.length).toBeGreaterThan(1);
    for (const slot of list) expect(slotAvailable(s, slot)).toBe(true);
    const floors = s.floors.length;
    for (let i = 1; i < list.length; i++) expect(slotPos(list[i - 1]!, floors).y).toBeGreaterThanOrEqual(slotPos(list[i]!, floors).y);
    expect(new Set(list).size).toBe(list.length);
  });

  it('retrouve un balcon sous le doigt et rien dans le vide', () => {
    const s = createGame(1, 1);
    const slot = slotsTopDown(s)[0]!;
    const p = slotPos(slot, s.floors.length);
    expect(slotAt(s, p.x, p.y + 22)).toBe(slot);
    expect(slotAt(s, p.x, p.y + 5000)).toBe(-1);
  });
});

describe('clavier : la caméra se centre sur un balcon', () => {
  it('reste dans les bornes de la tour', () => {
    const cam = new Camera();
    cam.resize(412, 915);
    cam.focusOn(10_000, 3);
    expect(cam.targetY).toBe(cam.bounds(3).max);
    cam.focusOn(-10_000, 3);
    expect(cam.targetY).toBe(cam.bounds(3).min);
    cam.velocity = 500;
    cam.focusOn(200, 3);
    expect(cam.velocity).toBe(0);
  });
});

function fakeHost(over: Partial<KeyHost> = {}): KeyHost & { calls: string[] } {
  const calls: string[] = [];
  const cam = new Camera();
  cam.resize(412, 915);
  const state = createGame(1, 1);
  const host = {
    state, cam, selected: -1, busy: false, watching: false, calls,
    escape: () => calls.push('escape'),
    openPause: () => calls.push('pause'),
    callWave: () => calls.push('vague'),
    toggleSpeed: () => calls.push('vitesse'),
    ability: (k: string) => calls.push(k),
    aimWithKeys: () => calls.push('viser'),
    strike: (x: number, y: number) => calls.push(`frapper ${Math.round(x)} ${Math.round(y)}`),
    openSlot: (s: number) => calls.push(`balcon ${s}`),
    focusMenu: () => calls.push('focus'),
    ...over,
  };
  return host as KeyHost & { calls: string[] };
}

describe('clavier : commandes envoyées à la partie', () => {
  it('ouvre le premier balcon du sommet et y met le focus', () => {
    const host = fakeHost();
    handleKey('balconSuivant', host);
    expect(host.calls).toEqual([`balcon ${slotsTopDown(host.state)[0]}`, 'focus']);
  });

  it('n’appelle la vague qu’en préparation', () => {
    const host = fakeHost();
    handleKey('vague', host);
    host.state.phase = 'wave';
    handleKey('vague', host);
    expect(host.calls).toEqual(['vague']);
  });

  it('l’Éclat passe en visée clavier ; Entrée frappe au centre de l’écran', () => {
    const host = fakeHost();
    handleKey('eclat', host);
    handleKey('frapper', host);
    const c = host.cam.toWorld(host.cam.viewW / 2, host.cam.viewH / 2);
    expect(host.calls).toEqual(['eclat', 'viser', `frapper ${Math.round(c.x)} ${Math.round(c.y)}`]);
  });

  it('fenêtre ouverte : seules Échap et le défilement répondent', () => {
    const host = fakeHost({ busy: true });
    const y = host.cam.targetY;
    for (const a of ['pause', 'vague', 'vitesse', 'eclat', 'rafale', 'balconSuivant', 'frapper'] as const) handleKey(a, host);
    handleKey('monter', host);
    expect(host.cam.targetY).toBeGreaterThan(y);
    handleKey('echap', host);
    expect(host.calls).toEqual(['escape']);
  });

  it('rejeu regardé : pas de balcon, mais la vitesse et la pause répondent', () => {
    const host = fakeHost({ watching: true });
    handleKey('balconSuivant', host);
    handleKey('vitesse', host);
    handleKey('pause', host);
    expect(host.calls).toEqual(['vitesse', 'pause']);
  });
});
