import { describe, expect, it } from 'vitest';
import { GUIDE_TEXT, guideOver, guideStep, needsGuide, pickSlot } from '../../src/game/guide';
import type { GuideStart, GuideView } from '../../src/game/guide';

const fresh: GuideStart = { tutorialDone: false, levelId: 1, endless: false, auto: false, phase: 'prep', waveIndex: 0 };
const view = (over: Partial<GuideView> = {}): GuideView => ({ phase: 'prep', waveIndex: 0, towers: 0, blocked: false, aiming: false, menu: 'aucun', armed: false, slot: 2, ...over });

describe('guidage du premier geste (module pur)', () => {
  it('ne se montre qu’à un nouveau joueur, au tout début du niveau 1', () => {
    expect(needsGuide(fresh)).toBe(true);
    expect(needsGuide({ ...fresh, tutorialDone: true })).toBe(false);
    expect(needsGuide({ ...fresh, levelId: 2 })).toBe(false);
    expect(needsGuide({ ...fresh, endless: true })).toBe(false);
    expect(needsGuide({ ...fresh, auto: true })).toBe(false);
    expect(needsGuide({ ...fresh, waveIndex: 1 })).toBe(false);
    expect(needsGuide({ ...fresh, phase: 'wave' })).toBe(false);
  });

  it('une règle à la fois : balcon, Baliste, confirmation, puis la première vague', () => {
    expect(guideStep(view())).toEqual({ id: 'balcon', slot: 2, text: 'Touche ce balcon' });
    expect(guideStep(view({ menu: 'construction' }))?.id).toBe('tourelle');
    expect(guideStep(view({ menu: 'construction', armed: true }))?.id).toBe('construire');
    expect(guideStep(view({ towers: 1 }))).toEqual({ id: 'vague', slot: -1, text: 'Lance la première vague' });
  });

  it('la tourelle revendue, la main revient sur le balcon', () => {
    expect(guideStep(view({ towers: 1 }))?.id).toBe('vague');
    expect(guideStep(view({ towers: 0 }))?.id).toBe('balcon');
  });

  it('s’efface derrière une fenêtre, pendant une visée et devant la fiche d’une tourelle', () => {
    expect(guideStep(view({ blocked: true }))).toBeNull();
    expect(guideStep(view({ aiming: true }))).toBeNull();
    expect(guideStep(view({ towers: 1, menu: 'fiche' }))).toBeNull();
    expect(guideStep(view({ slot: -1 }))).toBeNull();
  });

  it('se termine dès que la première vague est lancée', () => {
    expect(guideOver(view())).toBe(false);
    expect(guideOver(view({ phase: 'wave' }))).toBe(true);
    expect(guideOver(view({ waveIndex: 1 }))).toBe(true);
    expect(guideStep(view({ towers: 1, phase: 'wave' }))).toBeNull();
    expect(guideStep(view({ waveIndex: 1, towers: 0 }))).toBeNull();
  });

  it('conseille le balcon du bas à gauche, sinon le premier balcon libre, sinon un poste du sommet', () => {
    expect(pickSlot([0, 1, 2, 3, 4, 5])).toBe(2);
    expect(pickSlot([0, 1, 3, 4])).toBe(3);
    expect(pickSlot([0, 1])).toBe(0);
    expect(pickSlot([])).toBe(-1);
  });

  it('les consignes sont courtes (pas de mur de texte)', () => {
    for (const text of Object.values(GUIDE_TEXT)) expect(text.length).toBeLessThanOrEqual(28);
  });
});
