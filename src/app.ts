import { AudioEngine } from './audio/audio';
import { ENDLESS_ID, LEVELS } from './data/levels';
import { handleKey } from './game/keys';
import { handlePad } from './game/pad';
import type { PadHost } from './game/pad';
import { GameSession } from './game/session';
import { firstPad, PadReader } from './input/gamepad';
import type { PadAction } from './input/gamepad';
import { actionRetour } from './native/retour';
import { recordResult } from './meta/progression';
import { modifiersFrom } from './meta/upgrades';
import { Assets } from './render/assets';
import { Renderer } from './render/renderer';
import { loadSave, memoryStore, writeSave } from './save/save';
import type { KeyValueStore } from './save/save';
import type { SaveData } from './save/schema';
import { createGame } from './sim/create';
import { playReplayStart } from './sim/replay';
import type { GameState } from './sim/state';
import type { AppApi, ScreenId } from './ui/api';
import { playbackEndModal } from './ui/dialogs';
import { resultModal } from './ui/result';
import { verdict } from './meta/praise';
import { encodeReplay, replayFileName } from './save/replayFile';
import type { Replay } from './sim/replay';
import { h } from './ui/dom';
import { openDialog } from './ui/focus';
import { renderAtelier, renderBestiaire, renderLevels, renderSettings, renderTitle } from './ui/screens';

export interface LaunchOptions {
  bot: boolean;
  speed: number;
  level: number | null;
  seed: number | null;
}

export function readLaunchOptions(search: string): LaunchOptions {
  const p = new URLSearchParams(search);
  const num = (k: string) => (p.has(k) ? Number(p.get(k)) : null);
  return { bot: p.get('bot') === '1', speed: Math.min(16, Math.max(1, num('speed') ?? 1)), level: num('level'), seed: num('seed') };
}

function browserStore(): KeyValueStore {
  try {
    const k = '__kevspire_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return memoryStore();
  }
}

/** Application : écrans de menu, partie en cours, sauvegarde, qualité graphique. */
export class App implements AppApi {
  readonly audio = new AudioEngine();
  readonly save: SaveData;
  readonly saveSource: string;
  private store = browserStore();
  private assets = new Assets();
  private renderer: Renderer;
  private session: GameSession | null = null;
  private last = 0;
  private slowFrames = 0;
  private dprCap = 2;
  private running = false;
  private rafId = 0;
  /** Écran affiché (« jeu » pendant une partie) : lu par le bouton retour d'Android. */
  screen: ScreenId | 'jeu' = 'title';
  /** Images dessinées depuis le lancement (sert aux tests : rien ne tourne onglet caché). */
  frames = 0;
  /** Manette : lue à chaque image seulement après qu'une manette s'est annoncée. */
  private padOn = false;
  private readonly pad = new PadReader();
  private readonly padActions: PadAction[] = [];
  private readonly padHost: PadHost;

  constructor(private canvas: HTMLCanvasElement, private ui: HTMLElement, private launch: LaunchOptions) {
    const loaded = loadSave(this.store);
    this.save = loaded.data;
    this.saveSource = loaded.source;
    this.renderer = new Renderer(canvas, this.assets);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.sleep(document.hidden));
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    this.padHost = this.makePadHost();
    window.addEventListener('gamepadconnected', () => { this.padOn = true; });
    // L'anneau de focus suit la manette ; le doigt ou la souris le font disparaître.
    window.addEventListener('pointerdown', () => document.documentElement.classList.remove('manette'), { passive: true });
  }

  async start(): Promise<void> {
    const bar = h('i', { style: 'width:0%' });
    this.ui.replaceChildren(h('div', { class: 'chargement' }, h('div', { style: 'text-align:center' },
      h('div', { style: 'font-family:var(--titre);font-weight:900;font-size:40px;color:var(--or)' }, 'Kevspire'),
      h('div', { class: 'barre' }, bar))));
    await Promise.all([
      this.assets.load((d, t) => { bar.style.width = `${(d / t) * 100}%`; }),
      document.fonts?.ready.catch(() => undefined),
    ]);
    this.applySettings();
    this.resize();
    (window as unknown as { __kevspire?: unknown }).__kevspire = { app: this, session: null };
    this.startLoop();
    if (this.launch.level !== null) this.startLevel(this.launch.level);
    else this.go('title');
  }

  // ------------------------------------------------------------------ API des écrans

  go(screen: ScreenId): void {
    this.endSession();
    this.screen = screen;
    this.canvas.style.visibility = 'hidden';
    this.audio.setTheme('menu');
    const map = { title: renderTitle, levels: renderLevels, atelier: renderAtelier, bestiaire: renderBestiaire, settings: renderSettings };
    map[screen](this.ui, this);
  }

  startLevel(id: number): void {
    const seed = this.launch.seed ?? Math.floor(Math.random() * 1e9);
    this.beginSession(createGame(id, seed, modifiersFrom(this.save.upgrades)), true);
  }

  resumeRun(): void {
    if (this.save.run) this.beginSession(this.save.run, false);
  }

  persist(): void {
    writeSave(this.store, this.save);
  }

  applySettings(): void {
    const s = this.save.settings;
    this.audio.setVolumes(s.sfx, s.music);
    this.dprCap = s.quality === 'haute' ? 3 : s.quality === 'eco' ? 1 : 2;
    this.renderer.fx.density = s.quality === 'eco' ? 0.45 : 1;
    this.renderer.particles.budget = s.quality === 'eco' ? 350 : 900;
    this.resize();
  }

  /**
   * Application cachée (onglet, ou appli Android passée derrière : la WebView ne prévient pas
   * toujours la page) : pause, son coupé, boucle arrêtée ; tout reprend au retour.
   */
  sleep(hidden: boolean): void {
    if (hidden) {
      this.session?.autoPause();
      this.audio.suspend();
      this.stopLoop();
    } else {
      this.audio.resume();
      this.startLoop();
    }
  }

  /** Bouton retour d'Android (voir src/native/retour.ts). */
  get backState(): { ecran: string; partieFinie: boolean } {
    return { ecran: this.screen, partieFinie: this.session?.isOver ?? false };
  }

  back(a: 'echap' | 'sortie' | 'titre' | 'rien'): void {
    if (a === 'echap') this.session?.escape();
    else if (a === 'sortie') this.go(this.session?.watching ? 'settings' : 'levels');
    else if (a === 'titre') this.go('title');
  }

  // ------------------------------------------------------------------ partie

  /** Revoir une partie enregistrée (fichier de rejeu) : la progression n'est jamais modifiée. */
  watchReplay(replay: Replay): void {
    this.beginSession(playReplayStart(replay), false, replay);
  }

  /** Propose le rejeu au téléchargement (fichier JSON à joindre à un signalement de bug). */
  downloadReplay(replay: Replay): void {
    const blob = new Blob([encodeReplay(replay, __APP_VERSION__)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: replayFileName(replay) });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private beginSession(state: GameState, fresh: boolean, playback?: Replay): void {
    this.endSession();
    this.screen = 'jeu';
    this.canvas.style.visibility = 'visible';
    if (playback) {
      this.session = new GameSession(state, this.renderer, this.canvas, this.ui, this.save, this.audio, {
        finished: (s) => setTimeout(() => {
          if (this.session?.state === s) openDialog(this.ui, playbackEndModal(s, () => this.watchReplay(playback), () => this.go('settings')));
        }, 600),
        quit: () => this.go('settings'),
        restart: () => this.watchReplay(playback),
        checkpoint: () => undefined,
        tutorialDone: () => undefined,
        exportReplay: () => this.downloadReplay(playback),
      }, { bot: false, speed: this.launch.speed, showIntro: false, playback });
      (window as unknown as { __kevspire?: unknown }).__kevspire = { app: this, session: this.session };
      return;
    }
    this.session = new GameSession(state, this.renderer, this.canvas, this.ui, this.save, this.audio, {
      exportReplay: (r) => this.downloadReplay(r),
      finished: (s) => this.onFinished(s),
      quit: (s) => {
        this.save.run = s.phase === 'won' || s.phase === 'lost' ? null : this.save.run;
        this.persist();
        this.go('levels');
      },
      restart: (id) => {
        // Corrigé : « Recommencer » abandonne la partie. Sans cet effacement, quitter avant la
        // première vague de la nouvelle partie laissait « Reprendre » rouvrir l'ancienne.
        this.save.run = null;
        this.persist();
        this.startLevel(id);
      },
      checkpoint: (s) => {
        this.save.run = JSON.parse(JSON.stringify({ ...s, events: [] })) as GameState;
        this.persist();
      },
      tutorialDone: () => this.persist(),
    }, { bot: this.launch.bot, speed: this.launch.speed, showIntro: fresh });
    (window as unknown as { __kevspire?: unknown }).__kevspire = { app: this, session: this.session };
  }

  private endSession(): void {
    this.session?.destroy();
    this.session = null;
  }

  private onFinished(state: GameState): void {
    const firstWin = (this.save.levels[String(state.levelId)]?.stars ?? 0) === 0;
    const outcome = recordResult(this.save, state);
    this.persist();
    const levelIndex = LEVELS.findIndex((l) => l.id === state.levelId);
    const next = LEVELS[levelIndex + 1];
    const won = state.phase === 'won';
    const v = verdict({ save: this.save, state, stars: outcome.stars, firstWin, newBest: outcome.newBest, leaks: this.session?.leaks ?? {} });
    const modal = resultModal(state, { stars: outcome.stars, eclats: outcome.eclatsGained, endless: state.levelId === ENDLESS_ID, hasNext: !!next }, v, {
      next: () => next && this.startLevel(next.id),
      retry: () => this.startLevel(state.levelId),
      menu: () => this.go('levels'),
      exportReplay: () => { if (this.session) this.downloadReplay(this.session.replay); },
    });
    setTimeout(() => {
      if (this.session?.state === state) {
        openDialog(this.ui, modal);
        if (won) this.audio.play('star');
      }
    }, 900);
  }

  // ------------------------------------------------------------------ rendu

  private resize(): void {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    this.renderer.resize(w, hgt, Math.min(window.devicePixelRatio || 1, this.dprCap));
  }

  /** Boucle d'affichage : arrêtée onglet caché (batterie), reprise sans saut de temps. */
  private startLoop(): void {
    if (this.running || document.hidden) return;
    this.running = true;
    this.last = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** Fonction liée une fois pour toutes : aucune fermeture allouée par image. */
  private readonly tick = (t: number): void => {
    if (!this.running) return;
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 1 / 60;
    this.last = t;
    this.frames++;
    if (this.padOn) this.readPad(t / 1000);
    if (this.session) {
      this.session.frame(dt);
      this.adaptQuality(dt);
    }
    this.rafId = requestAnimationFrame(this.tick);
  };

  private readPad(now: number): void {
    const actions = this.pad.read(firstPad(navigator), now, this.padActions);
    for (let i = 0; i < actions.length; i++) {
      document.documentElement.classList.add('manette');
      this.audio.unlock();
      handlePad(actions[i]!, this.padHost);
    }
  }

  private makePadHost(): PadHost {
    const session = () => this.session;
    const dialog = () => this.ui.querySelector<HTMLElement>('[role="dialog"]');
    return {
      get inGame() { return session() !== null; },
      get aiming() { return session()?.aiming ?? false; },
      get paused() { return session()?.paused ?? false; },
      focusScope: () => (this.session ? this.session.focusScope ?? dialog() : dialog() ?? this.ui),
      key: (a) => { if (this.session) handleKey(a, this.session); },
      back: () => {
        const a = actionRetour(this.backState);
        if (a !== 'quitter') this.back(a);
      },
      openPause: () => this.session?.openPause(),
    };
  }

  /** Qualité « auto » : si le téléphone peine, on baisse la résolution et les particules. */
  private adaptQuality(dt: number): void {
    if (this.save.settings.quality !== 'auto') return;
    this.slowFrames = dt > 1 / 40 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 90 && this.dprCap > 1) {
      this.dprCap = Math.max(1, this.dprCap - 0.5);
      this.renderer.fx.density = Math.max(0.4, this.renderer.fx.density - 0.25);
      this.slowFrames = 0;
      this.resize();
    }
  }
}
