/**
 * Ce que fait chaque bouton de la manette, sur les mêmes commandes que le clavier et le doigt :
 * - dans un menu ou une fenêtre : croix (ou stick) pour passer d'un bouton à l'autre, A pour
 *   valider, B pour revenir (comme Échap ou le bouton retour d'Android) ;
 * - en partie : croix haut/bas pour faire défiler, gauche/droite pour parcourir les balcons
 *   (le menu de tourelle s'ouvre et prend la croix), LB/RB balcon précédent/suivant même menu
 *   ouvert, X appelle la vague, Y change la vitesse, LT vise l'Éclat (A frappe au réticule),
 *   RT lance la Rafale, Start met en pause ou reprend.
 */
import type { PadAction } from '../input/gamepad';
import type { KeyAction } from '../input/keyboard';
import { focusables } from '../ui/focus';

/** Ce que la manette peut demander à l'application. */
export interface PadHost {
  /** Partie affichée (null : écran de menu). */
  readonly inGame: boolean;
  /**
   * Zone où la croix déplace le focus : fenêtre ou menu de tourelle ouvert, ou l'écran de menu.
   * null en partie quand rien n'est ouvert : la croix pilote alors le jeu.
   */
  focusScope(): HTMLElement | null;
  /** Visée d'Éclat en cours : A frappe au réticule. */
  readonly aiming: boolean;
  readonly paused: boolean;
  /** Commande de partie (mêmes actions que le clavier, voir game/keys.ts). */
  key(a: KeyAction): void;
  /** B : comme le bouton retour d'Android (src/native/retour.ts). */
  back(): void;
  openPause(): void;
}

const GAME: Partial<Record<PadAction, KeyAction>> = {
  haut: 'monter', bas: 'descendre', gauche: 'balconPrecedent', droite: 'balconSuivant',
  lb: 'balconPrecedent', rb: 'balconSuivant', x: 'vague', y: 'vitesse', lt: 'eclat', rt: 'rafale',
};

/** Focus sur le bouton précédent (-1) ou suivant (1) de la zone, en boucle. */
export function moveFocus(scope: HTMLElement, dir: 1 | -1, preventScroll: boolean): HTMLElement | null {
  const list = focusables(scope);
  if (list.length === 0) return null;
  const active = document.activeElement;
  const i = list.findIndex((el) => el === active);
  const next = i < 0 ? list[dir === 1 ? 0 : list.length - 1]! : list[(i + dir + list.length) % list.length]!;
  next.focus({ preventScroll });
  return next;
}

/** Curseur (volume) focalisé : gauche/droite le règlent par pas de 10. */
function nudgeRange(dir: 1 | -1): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement) || el.type !== 'range') return false;
  const v = Math.max(Number(el.min || 0), Math.min(Number(el.max || 100), Number(el.value) + dir * 10));
  el.value = String(v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function activate(scope: HTMLElement | null): void {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el !== document.body && (!scope || scope.contains(el))) el.click();
  // Rien de focalisé : on se place sur la première action (la bulle de Lumi est elle-même un bouton).
  else if (scope && !moveFocus(scope, 1, true) && scope.matches('[role="button"]')) scope.click();
}

export function handlePad(a: PadAction, host: PadHost): void {
  if (a === 'b') return host.back();
  if (a === 'start') {
    if (!host.inGame) return activate(host.focusScope());
    return host.paused ? host.back() : host.openPause();
  }
  const scope = host.focusScope();
  if (scope) {
    // Menu ou fenêtre : la croix promène le focus, A valide.
    if (a === 'a') return activate(scope);
    if (a === 'haut' || a === 'bas' || a === 'gauche' || a === 'droite') {
      const dir = a === 'haut' || a === 'gauche' ? -1 : 1;
      if ((a === 'gauche' || a === 'droite') && nudgeRange(dir)) return;
      moveFocus(scope, dir, host.inGame);
      return;
    }
  }
  if (!host.inGame) return;
  if (a === 'a') return host.aiming ? host.key('frapper') : undefined;
  const k = GAME[a];
  if (k) host.key(k);
}
