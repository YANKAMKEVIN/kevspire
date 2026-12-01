import type { EnemyKind, FloorKind } from '../core/types';
import { ENEMIES } from '../data/enemies';
import { FLOORS } from '../data/floors';
import type { GameState } from '../sim/state';
import { assetUrl, h } from './dom';
import { trapFocus } from './focus';
import { icon } from './icons';

const ENEMY_SPRITE: Partial<Record<EnemyKind, string>> = { mereBrume: 'mere_brume' };

let dialogId = 0;

/** Fenêtre modale : rôle de dialogue nommé par son titre, focus gardé à l'intérieur. */
export function modal(testid: string, ...children: (HTMLElement | null)[]): HTMLElement {
  const title = children.find((c) => c?.tagName === 'H3');
  if (title) title.id = `titre-fenetre-${++dialogId}`;
  const el = h('div', { class: 'voile', 'data-testid': testid, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': title?.id },
    h('div', { class: 'panel modale' }, ...children));
  trapFocus(el);
  return el;
}

/** Bouton « Exporter le rejeu » (pour signaler un bug : le fichier rejoue la partie à l'identique). */
export function exportButton(onExport: () => void): HTMLElement {
  return h('button', { class: 'btn discret', 'data-testid': 'exporter-rejeu', onClick: onExport }, 'Exporter le rejeu');
}

export function pauseModal(onResume: () => void, onRestart: () => void, onQuit: () => void, onExport?: () => void): HTMLElement {
  return modal('pause-modale',
    h('h3', {}, 'Pause'),
    h('p', {}, 'Les Brumâmes attendent… pas pour toujours.'),
    h('div', { class: 'pile' },
      h('button', { class: 'btn', 'data-testid': 'continuer', onClick: onResume }, icon('play'), 'Continuer'),
      h('button', { class: 'btn secondaire', onClick: onRestart }, 'Recommencer'),
      h('button', { class: 'btn secondaire', 'data-testid': 'quitter', onClick: onQuit }, 'Quitter (partie sauvegardée)'),
      onExport ? exportButton(onExport) : null,
    ),
    shortcuts(), padShortcuts());
}

/** Aide-mémoire du clavier (masqué sur écran tactile, voir styles.css). */
function shortcuts(): HTMLElement {
  const k = (t: string) => h('kbd', {}, t);
  return h('p', { class: 'raccourcis', 'data-testid': 'raccourcis' },
    k('←'), k('→'), ' balcons · ', k('↑'), k('↓'), ' défiler · ', k('V'), ' vague · ', k('1'), ' Éclat · ', k('2'), ' Rafale · ',
    k('F'), ' vitesse · ', k('P'), ' ou ', k('Échap'), ' pause');
}

/** Aide-mémoire de la manette (affiché seulement quand une manette a servi, voir styles.css). */
function padShortcuts(): HTMLElement {
  const k = (t: string) => h('kbd', {}, t);
  return h('p', { class: 'raccourcis-manette', 'data-testid': 'raccourcis-manette' },
    k('◀'), k('▶'), ' ou ', k('LB'), k('RB'), ' balcons · ', k('▲'), k('▼'), ' défiler · ', k('A'), ' choisir · ', k('B'), ' retour · ',
    k('X'), ' vague · ', k('LT'), ' Éclat · ', k('RT'), ' Rafale · ', k('Y'), ' vitesse · ', k('Start'), ' pause');
}

const FLOOR_ART: Record<FloorKind, string> = { rempart: 'etage_a', atelier: 'etage_c', belvedere: 'etage_a', comptoir: 'etage_b', sanctuaire: 'etage_b' };

export function floorChoiceModal(choices: FloorKind[], onPick: (i: number) => void): HTMLElement {
  return modal('choix-etage',
    h('h3', {}, 'La tour grandit'),
    h('p', {}, 'Choisis le nouvel étage. Ses deux balcons accueilleront des tourelles.'),
    h('div', { class: 'cartes-etage' },
      ...choices.map((kind, i) =>
        h('button', { class: 'carte-etage', 'data-testid': `etage-${i}`, onClick: () => onPick(i) },
          h('img', { src: assetUrl(FLOOR_ART[kind]), alt: '' }),
          h('div', {}, h('div', { class: 'nom' }, FLOORS[kind].name), h('div', { class: 'eff' }, FLOORS[kind].effect)),
        )),
    ));
}

export function lumiDialogue(text: string, onDone: () => void): HTMLElement {
  // Toute la bulle est un bouton : un toucher, Entrée ou Espace font continuer.
  const el = h('div', { class: 'dialogue', 'data-testid': 'dialogue', role: 'button', tabindex: '0', 'aria-label': `Lumi : ${text} Continuer` },
    h('img', { src: assetUrl('gardienne'), alt: '' }),
    h('div', { class: 'panel bulle' }, h('div', { class: 'qui' }, 'Lumi'), text, h('span', { class: 'suite' }, 'Touche pour continuer')),
  );
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onDone();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    onDone();
  });
  return el;
}

export function newEnemyModal(kind: EnemyKind, onDone: () => void): HTMLElement {
  const def = ENEMIES[kind];
  return h('div', { class: 'nouvelle' }, modal('nouvelle-brumame',
    h('div', { class: 'surtitre' }, def.boss ? 'Boss' : 'Nouvelle Brumâme'),
    h('img', { src: assetUrl(ENEMY_SPRITE[kind] ?? kind), alt: '' }),
    h('h3', {}, def.name),
    h('p', {}, def.lore),
    h('button', { class: 'btn', 'data-testid': 'compris', onClick: onDone }, 'Compris !'),
  ));
}

export function banner(title: string, sub: string): HTMLElement {
  document.querySelectorAll('.bandeau').forEach((b) => b.remove());
  const el = h('div', { class: 'bandeau' }, h('span', {}, sub), h('b', {}, title));
  setTimeout(() => el.remove(), 2300);
  return el;
}

/** Fin d'un rejeu regardé : rien n'est enregistré dans la progression. */
export function playbackEndModal(state: GameState, onAgain: () => void, onBack: () => void): HTMLElement {
  const outcome = state.phase === 'won' ? 'Victoire' : state.phase === 'lost' ? 'Défaite' : 'Rejeu arrêté en cours de partie';
  return modal('fin-rejeu',
    h('h3', {}, 'Fin du rejeu'),
    h('p', {}, `${outcome} · vies du Cœur ${state.lives}/${state.maxLives}. Ta progression n’a pas changé.`),
    h('div', { class: 'pile' },
      h('button', { class: 'btn', 'data-testid': 'revoir', onClick: onAgain }, icon('play'), 'Revoir'),
      h('button', { class: 'btn secondaire', 'data-testid': 'retour-reglages', onClick: onBack }, 'Retour aux réglages'),
    ));
}
