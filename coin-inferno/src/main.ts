// Bootstrap. `createArtubeGame` runs the whole Artube boot — the mandatory Artube loader, the RGS
// connection (the real SignalR hub when the operator launched the game with a session, else the
// local mock playing THIS folder's math/), the session, the open-slot-ui HUD, free rounds,
// reconnects, errors, max win, autoplay, audio — and the round loop. This game supplies the
// config, a pure interpretBook, the pixi scene and its Present phases.

// The UI font, bundled with the game (no font CDN at runtime): the weights the type roles use.
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';
import { createArtubeGame, currencyFor, showBootError, type AudioPort, type GameLoader } from '@artubeplate/core';
import { Assets } from 'pixi.js';
import { loadAssets } from '@artubeplate/core/assets';
// The manifest of raw-assets/, built by the asset pipeline (the artubeplate Vite plugin).
import assets from 'artubeplate:assets';
import { ensureFonts } from '@artubeplate/core/ui';
import { formatAmount } from '@open-slot-ui/core';
import { Scene } from './scene/Scene';
import { LOGO_ASSET } from './scene/logo';
import { Overlay } from './ui/overlay';
import { makePresentPhases, type PresentDeps } from './phases/present';
import { interpretBook, type SpinModel } from './game/model';
import { slotFromSession } from './game/slot';
import { introFor } from './game/intro';
import { bonusName, bonusRules, type SlotConfig } from '@artubeplate/core/rules';
import { GAME_CONFIG, AUDIO } from './config';

const deps: PresentDeps = {};

let mounted: { slot: SlotConfig; scene: Scene } | undefined;

async function waitForSpinSounds(audio: AudioPort | null): Promise<void> {
  // Kit starts decoding before the session arrives. Its mixer exposes readiness per cue.
  if (!audio || !('has' in audio) || typeof audio.has !== 'function') return;
  const deadline = performance.now() + 8000;
  while (performance.now() < deadline) {
    if (audio.has('spin') && audio.has('spin-loop') && audio.has('reel-stop')) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function preload(loader: GameLoader): Promise<void> {
  // Pixi loads the whole bundle in parallel. Only the logo has a text replacement.
  const previous = Assets.loader.loadOptions;
  Assets.loader.loadOptions = {
    ...previous,
    strategy: 'skip',
    onError(error, asset) {
      if (typeof asset === 'string' || !asset.alias?.includes(LOGO_ASSET)) throw error;
      console.warn('[Coin Inferno] logo failed to load', error);
    },
  };
  try {
    await Promise.all([
      ensureFonts(['600 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat']),
      // Kit hands off at 70% and resumes at 90% once mountView returns.
      loadAssets(assets, { onProgress: (p) => loader.setProgress(0.7 + 0.2 * p) }),
    ]);
  } catch (error) {
    loader.remove();
    showBootError({ title: 'Unable to load the game', message: 'Please reload to try again.' });
    throw error;
  } finally {
    Assets.loader.loadOptions = previous;
  }
}

async function revealGame(loader: GameLoader): Promise<void> {
  await loader.done();
  // done() starts the Artube fade. Wait for it before the first intro animation.
  const animations = document.getElementById('loader')?.getAnimations() ?? [];
  await Promise.allSettled(animations.map((animation) => animation.finished));
}

const game = createArtubeGame<SpinModel, Scene, unknown>({
  config: GAME_CONFIG,
  audio: AUDIO,
  interpretBook: (payload, info) => {
    try {
      return interpretBook(payload, info, mounted?.slot ?? 3);
    } catch (error) {
      // The core settles a rejected payload without running the presentation phase.
      mounted?.scene.onSpinAbort();
      throw error;
    }
  },
  phases: makePresentPhases(deps),
  loader: { manual: true },
  hudHost: document.getElementById('hud')!,
  sceneHost: document.getElementById('scene')!,
  mountView: async (host, ctx) => {
    await preload(ctx.loader);
    const slot = slotFromSession(ctx.gameConfig);
    deps.wildId = slot.symbols.find((s) => s.kind === 'wild')?.id ?? slot.wild?.symbol;
    deps.stickyWilds = !!slot.freeSpins?.sticky;
    deps.bonus = { name: bonusName(slot), rules: bonusRules(slot, ctx.config.title) };
    // The intro (if any) is the first scene; the core waits on `scene.whenPlayable()` for it.
    const scene = new Scene(host, slot, ctx.turbo, { title: ctx.config.title, intro: introFor(slot, ctx), audio: ctx.audio });
    // Dev handle: the logo, the board and the play area, for layout checks in the browser.
    if (import.meta.env.DEV) Object.assign(window as unknown as Record<string, unknown>, { __SCENE__: scene });
    // A missing sound must never block the game indefinitely or require a second download.
    await Promise.all([scene.whenReady(), waitForSpinSounds(ctx.audio)]);
    mounted = { slot, scene };
    const ss = ctx.session.sessionSettings;
    const currency = currencyFor(ss.currency, ss.currencyMinimalUnit);
    deps.overlay = new Overlay(scene.fx, (n) => formatAmount(n, currency), scene.playArea, {
      // Each tier of a big win (BIG, MEGA, EPIC) lands with its stinger.
      onTier: () => ctx.audio?.play('big-win', { bus: 'wins' }),
      // Where the HUD's controls move the board (a phone held sideways), the win box and the banner follow it.
      pins: () => scene.pins(),
    });
    scene.onSpin(() => void deps.overlay?.hideWin());
    scene.onSlam(() => deps.overlay?.announcer.skip());
    scene.startAfter(revealGame(ctx.loader));
    return scene;
  },
});

// Dev/QA handle: `__GAME__.inspect()`, `__GAME__.requestSpin()`, `__GAME__.requestBuy('buyfs')`,
// and on the mock `__GAME__.network.forceRow('base', 12)` / `.failNext(503)` / `.simulateReconnect()`.
// Only on the dev server (`import.meta.env.DEV`): the build Artube serves carries no debug handle.
if (import.meta.env.DEV) Object.assign(window as unknown as Record<string, unknown>, { __GAME__: game });
void game.start().catch((err) => console.error('[Coin Inferno] boot failed', err));
