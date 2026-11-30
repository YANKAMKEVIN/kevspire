/**
 * Manette (disposition standard du navigateur) : lecture des boutons et du stick gauche,
 * transformée en appuis (front montant), avec répétition quand une direction reste tenue.
 * Logique pure, testée sans navigateur ; aucune allocation par lecture (tableau de sortie réutilisé).
 */
export type PadAction =
  | 'haut' | 'bas' | 'gauche' | 'droite'
  | 'a' | 'b' | 'x' | 'y'
  | 'lb' | 'rb' | 'lt' | 'rt'
  | 'start';

/** Ce qu'on lit d'une manette (sous-ensemble de l'API Gamepad, facile à simuler). */
export interface PadLike {
  readonly buttons: ArrayLike<{ readonly pressed: boolean; readonly value?: number }>;
  readonly axes: ArrayLike<number>;
}

/** Actions dans l'ordre des tableaux internes ; les 4 directions en premier (seules répétées). */
const ACTIONS: readonly PadAction[] = ['haut', 'bas', 'gauche', 'droite', 'a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'start'];
/** Bouton de la disposition standard pour chaque action (même ordre que ACTIONS). */
const BUTTON: readonly number[] = [12, 13, 14, 15, 0, 1, 2, 3, 4, 5, 6, 7, 9];
const DIRECTIONS = 4;
const STICK = 0.5;
/** Répétition d'une direction tenue : premier délai, puis cadence (secondes). */
export const REPEAT_DELAY = 0.4;
export const REPEAT_EVERY = 0.15;

function down(pad: PadLike, i: number): boolean {
  const b = pad.buttons[BUTTON[i]!];
  const stick = i === 0 ? (pad.axes[1] ?? 0) < -STICK
    : i === 1 ? (pad.axes[1] ?? 0) > STICK
      : i === 2 ? (pad.axes[0] ?? 0) < -STICK
        : i === 3 ? (pad.axes[0] ?? 0) > STICK
          : false;
  return stick || (b !== undefined && (b.pressed || (b.value ?? 0) > STICK));
}

export class PadReader {
  private held = new Uint8Array(ACTIONS.length);
  private nextRepeat = new Float64Array(DIRECTIONS);

  /**
   * Remplit `out` avec les appuis de cette lecture (`now` en secondes). Sans manette, tout est relâché.
   * Un bouton tenu n'agit qu'une fois (pas de clic automatique) ; seules les directions se répètent.
   */
  read(pad: PadLike | null, now: number, out: PadAction[]): PadAction[] {
    out.length = 0;
    for (let i = 0; i < ACTIONS.length; i++) {
      const on = pad !== null && down(pad, i);
      if (!on) {
        this.held[i] = 0;
        continue;
      }
      if (this.held[i] === 0) {
        this.held[i] = 1;
        out.push(ACTIONS[i]!);
        if (i < DIRECTIONS) this.nextRepeat[i] = now + REPEAT_DELAY;
      } else if (i < DIRECTIONS && now >= this.nextRepeat[i]!) {
        out.push(ACTIONS[i]!);
        this.nextRepeat[i] = now + REPEAT_EVERY;
      }
    }
    return out;
  }
}

/** Première manette branchée, ou null (navigateur sans API Gamepad, ou aucune manette). */
export function firstPad(nav: Pick<Navigator, 'getGamepads'> | undefined): PadLike | null {
  const list = nav?.getGamepads?.();
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p && p.connected !== false) return p;
  }
  return null;
}
