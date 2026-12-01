import type { EnemyKind } from '../core/types';
import { ENEMIES } from '../data/enemies';
import type { Movement } from '../data/enemies';
import { LEVELS } from '../data/levels';
import { TOWERS, TOWER_ORDER } from '../data/towers';
import type { SaveData } from '../save/schema';
import type { GameState } from '../sim/state';
import { availableEclats } from './progression';
import { UPGRADES, nextRankCost } from './upgrades';

/**
 * Fin de partie : module pur. Titres de victoire qui varient, phrase qui nomme la performance,
 * raison d'une défaite, et ce qui attend le joueur (affiché en dernier).
 */
export const WIN_TITLES = [
  'Victoire !',
  'L’aube est sauve !',
  'Tour imprenable !',
  'Brumâmes en déroute !',
  'Le Cœur rayonne !',
  'Quelle défense !',
  'La Flèche tient bon !',
  'Garde d’élite !',
] as const;
export const FAIL_TITLE = 'Le Cœur s’éteint…';

const pl = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Titre de victoire : il change d'une partie à l'autre (graine, niveau, score), sans hasard caché. */
export function victoryTitle(state: GameState): string {
  const key = Math.abs(Math.floor(state.seed)) + state.levelId * 3 + state.stats.kills + state.lives * 5;
  return WIN_TITLES[key % WIN_TITLES.length]!;
}

/** Une phrase qui dit ce que le joueur a réussi, chiffres à l'appui. */
export function performanceLine(state: GameState, stars: number): string {
  const { lives, maxLives } = state;
  const kills = pl(state.stats.kills, 'Brumâme dissipée', 'Brumâmes dissipées');
  const lost = maxLives - lives;
  if (lost <= 0) return `Sans faute : le Cœur garde ses ${maxLives} vies, ${kills}.`;
  if (stars >= 3) return `Presque sans faute : ${pl(lost, 'vie perdue', 'vies perdues')} sur ${maxLives}, ${kills}.`;
  if (stars === 2) return `Défense solide : ${kills}, ${lives} vies sur ${maxLives} gardées au Cœur.`;
  return `Victoire à l’arraché : il ne restait que ${pl(lives, 'vie', 'vies')} au Cœur.`;
}

/** Ascension infinie : la vague atteinte, et le record. */
export function endlessLine(state: GameState, newBest: boolean, best: number): string {
  if (newBest) return `Nouveau record d’ascension : ${pl(state.waveIndex, 'vague tenue', 'vagues tenues')} !`;
  return `La tour a tenu ${pl(state.waveIndex, 'vague', 'vagues')}. Record à battre : vague ${best}.`;
}

const RULE: Record<Movement, string> = {
  climber: 'Cette Brumâme grimpe par les murs : couvre les deux côtés dès les balcons du bas.',
  flier: 'Cette Brumâme vole droit vers le Cœur : garde des tourelles près du sommet (le Mortier ne touche pas ce qui vole).',
  burrower: 'Cette Brumâme creuse et surgit à mi-hauteur : garde une tourelle dans les étages du haut.',
};

export interface FailureReason {
  /** Ce qui s'est passé. */
  why: string;
  /** La brèche principale et la règle à retenir. */
  rule: string;
}

/** Pourquoi la partie est perdue : la vague, la Brumâme qui a le plus percé, et la règle qu'elle impose. */
export function failureReason(state: GameState, leaks: Partial<Record<EnemyKind, number>>): FailureReason {
  const total = Number.isFinite(state.totalWaves) ? ` sur ${state.totalWaves}` : '';
  const why = `Le Cœur a perdu ses ${state.maxLives} vies à la vague ${state.waveIndex + 1}${total}.`;
  let worst: EnemyKind | null = null;
  for (const [kind, n] of Object.entries(leaks) as [EnemyKind, number][]) {
    if (n > 0 && (worst === null || n > (leaks[worst] ?? 0))) worst = kind;
  }
  if (!worst) return { why, rule: 'Pose plus de tourelles avant de lancer la vague, et améliore celles du bas.' };
  const def = ENEMIES[worst];
  return { why, rule: `Brèche principale : ${def.name} (${pl(leaks[worst] ?? 0, 'vie prise', 'vies prises')}). ${RULE[def.movement]}` };
}

export interface RewardInput {
  save: SaveData;
  state: GameState;
  stars: number;
  /** Première victoire sur ce niveau. */
  firstWin: boolean;
}

/** Vies à garder en plus pour gagner une étoile (voir starsFor : 2 étoiles à 50 %, 3 à 90 %). */
function livesForNextStar(state: GameState, stars: number): number {
  const need = Math.ceil(state.maxLives * (stars >= 2 ? 0.9 : 0.5));
  return Math.max(1, need - state.lives);
}

/** Ce qui attend le joueur après une victoire de campagne : toujours affiché en dernier. */
export function nextReward({ save, state, stars, firstWin }: RewardInput): string {
  const next = LEVELS[LEVELS.findIndex((l) => l.id === state.levelId) + 1];
  if (firstWin && next) {
    const tower = TOWER_ORDER.find((k) => TOWERS[k].unlockLevel === next.id);
    if (tower) return `Nouvelle tourelle au niveau ${next.id} : ${TOWERS[tower].name}.`;
  }
  if (firstWin && state.levelId === 3) return 'Ascension infinie ouverte : jusqu’où tiendra ta tour ?';
  const eclats = availableEclats(save);
  const offer = UPGRADES.map((def) => ({ def, cost: nextRankCost(def, save.upgrades[def.id]) }))
    .filter((u): u is { def: (typeof UPGRADES)[number]; cost: number } => u.cost !== null && u.cost <= eclats)
    .sort((a, b) => a.cost - b.cost)[0];
  if (offer) return `${pl(eclats, 'éclat', 'éclats')} en poche : « ${offer.def.name} » t’attend à l’Atelier.`;
  if (stars < 3) return `Encore ${pl(livesForNextStar(state, stars), 'vie', 'vies')} à garder pour décrocher ${stars + 1} étoiles.`;
  if (next) return `Prochain défi : niveau ${next.id}, ${next.name}.`;
  return 'Campagne terminée : l’Ascension infinie t’attend.';
}

/** Ascension infinie : un éclat tous les 5 paliers de record. */
export function endlessReward(best: number): string {
  const left = 5 - (best % 5);
  return `Encore ${pl(left, 'vague', 'vagues')} de record pour un éclat de plus.`;
}

export interface Verdict {
  won: boolean;
  title: string;
  /** Victoire : la performance. Défaite : ce qui s'est passé, puis la règle à retenir. */
  lines: string[];
  /** Prochaine récompense (victoire seulement). */
  reward: string | null;
}

export interface VerdictInput extends RewardInput {
  newBest: boolean;
  leaks: Partial<Record<EnemyKind, number>>;
}

export function verdict(input: VerdictInput): Verdict {
  const { state, save } = input;
  if (state.endless) {
    return { won: true, title: `Vague ${state.waveIndex}`, lines: [endlessLine(state, input.newBest, save.bestEndlessWave)], reward: endlessReward(save.bestEndlessWave) };
  }
  if (state.phase !== 'won') {
    const r = failureReason(state, input.leaks);
    return { won: false, title: FAIL_TITLE, lines: [r.why, r.rule], reward: null };
  }
  return { won: true, title: victoryTitle(state), lines: [performanceLine(state, input.stars)], reward: nextReward(input) };
}
