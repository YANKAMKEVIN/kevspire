import { assetUrl, h } from './dom';

/**
 * Le pop-up de l'écran titre : la tour du jeu (mêmes illustrations qu'en partie) montée en pièces
 * de carton qui se déplient depuis le pli du livre, et les lucioles au bout de leurs tiges.
 */

/** Pièces de la tour, du pli vers le sommet : image et classe de calage (voir identite/livre.css). */
const PIECES: readonly (readonly [image: string, calage: string])[] = [
  ['ile_base', 'ile'],
  ['etage_b', 'rdc'],
  ['etage_c', 'etage'],
  ['sommet', 'sommet'],
  ['coeur', 'coeur'],
];

/** Lucioles : position sur la page (%), hauteur de tige (unités --u), période et décalage (s). */
const LUCIOLES: readonly (readonly [left: number, tige: number, periode: number, retard: number])[] = [
  [7, 34, 3.6, -0.4],
  [16, 58, 4.4, -2.1],
  [27, 22, 3.1, -1.2],
  [73, 26, 3.4, -2.8],
  [82, 62, 4.8, -0.9],
  [92, 40, 3.9, -1.7],
  [63, 12, 2.9, -0.2],
  [38, 9, 3.3, -2.4],
];

/** La tour dépliée : chaque pièce se lève à son tour (rang), puis balance doucement. */
export function popUpTower(): HTMLElement {
  const tower = h('div', { class: 'pop-tour' });
  PIECES.forEach(([image, calage], rang) => {
    tower.append(h('img', { class: `piece ${calage}`, src: assetUrl(image), alt: '', draggable: 'false', style: `--rang:${rang}` }));
  });
  return tower;
}

/** Les lucioles plantées dans le pli : positions fixes, chacune à son rythme. */
export function fireflies(): HTMLElement {
  const box = h('div', { class: 'lucioles' });
  for (const [left, tige, periode, retard] of LUCIOLES) {
    box.append(h('i', { class: 'luciole', style: `left:${left}%;height:calc(var(--u) * ${tige});animation-duration:${periode}s;animation-delay:${retard}s` }));
  }
  return box;
}

/** La scène complète, à poser sur le pli du livre. */
export function popUpScene(): HTMLElement {
  return h('div', { class: 'popup', 'aria-hidden': 'true' }, h('i', { class: 'pop-ombre' }), fireflies(), popUpTower());
}
