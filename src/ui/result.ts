import type { Verdict } from '../meta/praise';
import type { GameState } from '../sim/state';
import { exportButton, modal } from './dialogs';
import { h } from './dom';
import { icon } from './icons';

export interface ResultInfo {
  stars: number;
  eclats: number;
  endless: boolean;
  hasNext: boolean;
}

export interface ResultHandlers {
  next(): void;
  retry(): void;
  menu(): void;
  exportReplay?(): void;
}

/** Durée du défilement d'un compteur du bilan. */
const COUNT_MS = 600;
/** Écart entre deux éléments de la file (voir .file dans hud.css). */
const FILE_STEP_MS = 300;

const calm = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fait défiler un compteur de 0 à sa valeur (appelé quand sa ligne arrive à l'écran). */
function roll(el: HTMLElement, to: number, prefix: string): void {
  let start = 0;
  const tick = (t: number): void => {
    if (!start) start = t;
    const k = Math.min(1, (t - start) / COUNT_MS);
    el.textContent = `${prefix}${Math.round(to * (1 - (1 - k) ** 3))}`;
    if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    else el.textContent = `${prefix}${to}`;
  };
  requestAnimationFrame(tick);
}

/**
 * Bilan dont les compteurs défilent quand il arrive dans la file. La valeur finale est écrite
 * d'emblée : si l'animation ne démarre pas (mouvement réduit), rien ne reste à zéro.
 */
function bilanGrid(cells: [label: string, value: number | string, prefix?: string][]): HTMLElement {
  const rolls: (() => void)[] = [];
  const box = h('div', { class: 'bilan' }, ...cells.map(([label, value, prefix = '']) => {
    const b = h('b', {}, `${prefix}${value}`);
    if (typeof value === 'number') {
      b.dataset.valeur = String(value);
      if (value > 0) rolls.push(() => roll(b, value, prefix));
    }
    return h('div', {}, label, b);
  }));
  box.addEventListener('animationstart', (e) => {
    if (e.target === box && !calm()) for (const r of rolls) r();
  }, { once: true });
  return box;
}

/** Donne son rang d'arrivée à chaque élément : un toutes les 300 ms (voir .file). */
function inFile(items: (HTMLElement | null)[]): (HTMLElement | null)[] {
  let i = 0;
  for (const el of items) el?.style.setProperty('--i', String(i++));
  return items;
}

/**
 * Fin de partie. Victoire : titre, étoiles, performance, bilan et boutons arrivent en file,
 * la prochaine récompense en dernier ; les boutons répondent tout de suite (la fête ne bloque
 * pas la main). Défaite : courte, elle dit pourquoi et se relance en un toucher.
 */
export function resultModal(state: GameState, info: ResultInfo, v: Verdict, on: ResultHandlers): HTMLElement {
  const menu = h('button', { class: 'btn secondaire', 'data-testid': 'menu', onClick: on.menu }, 'Niveaux');
  const exportBtn = on.exportReplay ? exportButton(on.exportReplay) : null;
  if (!v.won) {
    return modal('defaite',
      h('h3', {}, v.title),
      h('p', { class: 'pourquoi', 'data-testid': 'pourquoi' }, v.lines[0]),
      h('p', { class: 'regle', 'data-testid': 'regle' }, v.lines[1]),
      h('div', { class: 'pile' },
        h('button', { class: 'btn', 'data-testid': 'rejouer', onClick: on.retry }, icon('play'), 'Réessayer'),
        h('div', { class: 'duo' }, menu), exportBtn));
  }
  const campaign = !info.endless;
  // Un seul bouton d'action : le niveau suivant s'il existe, sinon rejouer.
  const toNext = campaign && info.hasNext;
  const starsRow = h('div', { class: 'grosses-etoiles', role: 'img', 'aria-label': `${info.stars} étoile${info.stars > 1 ? 's' : ''} sur 3` });
  for (let i = 0; i < 3; i++) {
    const st = icon('star', i < info.stars ? 'ico on' : 'ico');
    st.style.animationDelay = `${FILE_STEP_MS / 1000 + 0.1 + i * 0.15}s`;
    starsRow.append(st);
  }
  const items = inFile([
    h('h3', { 'data-testid': 'titre-victoire' }, v.title),
    campaign ? starsRow : null,
    h('p', { class: 'exploit', 'data-testid': 'exploit' }, v.lines[0]),
    bilanGrid([
      ['Brumâmes dissipées', state.stats.kills],
      ['Vies du Cœur', `${state.lives}/${state.maxLives}`],
      ['Or gagné', state.stats.goldEarned],
      ['Éclats gagnés', info.eclats, '+'],
    ]),
    h('div', { class: 'pile' },
      toNext
        ? h('button', { class: 'btn', 'data-testid': 'suivant', onClick: on.next }, icon('play'), 'Niveau suivant')
        : h('button', { class: 'btn', 'data-testid': 'rejouer', onClick: on.retry }, icon('play'), 'Rejouer'),
      h('div', { class: 'duo' }, toNext ? h('button', { class: 'btn secondaire', 'data-testid': 'rejouer', onClick: on.retry }, 'Rejouer') : null, menu),
      exportBtn),
    v.reward ? h('p', { class: 'suite-recompense', 'data-testid': 'suite' }, icon('star'), h('span', {}, v.reward)) : null,
  ]);
  // La récompense arrive en dernier mais se lit au-dessus des boutons.
  const [title, stars, exploit, bilan, pile, reward] = items;
  const el = modal('victoire', title ?? null, stars ?? null, exploit ?? null, bilan ?? null, reward ?? null, pile ?? null);
  el.querySelector('.modale')?.classList.add('file');
  return el;
}
