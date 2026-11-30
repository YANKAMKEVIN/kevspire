/**
 * Fenêtres accessibles : rôle de dialogue, focus posé sur la première action à l'ouverture
 * et gardé à l'intérieur (Tab et Maj+Tab bouclent), pour jouer au clavier ou au lecteur d'écran.
 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[hidden]'));
}

/** Tab et Maj+Tab restent dans `root`. */
export function trapFocus(root: HTMLElement): void {
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const list = focusables(root);
    if (list.length === 0) return;
    const first = list[0]!;
    const last = list[list.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !root.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  });
}

/** Ajoute une fenêtre à l'écran et place le focus sur sa première action (ou sur elle-même). */
export function openDialog(parent: HTMLElement, el: HTMLElement): void {
  parent.append(el);
  const target = el.querySelector<HTMLElement>('[data-focus]') ?? focusables(el)[0] ?? el;
  target.focus({ preventScroll: true });
}
