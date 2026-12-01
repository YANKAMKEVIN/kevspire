import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Deficiency, type Rgb, contrast, deltaE, hex, simulate } from '../support/vision';

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const css = read('ui/styles.css');
const token = (name: string): Rgb => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`jeton introuvable : ${name}`);
  return hex(m[1]!);
};
/** Fond des panneaux : --verre (78 % d'opacité) posé sur le pire des cas, un décor blanc. */
const verreSurBlanc: Rgb = [20, 24, 52].map((v) => Math.round(v * 0.78 + 255 * 0.22)) as Rgb;
const DEFICIENCES: Deficiency[] = ['protanopie', 'deutéranopie', 'tritanopie'];

describe('palette : lisibilité', () => {
  it('les textes clairs tiennent 4,5:1 sur la nuit, la prune et les panneaux en verre (même sur un décor blanc)', () => {
    for (const bg of [token('nuit'), token('nuit-2'), token('prune'), verreSurBlanc]) {
      for (const fg of ['creme', 'or', 'cyan'] as const) expect(contrast(token(fg), bg), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const fg of ['corail', 'magenta'] as const) {
      expect(contrast(token(fg), token('nuit')), `${fg} sur nuit`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(fg), token('nuit-2')), `${fg} sur nuit-2`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('le texte brun des boutons d’action et de la consigne tient 4,5:1 (brun sur or ou sur crème, jamais noir sur blanc)', () => {
    for (const bg of ['or', 'creme', 'eclat'] as const) expect(contrast(token('brun'), token(bg)), `brun sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(css).not.toMatch(/--creme:\s*#fff(fff)?\b/i);
    expect(css).not.toMatch(/--brun:\s*#000(000)?\b/i);
  });

  it('une seule couleur d’action : plus aucun bouton corail, et pas de texte blanc sur fond saturé', () => {
    const sources = ['ui/styles.css', 'ui/hud.css', 'ui/guide.css', 'ui/hud.ts', 'ui/screens.ts', 'ui/dialogs.ts', 'ui/result.ts'].map(read).join('\n');
    expect(sources).not.toMatch(/\.btn\.corail|btn corail/);
    // Le corail reste un signal (« il manque de l'or », rejeu divergent), jamais un bouton.
    expect(css).toMatch(/--corail:\s*#ff7a59/);
  });
});

describe('palette : daltonisme', () => {
  it('deux couleurs qui portent une règle restent distinctes dans chaque simulation (ΔE ≥ 10)', () => {
    const pairs = [
      ['or', 'corail'], // prix payable / trop cher, rejeu fidèle / divergent
      ['creme', 'corail'], // prix normal / trop cher
      ['or', 'cyan'], // étoile, éclat / rang acquis, étiquette « sensible » / « résiste »
      ['eclat', 'rafale'], // les deux pouvoirs
      ['magenta', 'cyan'], // alerte du Cœur / vague
    ] as const;
    for (const d of DEFICIENCES) {
      for (const [a, b] of pairs) expect(deltaE(simulate(token(a), d), simulate(token(b), d)), `${a} / ${b} en ${d}`).toBeGreaterThanOrEqual(10);
    }
  });

  it('aucune information n’est portée par la couleur seule : un symbole ou un texte l’accompagne', () => {
    // Niveau ou tourelle verrouillés : un cadenas. Tourelle trop chère : « Il manque N or ».
    expect(read('ui/screens.ts')).toContain("icon('lock')");
    const menu = read('ui/buildMenu.ts');
    expect(menu).toContain("icon('lock')");
    expect(menu).toContain('Il manque ');
    // Pouvoirs : deux pictogrammes différents, en plus des deux couleurs.
    expect(read('ui/hud.ts')).toContain("kind === 'eclat' ? 'burst' : 'wind'");
    // Étoiles gagnées : annoncées en toutes lettres ; résistances du bestiaire : écrites.
    expect(read('ui/result.ts')).toContain('sur 3');
    expect(read('ui/screens.ts')).toContain("'Sensible' : 'Résiste'");
    // Rejeu vérifié : le verdict est écrit (fidèle, divergent, refusé), la couleur ne fait que le souligner.
    expect(read('ui/replayPanel.ts')).toMatch(/fid[èe]le/i);
  });
});
