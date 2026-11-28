import { describe, expect, it } from 'vitest';
import { botTick } from '../../src/bot/bot';
import { runLevelWithBot } from '../../src/bot/run';
import { ENDLESS_ID } from '../../src/data/levels';
import {
  MAX_REPLAY_BYTES, MAX_REPLAY_TICKS, REPLAY_FORMAT, checkReplay, decodeReplay, encodeReplay, replayFileName, snapshotReplay,
} from '../../src/save/replayFile';
import { createGame } from '../../src/sim/create';
import { startRecording } from '../../src/sim/replay';
import type { Replay } from '../../src/sim/replay';
import type { GameState } from '../../src/sim/state';
import { advance } from '../../src/sim/step';

const NOW = new Date('2026-11-28T21:05:00Z');

/** Joue `seconds` au bot en enregistrant ; renvoie l'état et l'enregistrement en cours. */
function partial(levelId: number, seed: number, seconds: number): { state: GameState; replay: Replay } {
  const state = createGame(levelId, seed);
  const replay = startRecording(state);
  for (let t = 0; t < seconds && state.phase !== 'won' && state.phase !== 'lost'; t += 0.25) {
    botTick(state, [], replay.entries);
    advance(state, 0.25);
  }
  return { state, replay };
}

/** Fichier encodé puis modifié par `edit` (sur l'objet JSON brut). */
function tampered(replay: Replay, edit: (raw: { replay: Record<string, unknown> } & Record<string, unknown>) => void): string {
  const raw = JSON.parse(encodeReplay(replay, '0.1.0', NOW));
  edit(raw);
  return JSON.stringify(raw);
}

function decodeOk(text: string) {
  const d = decodeReplay(text);
  if (!d.ok) throw new Error(d.reason);
  return d.file;
}

describe('fichier de rejeu : export', () => {
  it('une partie gagnée exportée puis relue est fidèle (victoire, vies, commandes)', () => {
    const run = runLevelWithBot(3, 4);
    const file = decodeOk(encodeReplay(run.replay, '0.1.0', NOW));
    expect(file.format).toBe(REPLAY_FORMAT);
    expect(file.game).toBe('0.1.0');
    expect(file.exportedAt).toBe(NOW.toISOString());
    const rep = checkReplay(file.replay);
    expect(rep.faithful).toBe(true);
    expect(rep.outcome).toBe('won');
    expect(rep.lives).toBe(run.state.lives);
    expect(rep.commands).toBe(run.replay.entries.length);
    expect(rep.where).toMatch(/^Niveau 3 · /);
    expect(rep.seconds).toBe(Math.round(run.replay.endTick / 60));
  });

  it('un export en pleine partie s’arrête sur l’état actuel, sans toucher l’enregistrement en cours', () => {
    const { state, replay } = partial(6, 9, 80);
    const before = replay.entries.length;
    const snap = snapshotReplay(replay, state);
    expect(replay.endHash).toBe('');
    expect(snap.entries).not.toBe(replay.entries);
    replay.entries.push({ tick: 999999, cmd: { c: 'callWave' } });
    expect(snap.entries).toHaveLength(before);
    const rep = checkReplay(decodeOk(encodeReplay(snap, '0.1.0')).replay);
    expect(rep.faithful).toBe(true);
    expect(rep.outcome).toBe('running');
  });

  it('une Ascension infinie exportée se relit et se rejoue (vagues illimitées malgré le JSON)', () => {
    const { state, replay } = partial(ENDLESS_ID, 3, 120);
    const file = decodeOk(encodeReplay(snapshotReplay(replay, state), '0.1.0'));
    expect(file.replay.start.totalWaves).toBe(Number.POSITIVE_INFINITY);
    const rep = checkReplay(file.replay);
    expect(rep.faithful).toBe(true);
    expect(rep.where).toBe('Ascension infinie');
  });

  it('nom de fichier lisible, sans caractère interdit sous Windows', () => {
    const { replay } = partial(2, 1, 1);
    expect(replayFileName(replay, NOW)).toBe('kevspire-rejeu-niveau-2-2026-11-28-21-05.json');
    const endless = partial(ENDLESS_ID, 1, 1).replay;
    expect(replayFileName(endless, NOW)).toMatch(/^kevspire-rejeu-ascension-[\d-]+\.json$/);
    expect(replayFileName(replay, NOW)).not.toMatch(/[:\\/*?"<>|]/);
  });
});

describe('fichier de rejeu : lecture d’un fichier abîmé ou trafiqué', () => {
  const base = () => runLevelWithBot(1, 2).replay;

  it.each([
    ['du texte qui n’est pas du JSON', 'bonjour', /JSON illisible/],
    ['un JSON sans signature', '{"replay":{}}', /pas un rejeu/],
    ['un tableau', '[]', /pas un rejeu/],
    ['null', 'null', /pas un rejeu/],
  ])('refuse %s', (_label, text, reason) => {
    const d = decodeReplay(text);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toMatch(reason);
  });

  it('refuse un fichier trop volumineux sans le lire', () => {
    const d = decodeReplay(' '.repeat(MAX_REPLAY_BYTES + 1));
    expect(d.ok).toBe(false);
  });

  it('refuse une autre version du format', () => {
    const d = decodeReplay(tampered(base(), (r) => { r.replay.version = 2; }));
    expect(d).toEqual({ ok: false, reason: expect.stringMatching(/autre version/) });
  });

  it('refuse un état de départ abîmé (niveau inconnu, or manquant)', () => {
    expect(decodeReplay(tampered(base(), (r) => { (r.replay.start as GameState).levelId = 77; })).ok).toBe(false);
    expect(decodeReplay(tampered(base(), (r) => { delete (r.replay.start as Partial<GameState>).gold; })).ok).toBe(false);
  });

  it.each([
    ['une commande inconnue', (r: Replay) => { (r.entries[0] as { cmd: unknown }).cmd = { c: 'tricher' }; }],
    ['une tourelle inconnue', (r: Replay) => { (r.entries[0] as { cmd: unknown }).cmd = { c: 'build', slot: 0, kind: 'canon' }; }],
    ['un emplacement négatif', (r: Replay) => { (r.entries[0] as { cmd: unknown }).cmd = { c: 'sell', slot: -1 }; }],
    ['un pouvoir sans coordonnées', (r: Replay) => { (r.entries[0] as { cmd: unknown }).cmd = { c: 'ability', kind: 'eclat', x: null, y: 3 }; }],
    ['des pas qui reculent', (r: Replay) => { r.entries[1]!.tick = -1; }],
    ['un pas non entier', (r: Replay) => { r.entries[0]!.tick = 1.5; }],
    ['une commande après la fin', (r: Replay) => { r.entries[r.entries.length - 1]!.tick = r.endTick + 10; }],
    ['une fin manquante', (r: Replay) => { delete (r as Partial<Replay>).endTick; }],
    ['une partie de plus de 3 heures', (r: Replay) => { r.endTick = MAX_REPLAY_TICKS + 1; }],
  ])('refuse un journal avec %s', (_label, edit) => {
    const d = decodeReplay(tampered(base(), (raw) => edit(raw.replay as unknown as Replay)));
    expect(d.ok).toBe(false);
  });

  it('une empreinte modifiée donne un rejeu divergent (lisible, mais pas fidèle)', () => {
    const file = decodeOk(tampered(base(), (r) => { r.replay.endHash = 'deadbeef'; }));
    const rep = checkReplay(file.replay);
    expect(rep.faithful).toBe(false);
    expect(rep.problem).toMatch(/empreinte/);
  });

  it('une commande impossible au rejeu donne un rejeu divergent qui explique pourquoi', () => {
    const file = decodeOk(tampered(base(), (r) => {
      const entries = (r.replay as unknown as Replay).entries;
      entries.splice(0, 0, { tick: 0, cmd: { c: 'upgrade', slot: 0 } });
    }));
    const rep = checkReplay(file.replay);
    expect(rep.faithful).toBe(false);
    expect(rep.problem).toMatch(/upgrade refusée/);
  });

  it('les champs d’information absents ne bloquent pas la lecture', () => {
    const file = decodeOk(tampered(base(), (r) => { delete r.game; delete r.exportedAt; }));
    expect(file.game).toBe('?');
    expect(checkReplay(file.replay).faithful).toBe(true);
  });
});
