import type { SaveData } from '../save/schema';
import { slotAvailable } from '../sim/commands';
import { SLOT_TOUCH_RADIUS } from './slots';
import type { GameState } from '../sim/state';
import { GuideOverlay } from '../ui/guideOverlay';
import type { GuideTarget } from '../ui/guideOverlay';
import { guideOver, guideStep, needsGuide, pickSlot } from './guide';
import type { GuideMenu, GuideStep, GuideView } from './guide';

/** Ce que le tutoriel lit dans la partie, à chaque image. */
export interface TutorialHost {
  readonly state: GameState;
  readonly blocked: boolean;
  readonly aiming: boolean;
  /** Menu ouvert sur un balcon (éventail de construction ou fiche), sinon null. */
  readonly focusScope: HTMLElement | null;
  readonly cam: { readonly scale: number };
  slotScreen(slot: number): { x: number; y: number };
}


/**
 * Tutoriel du niveau 1 : relie le guidage pur (guide.ts) à la main fantôme (guideOverlay.ts).
 * Dès la première tourelle posée, le drapeau `tutorialDone` est écrit dans la sauvegarde : la main
 * accompagne encore le lancement de la vague, puis ne revient plus jamais.
 */
export class Tutorial {
  private readonly overlay = new GuideOverlay();
  private readonly view: GuideView = { phase: 'prep', waveIndex: 0, towers: 0, blocked: false, aiming: false, menu: 'aucun', armed: false, slot: -1 };
  private readonly target: GuideTarget = { x: 0, y: 0, w: 0, h: 0, round: true, dx: 0, dy: 0 };
  private readonly free: number[] = [];

  /** Renvoie un tutoriel si ce joueur en a besoin sur cette partie, sinon null. */
  static start(parent: HTMLElement, save: SaveData, state: GameState, auto: boolean, onFirstGesture: () => void): Tutorial | null {
    const wanted = needsGuide({ tutorialDone: save.tutorialDone, levelId: state.levelId, endless: state.endless, auto, phase: state.phase, waveIndex: state.waveIndex });
    return wanted ? new Tutorial(parent, save, onFirstGesture) : null;
  }

  private constructor(parent: HTMLElement, private readonly save: SaveData, private readonly onFirstGesture: () => void) {
    parent.append(this.overlay.root);
  }

  /** À appeler à chaque image ; renvoie faux quand le guidage est terminé (il faut alors le détruire). */
  update(host: TutorialHost): boolean {
    const s = host.state;
    const v = this.view;
    v.phase = s.phase;
    v.waveIndex = s.waveIndex;
    v.blocked = host.blocked;
    v.aiming = host.aiming;
    v.towers = 0;
    this.free.length = 0;
    for (let slot = 0; slot < s.slots.length; slot++) {
      if (s.slots[slot]) v.towers++;
      else if (slotAvailable(s, slot)) this.free.push(slot);
    }
    v.slot = pickSlot(this.free);
    // Le menu ouvert n'appartient au balcon que hors fenêtre (focusScope renvoie la fenêtre sinon).
    const menu = host.blocked ? null : host.focusScope;
    v.menu = this.menuOf(menu);
    v.armed = v.menu === 'construction' && menu?.querySelector('.choix-tour.on') != null;
    if (!this.save.tutorialDone && (s.stats.towersBuilt > 0 || guideOver(v))) {
      this.save.tutorialDone = true;
      this.onFirstGesture();
    }
    if (guideOver(v)) return false;
    const step = guideStep(v);
    if (step && this.locate(step, host, menu)) this.overlay.show(this.target, step.text, step.id);
    else this.overlay.hide();
    return true;
  }

  destroy(): void {
    this.overlay.root.remove();
  }

  private menuOf(menu: HTMLElement | null): GuideMenu {
    if (!menu) return 'aucun';
    return menu.querySelector('[data-testid="menu-construction"]') ? 'construction' : 'fiche';
  }

  /** Place la cible de l'étape ; faux si elle n'est pas (encore) à l'écran. */
  private locate(step: GuideStep, host: TutorialHost, menu: HTMLElement | null): boolean {
    const t = this.target;
    if (step.id === 'balcon') {
      const p = host.slotScreen(step.slot);
      // Le cercle éclairé est exactement la zone qui répond au doigt (voir slotAt).
      const d = Math.round(2 * SLOT_TOUCH_RADIUS * host.cam.scale) - 6;
      t.x = p.x; t.y = p.y; t.w = d; t.h = d; t.round = true; t.dx = 0;
      // Le doigt descend vers le socle dessiné, un peu sous le centre de la zone.
      t.dy = Math.round(14 * host.cam.scale);
      return true;
    }
    const el = step.id === 'vague'
      ? document.querySelector<HTMLElement>('[data-testid="appel-vague"]')
      : menu?.querySelector<HTMLElement>(step.id === 'construire' ? '.choix-tour.on' : '[data-testid="construire-baliste"]');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0) return false;
    t.round = step.id !== 'vague';
    const pad = t.round ? 14 : 12;
    t.x = r.left + r.width / 2; t.y = r.top + r.height / 2; t.w = r.width + pad; t.h = r.height + pad;
    // Bouton rond de l'éventail : le doigt se pose sur son bord, sans cacher le prix écrit dessous.
    t.dx = t.round ? r.width * 0.4 : 0;
    t.dy = t.round ? r.height * 0.14 : 0;
    return true;
  }
}
