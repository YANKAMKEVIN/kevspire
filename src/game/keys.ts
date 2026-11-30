import { slotPos } from '../data/geometry';
import type { KeyAction } from '../input/keyboard';
import { cycleSlot } from '../input/keyboard';
import type { Camera } from '../render/camera';
import type { GameState } from '../sim/state';
import { slotsTopDown } from './slots';

/** Ce que le clavier peut demander à une partie (mêmes commandes que le doigt). */
export interface KeyHost {
  readonly state: GameState;
  readonly cam: Camera;
  /** Balcon dont le menu est ouvert (-1 : aucun). */
  readonly selected: number;
  /** Fenêtre ouverte, pause ou partie finie : seules Échap et le défilement répondent. */
  readonly busy: boolean;
  /** Rejeu regardé : on ne construit rien. */
  readonly watching: boolean;
  escape(): void;
  openPause(): void;
  callWave(): void;
  toggleSpeed(): void;
  ability(kind: 'eclat' | 'rafale'): void;
  /** Passe la visée d'Éclat en mode clavier (réticule au centre) si elle est active. */
  aimWithKeys(): void;
  strike(x: number, y: number): void;
  openSlot(slot: number): void;
  focusMenu(): void;
}

export function handleKey(a: KeyAction, host: KeyHost): void {
  const cam = host.cam;
  if (a === 'echap') return host.escape();
  if (a === 'monter' || a === 'descendre') {
    cam.targetY += (a === 'monter' ? 1 : -1) * cam.worldViewH * 0.25;
    return;
  }
  if (host.busy) return;
  switch (a) {
    case 'pause': return host.openPause();
    case 'vague': return host.state.phase === 'prep' ? host.callWave() : undefined;
    case 'vitesse': return host.toggleSpeed();
    case 'rafale': return host.ability('rafale');
    case 'eclat':
      host.ability('eclat');
      return host.aimWithKeys();
    case 'frapper': {
      const w = cam.toWorld(cam.viewW / 2, cam.viewH / 2);
      return host.strike(w.x, w.y);
    }
    case 'balconSuivant':
    case 'balconPrecedent': {
      if (host.watching) return;
      const slot = cycleSlot(slotsTopDown(host.state), host.selected, a === 'balconSuivant' ? 1 : -1);
      if (slot < 0) return;
      cam.focusOn(slotPos(slot, host.state.floors.length).y, host.state.floors.length);
      host.openSlot(slot);
      return host.focusMenu();
    }
  }
}
