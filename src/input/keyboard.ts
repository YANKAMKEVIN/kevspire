/**
 * Clavier en partie : tout ce que le doigt fait doit pouvoir se faire sans souris.
 * La correspondance touche → action est pure (testée sans navigateur) ; `attachKeyboard`
 * la branche sur la fenêtre pour la durée d'une partie.
 */
export type KeyAction =
  | 'echap'
  | 'pause'
  | 'monter'
  | 'descendre'
  | 'balconSuivant'
  | 'balconPrecedent'
  | 'vague'
  | 'vitesse'
  | 'eclat'
  | 'rafale'
  | 'frapper';

export interface KeyInfo {
  key: string;
  /** Un champ de saisie ou un curseur a le focus : ses touches lui appartiennent. */
  inField: boolean;
  /** Un bouton a le focus : Entrée et Espace l'activent nativement. */
  onButton: boolean;
  /** Le joueur vise un Éclat d'aube. */
  targeting: boolean;
  ctrl: boolean;
}

/** Touche → action du jeu (null : la touche n'appartient pas au jeu). */
export function keyAction(k: KeyInfo): KeyAction | null {
  if (k.ctrl) return null;
  if (k.key === 'Escape') return 'echap';
  if (k.inField) return null;
  switch (k.key) {
    case 'p': case 'P': return 'pause';
    case 'ArrowUp': case 'PageUp': return 'monter';
    case 'ArrowDown': case 'PageDown': return 'descendre';
    case 'ArrowRight': case ']': return 'balconSuivant';
    case 'ArrowLeft': case '[': return 'balconPrecedent';
    case 'v': case 'V': return 'vague';
    case 'f': case 'F': case '+': return 'vitesse';
    case '1': case '&': return 'eclat';
    case '2': case 'é': return 'rafale';
    case 'Enter': case ' ': return k.targeting && !k.onButton ? 'frapper' : null;
    default: return null;
  }
}

/** Balcon suivant (dir = 1) ou précédent (dir = -1) dans la liste, en boucle ; -1 si la liste est vide. */
export function cycleSlot(available: readonly number[], current: number, dir: 1 | -1): number {
  const n = available.length;
  if (n === 0) return -1;
  const i = available.indexOf(current);
  if (i < 0) return dir === 1 ? available[0]! : available[n - 1]!;
  return available[(i + dir + n) % n]!;
}

export function attachKeyboard(target: Window, isTargeting: () => boolean, onAction: (a: KeyAction) => void): () => void {
  const down = (e: KeyboardEvent) => {
    if (e.repeat && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    const tag = el?.tagName;
    const action = keyAction({
      key: e.key,
      inField: tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT',
      onButton: tag === 'BUTTON' || el?.getAttribute('role') === 'button',
      targeting: isTargeting(),
      ctrl: e.ctrlKey || e.metaKey || e.altKey,
    });
    if (!action) return;
    e.preventDefault();
    onAction(action);
  };
  target.addEventListener('keydown', down);
  return () => target.removeEventListener('keydown', down);
}
