import type { Phase } from '../sim/state';

/**
 * Guidage du premier geste (niveau 1) : module pur, sans DOM. Selon l'état de la partie,
 * il dit quoi désigner : un balcon, la Baliste, sa confirmation, puis le lancement de la vague.
 */
export type GuideStepId = 'balcon' | 'tourelle' | 'construire' | 'vague';
/** Ce qui est ouvert sur un balcon : rien, l'éventail de construction, ou la fiche d'une tourelle. */
export type GuideMenu = 'aucun' | 'construction' | 'fiche';

export interface GuideView {
  phase: Phase;
  waveIndex: number;
  /** Tourelles posées en ce moment. */
  towers: number;
  /** Une fenêtre (Lumi, pause…) occupe l'écran. */
  blocked: boolean;
  /** Le joueur vise avec l'Éclat d'aube. */
  aiming: boolean;
  menu: GuideMenu;
  /** Une tourelle est à l'aperçu dans l'éventail : le prochain toucher la construit. */
  armed: boolean;
  /** Balcon conseillé (voir pickSlot), -1 s'il n'en reste aucun. */
  slot: number;
}

export interface GuideStep {
  id: GuideStepId;
  /** Balcon désigné (étape « balcon » seulement, -1 sinon). */
  slot: number;
  text: string;
}

export const GUIDE_TEXT: Record<GuideStepId, string> = {
  balcon: 'Touche ce balcon',
  tourelle: 'Choisis la Baliste',
  construire: 'Touche encore pour la poser',
  vague: 'Lance la première vague',
};

export interface GuideStart {
  tutorialDone: boolean;
  levelId: number;
  endless: boolean;
  /** Partie jouée sans le joueur (bot, rejeu). */
  auto: boolean;
  phase: Phase;
  waveIndex: number;
}

/** Le guidage ne s'affiche que pour un nouveau joueur, au tout début du niveau 1. */
export function needsGuide(s: GuideStart): boolean {
  return !s.tutorialDone && !s.auto && !s.endless && s.levelId === 1 && s.phase === 'prep' && s.waveIndex === 0;
}

/** La première vague est partie : le guidage est terminé. */
export function guideOver(v: Pick<GuideView, 'phase' | 'waveIndex'>): boolean {
  return v.waveIndex > 0 || v.phase !== 'prep';
}

/**
 * Balcon conseillé pour la première tourelle : en bas à gauche (la première vague grimpe par là),
 * sinon le premier balcon libre, sinon un poste du sommet.
 */
export function pickSlot(free: readonly number[]): number {
  if (free.includes(2)) return 2;
  return free.find((s) => s >= 2) ?? free[0] ?? -1;
}

const at = (id: GuideStepId, slot = -1): GuideStep => ({ id, slot, text: GUIDE_TEXT[id] });

/** Ce que la main doit désigner maintenant ; null quand il n'y a rien à montrer. */
export function guideStep(v: GuideView): GuideStep | null {
  if (guideOver(v) || v.blocked || v.aiming || v.menu === 'fiche') return null;
  if (v.menu === 'construction') return at(v.armed ? 'construire' : 'tourelle');
  if (v.towers === 0) return v.slot >= 0 ? at('balcon', v.slot) : null;
  return at('vague');
}
