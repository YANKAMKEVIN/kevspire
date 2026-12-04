import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Deficiency, type Rgb, contrast, deltaE, hex, simulate } from '../support/vision';

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const jetons = read('ui/identite/jetons.css');
const token = (name: string): Rgb => {
  const m = jetons.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`jeton introuvable : ${name}`);
  return hex(m[1]!);
};
const DEFICIENCES: Deficiency[] = ['protanopie', 'deutéranopie', 'tritanopie'];

describe('palette du livre pop-up : les quatre couleurs de la planche', () => {
  it('violet, orange, vert anis et papier crème sont les jetons de base', () => {
    expect(jetons).toMatch(/--violet:\s*#6b3fa0;/i);
    expect(jetons).toMatch(/--orange:\s*#f58a2a;/i);
    expect(jetons).toMatch(/--anis:\s*#b9e34b;/i);
    expect(jetons).toMatch(/--papier:\s*#fff4dc;/i);
  });
});

describe('palette : lisibilité', () => {
  it('l’encre tient 4,5:1 sur tous les papiers (crème, plis, violet pâle) et sur les aplats orange et anis', () => {
    for (const bg of ['papier', 'papier-2', 'papier-3', 'papier-violet', 'orange', 'anis'] as const) {
      expect(contrast(token('encre'), token(bg)), `encre sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('le papier crème et l’anis tiennent 4,5:1 sur les pages violettes, l’encre et l’alerte', () => {
    for (const bg of ['violet', 'violet-page', 'violet-nuit', 'encre'] as const) {
      for (const fg of ['papier', 'anis'] as const) expect(contrast(token(fg), token(bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(token('papier'), token('alerte')), 'papier sur alerte').toBeGreaterThanOrEqual(4.5);
  });

  it('les nuances de texte posées sur le papier (violet, anis foncé, alerte) tiennent 4,5:1', () => {
    for (const fg of ['violet', 'anis-fonce', 'alerte'] as const) {
      for (const bg of ['papier', 'papier-2'] as const) expect(contrast(token(fg), token(bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('une seule couleur d’action : l’orange des languettes ; l’alerte reste un signal, jamais un bouton', () => {
    const papier = read('ui/identite/papier.css');
    // La languette de base est orange, en aplat : aucun dégradé, aucune autre couleur de bouton.
    expect(papier).toMatch(/\.btn \{[^}]*background: var\(--orange\);/);
    const sources = ['ui/identite/papier.css', 'ui/identite/livre.css', 'ui/styles.css', 'ui/hud.css', 'ui/fenetres.css', 'ui/guide.css', 'ui/hud.ts', 'ui/screens.ts', 'ui/dialogs.ts', 'ui/result.ts'].map(read).join('\n');
    expect(sources).not.toMatch(/\.btn[^{]*\{[^}]*background:[^;]*var\(--alerte\)/);
    expect(sources).not.toMatch(/\.btn\.(corail|alerte)|btn (corail|alerte)/);
    expect(token('eclat')).toEqual(token('orange'));
  });
});

describe('palette : daltonisme', () => {
  it('deux couleurs qui portent une règle restent distinctes dans chaque simulation (ΔE ≥ 10)', () => {
    const pairs = [
      ['violet', 'alerte'], // consigne « touche encore » / « il manque de l'or », rejeu fidèle / divergent
      ['encre', 'alerte'], // prix payable / trop cher (étiquette du menu radial)
      ['eclat', 'rafale'], // les deux pouvoirs
      ['orange', 'anis'], // étiquette « sensible » / « résiste », marque-page d'un niveau / de l'Ascension
      ['orange', 'papier-3'], // étoile gagnée / étoile vide
      ['violet', 'papier'], // rang acquis / case vide, choix retenu / non retenu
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
