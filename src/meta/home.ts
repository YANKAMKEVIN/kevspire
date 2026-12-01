import { ENDLESS_ID, LEVELS } from '../data/levels';
import type { SaveData } from '../save/schema';

/** Ce que lance le gros bouton de l'accueil : un seul toucher mène au jeu. */
export type HomeAction =
  | { kind: 'reprendre'; label: string }
  | { kind: 'niveau'; levelId: number; label: string };

/**
 * Action principale de l'écran titre : reprendre la partie en cours, sinon le prochain niveau
 * à gagner (« Jouer » pour un nouveau joueur), sinon l'Ascension infinie une fois la campagne finie.
 */
export function homeAction(save: SaveData): HomeAction {
  if (save.run) return { kind: 'reprendre', label: `Reprendre · ${save.run.endless ? 'Ascension' : `Niveau ${save.run.levelId}`}` };
  const won = (id: number) => (save.levels[String(id)]?.stars ?? 0) > 0;
  const next = LEVELS.find((l) => !won(l.id));
  if (!next) return { kind: 'niveau', levelId: ENDLESS_ID, label: 'Ascension infinie' };
  return { kind: 'niveau', levelId: next.id, label: LEVELS.some((l) => won(l.id)) ? `Niveau ${next.id}` : 'Jouer' };
}
