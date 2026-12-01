import { unlockedTowers } from '../bot/bot';
import { dist2 } from '../core/math';
import { TOWERS } from '../data/towers';
import type { Camera } from '../render/camera';
import type { Command } from '../sim/replay';
import { buildRadial, towerPanel } from '../ui/buildMenu';
import type { BuildHandlers } from '../ui/buildMenu';
import { slotPos } from '../data/geometry';
import { slotAvailable } from '../sim/commands';
import type { GameState } from '../sim/state';

/** Rayon du doigt autour d'un balcon (unités du monde) : au moins 38 px sur un téléphone de 320 px de large. */
export const SLOT_TOUCH_RADIUS = 64;

/** Balcon disponible le plus proche d'un point du monde, dans le rayon du doigt ; -1 sinon. */
export function slotAt(state: GameState, x: number, y: number): number {
  let best = -1;
  let bestD = SLOT_TOUCH_RADIUS * SLOT_TOUCH_RADIUS;
  for (let slot = 0; slot < state.slots.length; slot++) {
    if (!slotAvailable(state, slot)) continue;
    const p = slotPos(slot, state.floors.length);
    const d = dist2(x, y, p.x, p.y + 22);
    if (d < bestD) {
      bestD = d;
      best = slot;
    }
  }
  return best;
}

/** Position écran d'un balcon (le menu radial s'y accroche). */
export function slotScreen(cam: Camera, state: GameState, slot: number): { x: number; y: number } {
  const p = slotPos(slot, state.floors.length);
  return { x: cam.toScreenX(p.x), y: cam.toScreenY(p.y + 24) };
}

/** Balcons disponibles, du sommet vers le bas puis de gauche à droite (ordre de parcours au clavier). */
export function slotsTopDown(state: GameState): number[] {
  const list: number[] = [];
  for (let slot = 0; slot < state.slots.length; slot++) if (slotAvailable(state, slot)) list.push(slot);
  const floors = state.floors.length;
  return list.sort((a, b) => slotPos(b, floors).y - slotPos(a, floors).y || a - b);
}

export interface SlotMenuActions {
  /** Exécute une commande du joueur ; vrai si elle a réussi. */
  cmd(command: Command): boolean;
  reopen(slot: number): void;
  close(): void;
  setPreview(range: number): void;
}

/** Menu d'un balcon : éventail de construction s'il est vide, fiche de la tourelle sinon. */
export function slotMenu(state: GameState, slot: number, at: { x: number; y: number }, viewW: number, act: SlotMenuActions): HTMLElement {
  const handlers: BuildHandlers = {
    build: (s, kind) => { if (act.cmd({ c: 'build', slot: s, kind })) act.close(); },
    upgrade: (s) => { if (act.cmd({ c: 'upgrade', slot: s })) act.reopen(s); },
    sell: (s) => { if (act.cmd({ c: 'sell', slot: s })) act.close(); },
    preview: (kind) => act.setPreview(kind ? TOWERS[kind].levels[0].range * state.modifiers.rangeMul : 0),
    close: () => act.close(),
  };
  if (state.slots[slot]) return towerPanel(state, slot, handlers);
  const unlocked = new Set(unlockedTowers(state.endless ? 99 : state.levelId));
  return buildRadial(state, slot, at.x, at.y, (k) => unlocked.has(k), handlers, viewW);
}

/** Focus clavier sur l'action sans risque : améliorer, une tourelle à l'aperçu, sinon Fermer (jamais Vendre). */
export function focusSlotMenu(menu: HTMLElement): void {
  const q = (sel: string) => menu.querySelector<HTMLElement>(sel);
  (q('[data-testid="ameliorer"]') ?? q('.choix-tour:not(.verrou)') ?? q('[aria-label="Fermer"]'))?.focus({ preventScroll: true });
}
