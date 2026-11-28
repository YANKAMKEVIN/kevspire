import type { DamageType, EnemyKind, TowerKind } from '../core/types';
import type { GameEvent, GameState } from './state';

/**
 * Réserve des événements fréquents (tirs, impacts, Brumâmes vaincues, explosions,
 * ondes de givre, éclairs) : des dizaines par seconde en fin de partie. Au lieu
 * d'allouer un petit objet à chaque fois, on réutilise ceux que le consommateur
 * (session de jeu, rejeu, `advance`) rend avec `recycleEvents` une fois traités.
 *
 * Contrat : un événement rendu à la réserve sera réécrit. Le rendu et l'audio ne
 * gardent donc aucune référence vers un événement (ni vers le tracé d'un éclair)
 * après l'avoir traité. Un consommateur qui ne rend rien (les tests, `drainEvents`)
 * garde des événements intacts : la réserve se remplit simplement moins.
 *
 * Les événements ne font pas partie de l'état sauvegardé ni de son empreinte :
 * la réserve n'a aucun effet sur le déterminisme.
 */
type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;

const MAX_FREE = 256;
const freeShot: Ev<'shot'>[] = [];
const freeHit: Ev<'hit'>[] = [];
const freeKill: Ev<'kill'>[] = [];
const freeExplosion: Ev<'explosion'>[] = [];
const freePulse: Ev<'pulse'>[] = [];
const freeChain: Ev<'chain'>[] = [];

/** Nombre d'événements fréquents réellement alloués (pour les tests de non-allocation). */
export const eventStats = { created: 0 };

function fresh<T>(make: () => T): T {
  eventStats.created++;
  return make();
}

export function emitShot(state: GameState, slot: number, kind: TowerKind): void {
  const e = freeShot.pop() ?? fresh((): Ev<'shot'> => ({ type: 'shot', slot: 0, kind: 'baliste' }));
  e.slot = slot;
  e.kind = kind;
  state.events.push(e);
}

export function emitHit(state: GameState, x: number, y: number, damageType: DamageType, big: boolean): void {
  const e = freeHit.pop() ?? fresh((): Ev<'hit'> => ({ type: 'hit', x: 0, y: 0, damageType: 'phys', big: false }));
  e.x = x;
  e.y = y;
  e.damageType = damageType;
  e.big = big;
  state.events.push(e);
}

export function emitKill(state: GameState, x: number, y: number, kind: EnemyKind, bounty: number): void {
  const e = freeKill.pop() ?? fresh((): Ev<'kill'> => ({ type: 'kill', x: 0, y: 0, kind: 'grignot', bounty: 0 }));
  e.x = x;
  e.y = y;
  e.kind = kind;
  e.bounty = bounty;
  state.events.push(e);
}

export function emitExplosion(state: GameState, x: number, y: number, radius: number): void {
  const e = freeExplosion.pop() ?? fresh((): Ev<'explosion'> => ({ type: 'explosion', x: 0, y: 0, radius: 0 }));
  e.x = x;
  e.y = y;
  e.radius = radius;
  state.events.push(e);
}

export function emitPulse(state: GameState, slot: number, radius: number): void {
  const e = freePulse.pop() ?? fresh((): Ev<'pulse'> => ({ type: 'pulse', slot: 0, radius: 0 }));
  e.slot = slot;
  e.radius = radius;
  state.events.push(e);
}

/** Événement d'éclair au tracé vide : l'appelant y ajoute les points puis le pousse. */
export function acquireChain(): Ev<'chain'> {
  const e = freeChain.pop() ?? fresh((): Ev<'chain'> => ({ type: 'chain', points: [] }));
  e.points.length = 0;
  return e;
}

function give<T>(list: T[], e: T): void {
  if (list.length < MAX_FREE) list.push(e);
}

/** Rend à la réserve les événements traités et vide la liste. */
export function recycleEvents(list: GameEvent[]): void {
  for (const e of list) {
    switch (e.type) {
      case 'shot': give(freeShot, e); break;
      case 'hit': give(freeHit, e); break;
      case 'kill': give(freeKill, e); break;
      case 'explosion': give(freeExplosion, e); break;
      case 'pulse': give(freePulse, e); break;
      case 'chain': give(freeChain, e); break;
      default: break;
    }
  }
  list.length = 0;
}

/** Vide la réserve (tests). */
export function resetEventPool(): void {
  for (const l of [freeShot, freeHit, freeKill, freeExplosion, freePulse, freeChain] as unknown[][]) l.length = 0;
  eventStats.created = 0;
}
