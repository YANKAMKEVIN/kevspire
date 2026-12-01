import type { AudioEngine } from '../audio/audio';
import { botTick } from '../bot/bot';
import type { BiomeId, EnemyKind } from '../core/types';
import { getLevel } from '../data/levels';
import { attachGestures } from '../input/gestures';
import { attachKeyboard } from '../input/keyboard';
import type { Camera } from '../render/camera';
import type { Overlay, Renderer } from '../render/renderer';
import type { SaveData } from '../save/schema';
import { executeRecorded, finishRecording, startRecording, tickOf, type Command, type Replay } from '../sim/replay';
import type { GameEvent, GameState } from '../sim/state';
import { FIXED_DT, step } from '../sim/step';
import { banner, floorChoiceModal, lumiDialogue, newEnemyModal, pauseModal } from '../ui/dialogs';
import { h } from '../ui/dom';
import { openDialog } from '../ui/focus';
import { handleKey, type KeyHost } from './keys';
import { focusSlotMenu, slotAt, slotMenu, slotScreen } from './slots';
import { Tutorial } from './tutorial';
import { Hud } from '../ui/hud';
import { recycleEvents } from '../sim/events';
import { snapshotReplay } from '../save/replayFile';

export interface SessionHooks {
  /** Partie terminée (victoire ou défaite). */
  finished(state: GameState): void;
  /** Le joueur quitte vers le menu (la partie reste sauvegardée). */
  quit(state: GameState): void;
  restart(levelId: number): void;
  /** Point de sauvegarde (début de vague, choix d'étage). */
  checkpoint(state: GameState): void;
  /** Le joueur exporte le rejeu de la partie (arrêté sur l'état actuel). */
  exportReplay(replay: Replay): void;
  /** Premier geste du tutoriel accompli : le drapeau de la sauvegarde est à écrire. */
  tutorialDone(): void;
}

export interface SessionOptions {
  bot: boolean;
  speed: number;
  showIntro: boolean;
  /** Revoir une partie enregistrée : les commandes du rejeu sont rejouées, le joueur regarde. */
  playback?: Replay;
}

const MAX_STEPS_PER_FRAME = 24;

/** Une partie en cours : boucle de simulation, entrées tactiles, HUD et fenêtres. */
export class GameSession implements KeyHost {
  readonly biome: BiomeId;
  speed = 1;
  paused = false;
  private acc = 0;
  private botTimer = 0;
  private hud: Hud;
  private layer: HTMLElement;
  private popup: HTMLElement | null = null;
  private modal: HTMLElement | null = null;
  selected = -1;
  private preview = 0;
  private targeting = false;
  /** Visée lancée au clavier : Entrée frappe au centre de l'écran (réticule affiché). */
  private keyTargeting = false;
  /** Calque d'aide au dessin, réutilisé à chaque image (aucune allocation). */
  private readonly overlay: Overlay = { selectedSlot: -1, previewRange: 0, targeting: false, reticle: false };
  private detach: () => void;
  private detachKeys: () => void;
  private ended = false;
  /** Événements en cours de traitement (double tampon : aucune allocation par image). */
  private spareEvents: GameEvent[] = [];
  private consuming = false;
  /** Prochaine commande à rejouer (mode « revoir »). */
  private cursor = 0;
  /** Enregistrement de la partie depuis son ouverture (rejouable avec playReplay, utile pour reproduire un bug). */
  readonly replay: Replay;
  /** Main fantôme du niveau 1 (nouveau joueur seulement), null une fois le guidage terminé. */
  private tutorial: Tutorial | null;
  /** Vies prises par chaque sorte de Brumâme depuis l'ouverture (pour expliquer une défaite). */
  readonly leaks: Partial<Record<EnemyKind, number>> = {};

  constructor(
    readonly state: GameState,
    private renderer: Renderer,
    private canvas: HTMLCanvasElement,
    private uiRoot: HTMLElement,
    private save: SaveData,
    private audio: AudioEngine,
    private hooks: SessionHooks,
    private opts: SessionOptions,
  ) {
    this.biome = state.endless ? 'orage' : getLevel(state.levelId).biome;
    this.replay = startRecording(state);
    this.speed = opts.speed;
    this.hud = new Hud({
      pause: () => this.openPause(),
      callWave: () => this.cmd({ c: 'callWave' }),
      toggleSpeed: () => this.toggleSpeed(),
      ability: (kind) => this.onAbility(kind),
    });
    this.hud.setSpeed(this.speed);
    // Corrigé : ce rappel n'apparaissait qu'en changeant de vitesse pendant le rejeu.
    if (opts.playback) this.hud.setHint('Rejeu : tu regardes une partie enregistrée');
    this.layer = h('div', { class: 'couche-jeu', style: 'position:absolute;inset:0;pointer-events:none' });
    this.uiRoot.replaceChildren(this.hud.root, this.layer);
    this.tutorial = Tutorial.start(this.uiRoot, save, state, this.auto, () => hooks.tutorialDone());
    this.detach = attachGestures(canvas, {
      begin: () => { this.renderer.cam.dragging = true; this.renderer.cam.velocity = 0; },
      drag: (dy) => this.renderer.cam.dragBy(dy, this.state.floors.length),
      release: (v) => { this.renderer.cam.dragging = false; this.renderer.cam.velocity = v / this.renderer.cam.scale; },
      tap: (x, y) => this.onTap(x, y),
      wheel: (dy) => { this.renderer.cam.targetY -= dy / this.renderer.cam.scale; },
    });
    this.detachKeys = attachKeyboard(window, () => this.targeting, (a) => { this.audio.unlock(); handleKey(a, this); });
    this.renderer.particles.clear();
    this.renderer.cam.y = -230;
    this.renderer.cam.focusTop(state.floors.length);
    this.audio.setTheme(this.biome);
    if (opts.showIntro && !this.auto && !state.endless && state.waveIndex === 0) {
      this.showModal(lumiDialogue(getLevel(state.levelId).intro, () => this.closeModal()));
    }
  }

  destroy(): void {
    this.detach();
    this.detachKeys();
    this.uiRoot.replaceChildren();
  }

  /** Partie jouée sans le joueur (bot ou rejeu) : ni présentation ni fenêtre de choix. */
  private get auto(): boolean {
    return this.opts.bot || this.opts.playback !== undefined;
  }

  get blocked(): boolean { return this.paused || this.modal !== null; }

  // ------------------------------------------------------------------ boucle

  frame(dt: number): void {
    const s = this.state;
    if (!this.blocked && !this.ended) {
      this.acc += Math.min(dt, 0.1) * this.speed;
      let n = 0;
      while (this.acc >= FIXED_DT && n < MAX_STEPS_PER_FRAME) {
        if (this.opts.bot) this.runBot();
        else if (this.opts.playback && this.runPlayback(this.opts.playback)) break;
        step(s);
        this.acc -= FIXED_DT;
        n++;
        this.consumeEvents();
        if (this.modal || this.ended) break;
      }
      if (n >= MAX_STEPS_PER_FRAME) this.acc = 0;
    }
    this.renderer.update(this.blocked ? dt * 0.3 : dt, s, this.biome);
    const o = this.overlay;
    o.selectedSlot = this.selected; o.previewRange = this.preview; o.targeting = this.targeting; o.reticle = this.keyTargeting;
    this.renderer.draw(s, this.biome, o);
    this.hud.update(s);
    this.audio.setIntensity(s.phase === 'wave' ? Math.min(1, 0.4 + s.enemies.length / 40) : 0.1);
    if (this.popup && this.selected >= 0) this.positionPopup();
    if (this.tutorial && !this.tutorial.update(this)) {
      this.tutorial.destroy();
      this.tutorial = null;
    }
  }

  private runBot(): void {
    this.botTimer -= FIXED_DT;
    if (this.botTimer > 0) return;
    this.botTimer = 0.25;
    botTick(this.state, [], this.replay.entries);
  }

  /** Rejoue les commandes dues à ce pas ; vrai quand l'enregistrement est terminé. */
  private runPlayback(replay: Replay): boolean {
    const now = tickOf(this.state);
    const list = replay.entries;
    for (let e = list[this.cursor]; e && e.tick <= now; e = list[++this.cursor]) {
      executeRecorded(this.state, e.cmd, this.replay.entries);
      this.consumeEvents();
    }
    if (this.ended || this.cursor < list.length || now < replay.endTick) return this.ended;
    // Rejeu exporté en cours de partie : on s'arrête là où il s'arrêtait.
    this.ended = true;
    finishRecording(this.replay, this.state);
    this.hooks.finished(this.state);
    return true;
  }

  private consumeEvents(): void {
    const events = this.state.events;
    if (events.length === 0 || this.consuming) return;
    this.consuming = true;
    this.state.events = this.spareEvents;
    try {
      for (const ev of events) this.onEvent(ev);
    } finally {
      recycleEvents(events);
      this.spareEvents = events;
      this.consuming = false;
    }
  }

  private onEvent(ev: GameEvent): void {
    this.renderer.fx.handle(this.state, ev);
    this.audio.onEvent(ev);
    switch (ev.type) {
      case 'waveStart':
        this.layer.append(banner(`Vague ${ev.wave + 1}`, this.state.endless ? 'Ascension' : 'Les Brumâmes arrivent'));
        this.hooks.checkpoint(this.state);
        break;
      case 'waveEnd':
        this.layer.append(banner(`+${ev.bonus} or`, 'Vague repoussée'));
        if (this.targeting) this.setTargeting(false, false); // la visée ne survit pas à la vague
        if (this.state.phase === 'choose') this.openFloorChoice();
        break;
      case 'grow':
        this.renderer.cam.focusTop(this.state.floors.length);
        break;
      case 'spawn':
        this.maybeIntroduce(ev.kind);
        break;
      case 'leak':
        this.leaks[ev.kind] = (this.leaks[ev.kind] ?? 0) + ev.amount;
        if (this.save.settings.haptics) navigator.vibrate?.(40);
        break;
      case 'won':
      case 'lost':
        this.ended = true;
        finishRecording(this.replay, this.state);
        this.closePopup();
        this.hooks.finished(this.state);
        break;
      default:
        break;
    }
  }

  private maybeIntroduce(kind: EnemyKind): void {
    if (this.opts.playback || this.save.seenEnemies.includes(kind)) return;
    this.save.seenEnemies.push(kind);
    if (this.opts.bot) return;
    this.audio.play('open');
    this.showModal(newEnemyModal(kind, () => this.closeModal()));
  }

  // ------------------------------------------------------------------ entrées

  private cmd(command: Command): boolean {
    if (this.opts.playback) {
      this.audio.play('deny');
      return false;
    }
    const r = executeRecorded(this.state, command, this.replay.entries);
    this.audio.play(r.ok ? 'click' : 'deny');
    return r.ok;
  }

  private onAbility(kind: 'eclat' | 'rafale'): void {
    const ab = this.state.abilities[kind];
    if (this.state.phase !== 'wave' || ab.cooldown > 0) {
      this.audio.play('deny');
      return;
    }
    if (kind === 'rafale') {
      this.cmd({ c: 'ability', kind: 'rafale', x: 0, y: 0 });
      return;
    }
    this.setTargeting(!this.targeting, false);
    this.closePopup();
  }

  private setTargeting(on: boolean, byKey: boolean): void {
    this.targeting = on;
    this.keyTargeting = on && byKey;
    this.hud.setTargeting(on);
    const keys = document.documentElement.classList.contains('manette') ? 'A : frapper au réticule · B : annuler' : 'Entrée : frapper au réticule · Échap : annuler';
    this.hud.setHint(on ? (byKey ? keys : 'Touche la tour là où frapper') : null);
  }

  // ------------------------------------------------------------------ clavier (KeyHost, voir game/keys.ts)

  get cam(): Camera { return this.renderer.cam; }
  get busy(): boolean { return this.blocked || this.ended; }
  get isOver(): boolean { return this.ended; }
  get watching(): boolean { return this.opts.playback !== undefined; }
  callWave(): void { this.cmd({ c: 'callWave' }); }
  ability(kind: 'eclat' | 'rafale'): void { this.onAbility(kind); }
  aimWithKeys(): void { if (this.targeting) this.setTargeting(true, true); }
  focusMenu(): void { if (this.popup) focusSlotMenu(this.popup); }
  /** Pour la manette : visée en cours ; fenêtre ou menu de tourelle où la croix déplace le focus. */
  get aiming(): boolean { return this.targeting; }
  get focusScope(): HTMLElement | null { return this.modal ?? this.popup; }

  strike(x: number, y: number): void {
    this.setTargeting(false, false);
    this.cmd({ c: 'ability', kind: 'eclat', x, y });
  }

  toggleSpeed(): void {
    this.speed = this.speed >= 3 ? 1 : this.speed + 1;
    this.hud.setSpeed(this.speed);
    this.audio.play('click');
  }

  escape(): void {
    if (this.targeting) return this.setTargeting(false, false);
    if (this.popup) return this.closePopup();
    if (this.paused && this.modal) {
      this.paused = false;
      return this.closeModal();
    }
    const done = this.modal?.querySelector<HTMLElement>('[data-testid="compris"], [data-testid="dialogue"]') ?? (this.modal?.matches('[data-testid="dialogue"]') ? this.modal : null);
    if (done) return done.click();
    if (!this.modal) this.openPause();
  }

  private onTap(sx: number, sy: number): void {
    this.audio.unlock();
    if (this.blocked || this.opts.playback) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = this.renderer.cam.toWorld(sx - rect.left, sy - rect.top);
    if (this.targeting) {
      this.setTargeting(false, false);
      this.cmd({ c: 'ability', kind: 'eclat', x: w.x, y: w.y });
      return;
    }
    const slot = slotAt(this.state, w.x, w.y);
    if (slot < 0 || slot === this.selected) {
      this.closePopup();
      return;
    }
    this.openSlot(slot);
  }

  openSlot(slot: number): void {
    this.closePopup();
    this.selected = slot;
    this.preview = 0;
    this.audio.play('open');
    this.popup = slotMenu(this.state, slot, this.slotScreen(slot), this.renderer.cam.viewW, {
      cmd: (c) => this.cmd(c),
      reopen: (s) => this.openSlot(s),
      close: () => this.closePopup(),
      setPreview: (r) => { this.preview = r; },
    });
    this.layer.append(this.popup);
  }

  /** Position écran d'un emplacement (utilisée aussi par les tests de bout en bout). */
  slotScreen(slot: number): { x: number; y: number } {
    return slotScreen(this.renderer.cam, this.state, slot);
  }

  /** Le menu radial suit le balcon quand la caméra bouge. */
  private positionPopup(): void {
    const radial = this.popup?.querySelector<HTMLElement>('.radial');
    if (!radial) return;
    const p = this.slotScreen(this.selected);
    radial.style.left = `${p.x}px`;
    radial.style.top = `${p.y}px`;
  }

  closePopup(): void {
    this.popup?.remove();
    this.popup = null;
    this.selected = -1;
    this.preview = 0;
  }

  // ------------------------------------------------------------------ fenêtres

  private showModal(el: HTMLElement): void {
    this.closePopup();
    this.modal?.remove();
    this.modal = el;
    openDialog(this.layer, el);
  }

  private closeModal(): void {
    this.audio.unlock();
    this.audio.play('click');
    this.modal?.remove();
    this.modal = null;
  }

  private openFloorChoice(): void {
    if (this.auto) return;
    this.audio.play('open');
    this.showModal(floorChoiceModal(this.state.floorChoices, (i) => {
      executeRecorded(this.state, { c: 'chooseFloor', index: i }, this.replay.entries);
      this.consumeEvents();
      this.closeModal();
      this.hooks.checkpoint(this.state);
    }));
  }

  openPause(): void {
    if (this.modal || this.ended) return;
    this.paused = true;
    this.audio.play('click');
    this.showModal(pauseModal(
      () => { this.paused = false; this.closeModal(); },
      () => { this.paused = false; this.hooks.restart(this.state.levelId); },
      () => { this.paused = false; this.hooks.quit(this.state); },
      () => this.hooks.exportReplay(snapshotReplay(this.replay, this.state)),
    ));
  }

  /** Mise en pause automatique quand l'application passe en arrière-plan. */
  autoPause(): void {
    if (!this.blocked && !this.ended && this.state.phase !== 'won' && this.state.phase !== 'lost') this.openPause();
  }
}
