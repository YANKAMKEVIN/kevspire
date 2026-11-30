/** Ce que fait le bouton retour d'Android, selon l'écran (logique pure, testée). */
export type ActionRetour = 'quitter' | 'echap' | 'sortie' | 'titre' | 'rien';

export interface EtatRetour {
  /** Écran affiché : title, levels, atelier, bestiaire, settings, ou jeu (partie en cours). */
  ecran: string;
  /** La partie est finie (fenêtre de résultat, ou fin d'un rejeu). */
  partieFinie: boolean;
}

export function actionRetour(e: EtatRetour): ActionRetour {
  // En partie : comme Échap (ferme le menu de tourelle ou la fenêtre, sinon ouvre la pause).
  if (e.ecran === 'jeu') return e.partieFinie ? 'sortie' : 'echap';
  if (e.ecran === 'title') return 'quitter';
  if (e.ecran === 'levels' || e.ecran === 'atelier' || e.ecran === 'bestiaire' || e.ecran === 'settings') return 'titre';
  return 'rien';
}
