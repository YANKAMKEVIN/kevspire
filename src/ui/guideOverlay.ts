import { h, setText } from './dom';

/** Zone désignée à l'écran (pixels CSS) : centre, taille, forme ronde ou en pastille. */
export interface GuideTarget {
  x: number;
  y: number;
  w: number;
  h: number;
  round: boolean;
  /** Où se pose le bout du doigt, par rapport au centre (pour ne pas cacher un prix, un libellé). */
  dx: number;
  dy: number;
}

const HAND = '<svg viewBox="0 0 64 72" aria-hidden="true" focusable="false"><path d="M20 3c3.3 0 6 2.7 6 6v19l3.2.5c1-1.6 2.9-2.5 4.8-2.2 1.9.3 3.4 1.6 4 3.3 1.1-1.1 2.7-1.6 4.3-1.3 1.9.4 3.4 1.8 3.9 3.6 3.1.3 5.8 2.9 5.8 6.300V50c0 10-7 18-17 18h-6c-6 0-10.5-3-13.5-8L6.8 46.500c-1.5-2.7-.6-6.1 2-7.7 1.9-1.1 4.2-.9 5.9.3L14 9c0-3.3 2.7-6 6-6z"/></svg>';
/** Pointe de l'index dans le dessin de la main (pixels CSS, main de 48 × 54). */
const TIP_X = 15;
export const HAND_H = 54;

/**
 * Main fantôme du premier geste : la cible est éclairée, le reste assombri, une courte consigne
 * l'accompagne. Rien ici ne reçoit le doigt (pointer-events: none) : on touche « à travers ».
 * Le DOM n'est réécrit que si la cible bouge.
 */
export class GuideOverlay {
  readonly root: HTMLElement;
  private readonly spot: HTMLElement;
  private readonly hand: HTMLElement;
  private readonly label: HTMLElement;
  private key = '';

  constructor() {
    this.spot = h('div', { class: 'tuto-cible' });
    this.hand = h('div', { class: 'tuto-main', 'data-testid': 'main-guide', html: HAND });
    this.label = h('div', { class: 'tuto-texte', 'data-testid': 'consigne-guide', role: 'status', 'aria-live': 'polite' });
    this.root = h('div', { class: 'tuto', 'data-testid': 'guide', style: 'position:absolute;inset:0;pointer-events:none;display:none' },
      this.spot, this.hand, this.label);
  }

  show(t: GuideTarget, text: string, step: string): void {
    const x = Math.round(t.x);
    const y = Math.round(t.y);
    const w = Math.round(t.w);
    const hgt = Math.round(t.h);
    const key = `${step}|${x}|${y}|${w}|${hgt}|${window.innerHeight}`;
    if (key === this.key) return;
    this.key = key;
    this.root.style.display = 'block';
    this.root.dataset.etape = step;
    const s = this.spot.style;
    s.left = `${x - w / 2}px`;
    s.top = `${y - hgt / 2}px`;
    s.width = `${w}px`;
    s.height = `${hgt}px`;
    s.borderRadius = t.round ? '50%' : '20px';
    // Cible en bas de l'écran : la main se retourne et la désigne par le dessus.
    const flip = y + t.dy + HAND_H + 6 > window.innerHeight;
    const tipX = x + Math.round(t.dx);
    const tipY = flip ? y - hgt / 2 + 16 : y + Math.round(t.dy);
    this.hand.style.left = `${tipX - TIP_X}px`;
    this.hand.style.top = `${flip ? tipY - HAND_H : tipY}px`;
    this.hand.dataset.sens = flip ? 'bas' : 'haut';
    // La consigne se place au-dessus de la cible (ou de la main retournée), sinon sous la main.
    const top = flip ? tipY - HAND_H - 10 : y - hgt / 2 - 16;
    const above = top > 110;
    const half = 118;
    const lx = Math.min(Math.max(x, half + 8), Math.max(half + 8, window.innerWidth - half - 8));
    this.label.style.left = `${lx}px`;
    this.label.style.top = `${above ? top : tipY + HAND_H + 12}px`;
    this.label.dataset.pos = above ? 'haut' : 'bas';
    setText(this.label, text);
  }

  hide(): void {
    if (this.key === '') return;
    this.key = '';
    this.root.style.display = 'none';
  }
}
