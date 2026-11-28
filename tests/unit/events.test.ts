import { beforeEach, describe, expect, it } from 'vitest';
import { botTick } from '../../src/bot/bot';
import { slotId } from '../../src/data/geometry';
import { build } from '../../src/sim/commands';
import { createGame } from '../../src/sim/create';
import { acquireChain, emitHit, emitKill, emitShot, eventStats, recycleEvents, resetEventPool } from '../../src/sim/events';
import { stateHash } from '../../src/sim/replay';
import type { GameEvent, GameState } from '../../src/sim/state';
import { advance, step } from '../../src/sim/step';
import { arena, put } from './helpers';

const FREQUENT = new Set<GameEvent['type']>(['shot', 'hit', 'kill', 'explosion', 'pulse', 'chain']);

/** Joue au bot comme la session de jeu : chaque lot d'événements est rendu à la réserve. */
function play(s: GameState, seconds: number, recycle: boolean) {
  let frequent = 0;
  let peak = 0;
  const seen = new Set<GameEvent['type']>();
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps && s.phase !== 'won' && s.phase !== 'lost'; i++) {
    if (i % 15 === 0) botTick(s);
    step(s);
    let n = 0;
    for (const ev of s.events) {
      if (FREQUENT.has(ev.type)) {
        n++;
        seen.add(ev.type);
      }
    }
    frequent += n;
    peak = Math.max(peak, n);
    if (recycle) recycleEvents(s.events);
    else s.events.length = 0;
  }
  return { frequent, peak, seen };
}

describe('réserve d’événements (perf mobile)', () => {
  beforeEach(() => resetEventPool());

  it('tirs, impacts et Brumâmes vaincues ne créent plus un objet chacun', () => {
    const s = createGame(9, 3);
    const r = play(s, 500, true);
    expect(r.frequent).toBeGreaterThan(2000);
    // Au plus un lot de pointe par sorte d'événement, jamais un objet par occurrence.
    expect(eventStats.created).toBeLessThanOrEqual(r.peak * FREQUENT.size);
    expect(eventStats.created).toBeLessThan(r.frequent / 20);
  });

  it('les six sortes d’événements fréquents passent par la réserve', () => {
    const s = createGame(9, 3);
    const r = play(s, 500, true);
    for (const type of FREQUENT) expect(r.seen.has(type), type).toBe(true);
  });

  it('la réserve ne change pas la partie : même empreinte avec ou sans recyclage', () => {
    const a = createGame(7, 11);
    play(a, 300, true);
    resetEventPool();
    const b = createGame(7, 11);
    play(b, 300, false);
    expect(stateHash(a)).toBe(stateHash(b));
  });

  it('un événement réutilisé est entièrement réécrit (aucun reste du précédent)', () => {
    const s = arena();
    emitKill(s, 10, 20, 'carapace', 7);
    const first = s.events[0];
    recycleEvents(s.events);
    expect(s.events).toHaveLength(0);
    emitKill(s, 30, 40, 'grignot', 2);
    expect(s.events[0]).toBe(first);
    expect(s.events[0]).toEqual({ type: 'kill', x: 30, y: 40, kind: 'grignot', bounty: 2 });
  });

  it('chaque sorte a sa propre réserve : un tir ne revient jamais sous forme d’impact', () => {
    const s = arena();
    emitShot(s, 3, 'mortier');
    recycleEvents(s.events);
    emitHit(s, 1, 2, 'givre', true);
    expect(s.events[0]).toEqual({ type: 'hit', x: 1, y: 2, damageType: 'givre', big: true });
    emitShot(s, 5, 'baliste');
    expect(s.events[1]).toEqual({ type: 'shot', slot: 5, kind: 'baliste' });
  });

  it('un éclair réutilisé repart d’un tracé vide', () => {
    const s = arena();
    const ev = acquireChain();
    ev.points.push(1, 2, 3, 4, 5, 6);
    s.events.push(ev);
    recycleEvents(s.events);
    const again = acquireChain();
    expect(again).toBe(ev);
    expect(again.points).toEqual([]);
  });

  it('les événements rares (construction, vague…) ne sont pas recyclés', () => {
    const s = arena();
    build(s, slotId(0, -1), 'baliste');
    const ev = s.events[0];
    recycleEvents(s.events);
    expect(ev).toEqual(expect.objectContaining({ type: 'build', kind: 'baliste' }));
  });

  it('un consommateur qui garde ses événements (sans les rendre) les retrouve intacts', () => {
    const s = arena();
    build(s, slotId(0, -1), 'baliste');
    put(s, 'grignot', 120, 160);
    const kept: GameEvent[] = [];
    for (let i = 0; i < 240; i++) {
      step(s);
      kept.push(...s.events);
      s.events.length = 0;
    }
    const shots = kept.filter((e) => e.type === 'shot');
    expect(shots.length).toBeGreaterThan(0);
    for (const e of shots) expect(e).toEqual({ type: 'shot', slot: slotId(0, -1), kind: 'baliste' });
  });

  it('advance rend ses événements à la réserve', () => {
    const s = createGame(5, 2);
    for (let i = 0; i < 40; i++) {
      botTick(s);
      advance(s, 0.25);
    }
    const created = eventStats.created;
    expect(created).toBeGreaterThan(0);
    for (let i = 0; i < 200; i++) {
      botTick(s);
      advance(s, 0.25);
    }
    expect(eventStats.created - created).toBeLessThan(created + 30);
  });
});
