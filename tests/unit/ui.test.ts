// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createGame } from '../../src/sim/create';
import { floorChoiceModal, lumiDialogue, pauseModal } from '../../src/ui/dialogs';
import { focusables, openDialog } from '../../src/ui/focus';
import { Hud } from '../../src/ui/hud';
import { buildRadial } from '../../src/ui/buildMenu';

const noop = () => undefined;
const handlers = { pause: noop, callWave: noop, toggleSpeed: noop, ability: noop };

/** Compte les écritures DOM (texte, attributs, nœuds) faites par `fn` sous `root`. */
async function mutations(root: HTMLElement, fn: () => void): Promise<number> {
  const seen: MutationRecord[] = [];
  const obs = new MutationObserver((list) => seen.push(...list));
  obs.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  fn();
  await Promise.resolve();
  seen.push(...obs.takeRecords());
  obs.disconnect();
  return seen.length;
}

describe('HUD : le DOM n’est touché que si l’affichage change', () => {
  it('aucune écriture quand l’état ne bouge pas, même à chaque image', async () => {
    const s = createGame(1, 1);
    const hud = new Hud(handlers);
    document.body.append(hud.root);
    hud.update(s);
    expect(await mutations(hud.root, () => { for (let i = 0; i < 30; i++) hud.update(s); })).toBe(0);
    hud.root.remove();
  });

  it('pendant la vague : l’anneau de recharge n’est réécrit qu’au pixel près', async () => {
    const s = createGame(1, 1);
    s.phase = 'wave';
    s.abilities.eclat.cooldown = s.abilities.eclat.maxCooldown;
    const hud = new Hud(handlers);
    document.body.append(hud.root);
    hud.update(s);
    s.abilities.eclat.cooldown -= 1e-4;
    expect(await mutations(hud.root, () => hud.update(s))).toBe(0);
    s.abilities.eclat.cooldown = s.abilities.eclat.maxCooldown / 2;
    expect(await mutations(hud.root, () => hud.update(s))).toBeGreaterThan(0);
    const rest = hud.root.querySelector('[data-testid="pouvoir-eclat"] .reste');
    expect(rest?.textContent).toBe(String(Math.ceil(s.abilities.eclat.maxCooldown / 2)));
    hud.root.remove();
  });

  it('compte à rebours entre deux vagues : seconde et bonus d’appel toujours justes', () => {
    const s = createGame(1, 1);
    const hud = new Hud(handlers);
    hud.update(s);
    expect(hud.root.querySelector('[data-testid="appel-vague"]')?.textContent).toContain('Lancer la vague');
    s.waveIndex = 1;
    s.countdown = 12.2;
    hud.update(s);
    const call = () => hud.root.querySelector('[data-testid="appel-vague"]')?.textContent ?? '';
    expect(call()).toContain('Vague dans 13 s');
    expect(call()).toContain('+24 or');
    // Même seconde affichée, bonus différent (2 or par seconde) : le bonus suit.
    s.countdown = 12.9;
    hud.update(s);
    expect(call()).toContain('+25 or');
    expect(hud.root.querySelector('[data-testid="vague"]')?.textContent).toBe('2/6');
    s.phase = 'wave';
    hud.update(s);
    expect((hud.root.querySelector('[data-testid="appel-vague"]') as HTMLElement).style.visibility).toBe('hidden');
  });

  it('Ascension infinie : la vague s’affiche sans total', () => {
    const s = createGame(1, 1);
    s.totalWaves = Infinity;
    s.waveIndex = 41;
    const hud = new Hud(handlers);
    hud.update(s);
    expect(hud.root.querySelector('[data-testid="vague"]')?.textContent).toBe('42');
  });
});

describe('fenêtres accessibles', () => {
  it('la pause est un dialogue nommé par son titre, focus sur « Continuer »', () => {
    const el = pauseModal(noop, noop, noop, noop);
    openDialog(document.body, el);
    expect(el.getAttribute('role')).toBe('dialog');
    expect(el.getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(el.getAttribute('aria-labelledby') ?? '');
    expect(title?.textContent).toBe('Pause');
    expect(document.activeElement?.getAttribute('data-testid')).toBe('continuer');
    el.remove();
  });

  it('Tab et Maj+Tab bouclent dans la fenêtre', () => {
    const el = pauseModal(noop, noop, noop, noop);
    openDialog(document.body, el);
    const list = focusables(el);
    expect(list.length).toBe(4);
    list[list.length - 1]!.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(list[0]);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(list[list.length - 1]);
    el.remove();
  });

  it('les titres des fenêtres ont des identifiants uniques', () => {
    const a = pauseModal(noop, noop, noop);
    const b = floorChoiceModal(['atelier', 'comptoir', 'sanctuaire'], noop);
    expect(a.getAttribute('aria-labelledby')).not.toBe(b.getAttribute('aria-labelledby'));
  });

  it('la bulle de Lumi se ferme avec Entrée ou Espace, et prend le focus', () => {
    const done = vi.fn();
    const el = lumiDialogue('Bonjour', done);
    openDialog(document.body, el);
    expect(document.activeElement).toBe(el);
    expect(el.getAttribute('role')).toBe('button');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(done).toHaveBeenCalledTimes(2);
    el.remove();
  });
});

describe('menu radial', () => {
  it('le bouton du dessus passe devant celui du dessous (prix lisibles)', () => {
    const s = createGame(1, 1);
    const menu = buildRadial(s, 0, 200, 400, () => true, { build: noop, upgrade: noop, sell: noop, preview: noop, close: noop }, 412);
    const buttons = Array.from(menu.querySelectorAll<HTMLElement>('.choix-tour'));
    expect(buttons).toHaveLength(5);
    for (const a of buttons) {
      for (const b of buttons) {
        const ya = parseFloat(a.style.top);
        const yb = parseFloat(b.style.top);
        if (ya < yb - 1) expect(Number(a.style.zIndex)).toBeGreaterThan(Number(b.style.zIndex));
      }
    }
    for (const b of buttons) expect(b.getAttribute('aria-label')).toBeTruthy();
  });
});
