import { describe, expect, it } from 'vitest';
import { ENDLESS_ID, LEVELS } from '../../src/data/levels';
import { homeAction } from '../../src/meta/home';
import { FAIL_TITLE, WIN_TITLES, endlessReward, failureReason, nextReward, performanceLine, verdict, victoryTitle } from '../../src/meta/praise';
import { defaultSave } from '../../src/save/save';
import { createGame } from '../../src/sim/create';
import type { GameState } from '../../src/sim/state';

function game(levelId: number, over: Partial<GameState> = {}, kills = 40): GameState {
  const s = createGame(levelId, 7);
  Object.assign(s, over);
  s.stats.kills = kills;
  return s;
}

describe('fin de partie : titres et performance (module pur)', () => {
  it('6 à 8 titres de victoire, tous différents', () => {
    expect(WIN_TITLES.length).toBeGreaterThanOrEqual(6);
    expect(WIN_TITLES.length).toBeLessThanOrEqual(8);
    expect(new Set(WIN_TITLES).size).toBe(WIN_TITLES.length);
  });

  it('le titre varie d’une partie à l’autre, sans hasard caché', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const s = game(1, { phase: 'won', seed });
      expect(victoryTitle(s)).toBe(victoryTitle(s));
      expect(WIN_TITLES).toContain(victoryTitle(s));
      seen.add(victoryTitle(s));
    }
    expect(seen.size).toBe(WIN_TITLES.length);
    // Même graine, autre score : le titre change aussi.
    expect(victoryTitle(game(1, { seed: 3 }, 40))).not.toBe(victoryTitle(game(1, { seed: 3 }, 41)));
  });

  it('la phrase nomme la performance, chiffres à l’appui', () => {
    expect(performanceLine(game(1, { lives: 20, maxLives: 20 }, 74), 3)).toBe('Sans faute : le Cœur garde ses 20 vies, 74 Brumâmes dissipées.');
    expect(performanceLine(game(1, { lives: 19, maxLives: 20 }, 73), 3)).toBe('Presque sans faute : 1 vie perdue sur 20, 73 Brumâmes dissipées.');
    expect(performanceLine(game(1, { lives: 12, maxLives: 20 }, 60), 2)).toBe('Défense solide : 60 Brumâmes dissipées, 12 vies sur 20 gardées au Cœur.');
    expect(performanceLine(game(1, { lives: 1, maxLives: 20 }), 1)).toBe('Victoire à l’arraché : il ne restait que 1 vie au Cœur.');
    expect(performanceLine(game(1, { lives: 20, maxLives: 20 }, 1), 3)).toContain('1 Brumâme dissipée.');
  });
});

describe('fin de partie : l’échec dit pourquoi', () => {
  it('nomme la vague, la Brumâme qui a le plus percé et la règle qu’elle impose', () => {
    const s = game(2, { phase: 'lost', lives: 0, waveIndex: 3 });
    const r = failureReason(s, { grignot: 4, papillombre: 16 });
    expect(r.why).toBe(`Le Cœur a perdu ses 20 vies à la vague 4 sur ${LEVELS[1]!.waves.length}.`);
    expect(r.rule).toContain('Brèche principale : Papillombre (16 vies prises).');
    expect(r.rule).toContain('vole droit vers le Cœur');
    expect(failureReason(s, { grignot: 9, papillombre: 2 }).rule).toContain('grimpe par les murs');
    expect(failureReason(s, { fouisseur: 1 }).rule).toContain('Fouisseur (1 vie prise). Cette Brumâme creuse');
  });

  it('sans relevé des brèches (partie reprise), donne un conseil général', () => {
    expect(failureReason(game(1, { phase: 'lost', lives: 0 }), {}).rule).toMatch(/^Pose plus de tourelles/);
  });

  it('le verdict d’une défaite est court : un titre, deux phrases, pas de récompense', () => {
    const v = verdict({ save: defaultSave(), state: game(1, { phase: 'lost', lives: 0 }), stars: 0, firstWin: true, newBest: false, leaks: { grignot: 20 } });
    expect(v).toMatchObject({ won: false, title: FAIL_TITLE, reward: null });
    expect(v.lines).toHaveLength(2);
    for (const l of v.lines) expect(l.length).toBeLessThanOrEqual(160);
  });
});

describe('fin de partie : ce qui attend le joueur', () => {
  it('première victoire : la tourelle du niveau suivant, puis l’Ascension après le niveau 3', () => {
    const save = defaultSave();
    expect(nextReward({ save, state: game(1, { phase: 'won' }), stars: 3, firstWin: true })).toBe('Nouvelle tourelle au niveau 2 : Mortier à braises.');
    expect(nextReward({ save, state: game(2, { phase: 'won' }), stars: 2, firstWin: true })).toBe('Nouvelle tourelle au niveau 3 : Phare.');
    expect(nextReward({ save, state: game(3, { phase: 'won' }), stars: 1, firstWin: true })).toMatch(/^Ascension infinie ouverte/);
  });

  it('niveau rejoué : une amélioration à portée d’éclats, sinon l’étoile qui manque, sinon le prochain défi', () => {
    const save = defaultSave();
    save.levels['1'] = { stars: 2, bestLives: 12 };
    expect(nextReward({ save, state: game(1, { phase: 'won', lives: 12 }), stars: 2, firstWin: false })).toBe('2 éclats en poche : « Bourse des brises » t’attend à l’Atelier.');
    const none = defaultSave();
    expect(nextReward({ save: none, state: game(1, { phase: 'won', lives: 12, maxLives: 20 }), stars: 2, firstWin: false })).toBe('Encore 6 vies à garder pour décrocher 3 étoiles.');
    expect(nextReward({ save: none, state: game(1, { phase: 'won', lives: 4, maxLives: 20 }), stars: 1, firstWin: false })).toBe('Encore 6 vies à garder pour décrocher 2 étoiles.');
    expect(nextReward({ save: none, state: game(1, { phase: 'won' }), stars: 3, firstWin: false })).toBe(`Prochain défi : niveau 2, ${LEVELS[1]!.name}.`);
    const last = LEVELS[LEVELS.length - 1]!.id;
    expect(nextReward({ save: none, state: game(last, { phase: 'won' }), stars: 3, firstWin: true })).toMatch(/^Campagne terminée/);
  });

  it('Ascension infinie : la vague atteinte, le record, et l’éclat suivant', () => {
    const save = defaultSave();
    save.bestEndlessWave = 12;
    const s = game(ENDLESS_ID, { phase: 'lost', waveIndex: 12 });
    const v = verdict({ save, state: s, stars: 0, firstWin: false, newBest: true, leaks: {} });
    expect(v).toMatchObject({ won: true, title: 'Vague 12', reward: 'Encore 3 vagues de record pour un éclat de plus.' });
    expect(v.lines[0]).toBe('Nouveau record d’ascension : 12 vagues tenues !');
    const again = verdict({ save, state: game(ENDLESS_ID, { phase: 'lost', waveIndex: 7 }), stars: 0, firstWin: false, newBest: false, leaks: {} });
    expect(again.lines[0]).toBe('La tour a tenu 7 vagues. Record à battre : vague 12.');
    expect(endlessReward(14)).toBe('Encore 1 vague de record pour un éclat de plus.');
  });

  it('une victoire de campagne réunit titre, performance et récompense', () => {
    const v = verdict({ save: defaultSave(), state: game(1, { phase: 'won' }), stars: 3, firstWin: true, newBest: true, leaks: {} });
    expect(v.won).toBe(true);
    expect(WIN_TITLES).toContain(v.title);
    expect(v.lines).toHaveLength(1);
    expect(v.reward).toContain('Mortier à braises');
  });
});

describe('accueil : un seul bouton d’action', () => {
  it('« Déplier » pour un nouveau joueur, puis « Déplier le niveau N », « Rouvrir », et l’Ascension en fin de campagne', () => {
    const save = defaultSave();
    expect(homeAction(save)).toEqual({ kind: 'niveau', levelId: 1, label: 'Déplier' });
    save.levels['1'] = { stars: 3, bestLives: 20 };
    expect(homeAction(save)).toEqual({ kind: 'niveau', levelId: 2, label: 'Déplier le niveau 2' });
    save.run = createGame(2, 1);
    expect(homeAction(save)).toEqual({ kind: 'reprendre', label: 'Rouvrir · Niveau 2' });
    save.run = createGame(ENDLESS_ID, 1);
    expect(homeAction(save).label).toBe('Rouvrir · Ascension');
    save.run = null;
    for (const l of LEVELS) save.levels[String(l.id)] = { stars: 1, bestLives: 1 };
    expect(homeAction(save)).toEqual({ kind: 'niveau', levelId: ENDLESS_ID, label: 'Déplier l’Ascension' });
  });
});
