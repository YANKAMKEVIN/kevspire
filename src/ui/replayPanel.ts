import { checkReplay, decodeReplay } from '../save/replayFile';
import type { AppApi } from './api';
import { h } from './dom';

const OUTCOME = { won: 'victoire', lost: 'défaite', running: 'partie en cours' } as const;

/**
 * Réglages › Rejeux : ouvrir un fichier exporté (« Exporter le rejeu »), le rejouer
 * en coulisses pour vérifier qu'il redonne la même partie, puis le revoir à l'écran.
 */
export function replayPanel(api: AppApi): HTMLElement {
  const result = h('div', { class: 'rejeu-resultat', 'data-testid': 'rejeu-resultat', role: 'status', 'aria-live': 'polite' });
  const input = h('input', { type: 'file', accept: '.json,application/json', class: 'cache', 'data-testid': 'fichier-rejeu', 'aria-label': 'Fichier de rejeu' });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void file.text().then((text) => show(text), () => fail('Fichier illisible.'));
    input.value = '';
  });
  const fail = (reason: string) => {
    result.dataset.etat = 'refuse';
    result.replaceChildren(h('b', {}, 'Rejeu refusé'), h('span', {}, reason));
  };
  const show = (text: string) => {
    const decoded = decodeReplay(text);
    if (!decoded.ok) return fail(decoded.reason);
    const replay = decoded.file.replay;
    const rep = checkReplay(replay);
    result.dataset.etat = rep.faithful ? 'fidele' : 'divergent';
    const lines = [
      `${rep.where} · ${rep.commands} commandes · ${Math.floor(rep.seconds / 60)} min ${rep.seconds % 60} s de jeu`,
      rep.faithful ? `Fin : ${OUTCOME[rep.outcome]}, vague ${rep.wave}, vies ${rep.lives}/${rep.maxLives}.` : rep.problem ?? '',
      decoded.file.game ? `Exporté par la version ${decoded.file.game}.` : '',
    ];
    result.replaceChildren(
      h('b', {}, rep.faithful ? 'Rejeu fidèle' : 'Rejeu divergent'),
      ...lines.filter(Boolean).map((l) => h('span', {}, l)),
      h('button', { class: 'btn', 'data-testid': 'revoir-rejeu', onClick: () => api.watchReplay(replay) }, 'Revoir la partie'),
    );
  };
  return h('div', { class: 'feuillet reglage rejeux' },
    h('label', {}, 'Rejeux', h('small', {}, 'Ouvre un fichier exporté depuis la pause ou la fin de partie pour le vérifier et le revoir.')),
    h('button', { class: 'btn secondaire', 'data-testid': 'ouvrir-rejeu', onClick: () => input.click() }, 'Ouvrir un rejeu'),
    input,
    result,
  );
}
