import type { TowerKind } from '../core/types';
import { FLOOR_ORDER } from '../data/floors';
import { TOWER_ORDER } from '../data/towers';
import { ENDLESS_ID, getLevel } from '../data/levels';
import { finishRecording, playReplay, ReplayDivergence, stateHash } from '../sim/replay';
import type { Command, Replay, ReplayEntry } from '../sim/replay';
import type { GameState } from '../sim/state';
import { sanitizeRun } from './runCheck';

/**
 * Fichier de rejeu : ce qu'un joueur exporte (bouton « Exporter le rejeu ») pour
 * signaler un bug, et ce que « Vérifier un rejeu » relit. Le format est du JSON
 * lisible, avec une signature pour reconnaître le fichier et la version du jeu.
 */
export const REPLAY_FORMAT = 'kevspire-rejeu';
/** Au-delà, le fichier est refusé (une partie très longue fait quelques centaines de Ko). */
export const MAX_REPLAY_BYTES = 5_000_000;
/** Durée maximale rejouée : 3 heures de jeu (un fichier piégé ne bloque pas la page). */
export const MAX_REPLAY_TICKS = 3 * 3600 * 60;

export interface ReplayFile {
  format: typeof REPLAY_FORMAT;
  /** Version du jeu qui a écrit le fichier (information, pas une condition). */
  game: string;
  /** Date d'export (ISO). */
  exportedAt: string;
  replay: Replay;
}

/** Copie figée d'un enregistrement en cours, arrêtée sur l'état actuel (sans toucher l'original). */
export function snapshotReplay(replay: Replay, state: GameState): Replay {
  return finishRecording({ ...replay, entries: replay.entries.slice() }, state);
}

export function encodeReplay(replay: Replay, game: string, now = new Date()): string {
  const file: ReplayFile = { format: REPLAY_FORMAT, game, exportedAt: now.toISOString(), replay };
  return JSON.stringify(file);
}

/** Nom de fichier proposé au téléchargement. */
export function replayFileName(replay: Replay, now = new Date()): string {
  const where = replay.start.levelId === ENDLESS_ID ? 'ascension' : `niveau-${replay.start.levelId}`;
  const stamp = now.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return `kevspire-rejeu-${where}-${stamp}.json`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validCommand(c: unknown): c is Command {
  if (!isObj(c)) return false;
  switch (c.c) {
    case 'build': return isInt(c.slot) && TOWER_ORDER.includes(c.kind as TowerKind);
    case 'upgrade':
    case 'sell': return isInt(c.slot);
    case 'callWave': return true;
    case 'chooseFloor': return isInt(c.index) && (c.index as number) < FLOOR_ORDER.length;
    case 'ability': return (c.kind === 'eclat' || c.kind === 'rafale') && fin(c.x) && fin(c.y);
    default: return false;
  }
}

export type DecodeResult = { ok: true; file: ReplayFile } | { ok: false; reason: string };

/** Lit et valide un fichier de rejeu. Ne lève jamais d'erreur : un fichier abîmé est refusé avec une raison. */
export function decodeReplay(text: string): DecodeResult {
  if (text.length > MAX_REPLAY_BYTES) return { ok: false, reason: 'Fichier trop volumineux.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'Ce fichier n’est pas un rejeu de Tour Ultime (JSON illisible).' };
  }
  if (!isObj(raw) || raw.format !== REPLAY_FORMAT || !isObj(raw.replay)) {
    return { ok: false, reason: 'Ce fichier n’est pas un rejeu de Tour Ultime.' };
  }
  const r = raw.replay;
  if (r.version !== 1) return { ok: false, reason: 'Rejeu écrit par une autre version du jeu.' };
  const start = sanitizeRun(r.start);
  if (!start) return { ok: false, reason: 'État de départ abîmé.' };
  if (!Array.isArray(r.entries) || !isInt(r.endTick) || typeof r.endHash !== 'string') {
    return { ok: false, reason: 'Journal de commandes abîmé.' };
  }
  if ((r.endTick as number) > MAX_REPLAY_TICKS) return { ok: false, reason: 'Rejeu trop long (plus de 3 heures de jeu).' };
  let last = -1;
  for (const e of r.entries as unknown[]) {
    if (!isObj(e) || !isInt(e.tick) || e.tick < last || !validCommand(e.cmd)) return { ok: false, reason: 'Journal de commandes abîmé.' };
    last = e.tick;
  }
  if (last > (r.endTick as number)) return { ok: false, reason: 'Journal de commandes abîmé.' };
  const replay: Replay = {
    version: 1,
    start,
    entries: r.entries as ReplayEntry[],
    endTick: r.endTick as number,
    endHash: r.endHash,
  };
  return {
    ok: true,
    file: {
      format: REPLAY_FORMAT,
      game: typeof raw.game === 'string' ? raw.game : '?',
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      replay,
    },
  };
}

export interface ReplayReport {
  /** Le rejeu redonne exactement l'état final enregistré. */
  faithful: boolean;
  where: string;
  commands: number;
  /** Durée de jeu en secondes. */
  seconds: number;
  outcome: 'won' | 'lost' | 'running';
  lives: number;
  maxLives: number;
  wave: number;
  /** Raison d'un rejeu infidèle. */
  problem?: string;
}

/** Rejoue un fichier validé et décrit le résultat (pour l'écran « Vérifier un rejeu »). */
export function checkReplay(replay: Replay): ReplayReport {
  const id = replay.start.levelId;
  const where = id === ENDLESS_ID ? 'Ascension infinie' : `Niveau ${id} · ${getLevel(id).name}`;
  const base = { where, commands: replay.entries.length, seconds: Math.round(replay.endTick / 60) };
  try {
    const end = playReplay(replay);
    const faithful = stateHash(end) === replay.endHash;
    return {
      ...base,
      faithful,
      outcome: end.phase === 'won' || end.phase === 'lost' ? end.phase : 'running',
      lives: end.lives,
      maxLives: end.maxLives,
      wave: Math.min(end.waveIndex + 1, Number.isFinite(end.totalWaves) ? end.totalWaves : end.waveIndex + 1),
      problem: faithful ? undefined : 'L’état final ne correspond pas à l’empreinte enregistrée.',
    };
  } catch (e) {
    if (!(e instanceof ReplayDivergence)) throw e;
    return { ...base, faithful: false, outcome: 'running', lives: 0, maxLives: 0, wave: 0, problem: e.message };
  }
}
