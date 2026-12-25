// The page: starts the engine with the game's plugins, the muster panel, the battle HUD and the camera, boots the
// menus and reports to checks through a test hook.
//
// The "Report a bug" button in the corner copies a report with a replay of the battle, or opens a GitHub issue with
// it (src/page/bug-report.ts); `npm run repro -- <file>` plays the replay again in Node.
//
// Address options: `?debug=1` shows the frame budget and the replay panel. `?loop=manual` stops the clock so a check
// steps the game itself through `__engineTest.step`; menus are then off unless `&menus=1`. `?map=` picks the map.
// `?armies=random` fills both sides at random on load (the default when menus are on).

import './page/style.css';
import { ENGINE_VERSION } from 'display-engine/core';
import { type CompiledContent, LevelKind, reloadContent } from 'display-engine/content';
import { scenePlugin } from 'display-engine/scene';
import { budgetOverlay, replayPanel } from 'display-engine/debug';
import { createEngine, type ClientPlugin, type Engine } from 'display-engine/render';
import { inputPlugin } from 'display-engine/input';
import { uiPlugin } from 'display-engine/ui';
import { procgenPlugin } from 'display-engine/procgen';
import { effectsPlugin } from 'display-engine/effects';
import { heightAt } from 'display-engine/procgen/gen';
import { audioPlugin } from 'display-engine/audio';
import { Vector3 } from 'three';
import { content } from './content.gen.ts';
import { HEADLESS, SEED } from './headless.ts';
import { game } from './sim/game.ts';
import { Battle, Regiment, Soldier } from './sim/components.ts';
import { armyCost, regimentCount } from './sim/muster.ts';
import { Battlefield } from './sim/kinds.ts';
import { strengthOf } from './sim/battle.ts';
import { musterPanel } from './page/muster.ts';
import { battleHud } from './page/hud.ts';
import { readArmy, readCommander, sendArmy, type Army } from './page/armies.ts';
import { groundPoint } from './page/picking.ts';
import { soundscape } from './page/soundscape.ts';
import { battlegroundPlugin } from './page/ground-view.ts';
import { facetsPlugin } from './page/facets.ts';
import { motionPlugin } from './page/motion.ts';
import { goalsView } from './page/goals-view.ts';
import { bugReport } from './page/bug-report.ts';

/** What browser checks read (see CLAUDE.md, "Checks"). */
interface TestHook {
  ready: boolean;
  error?: string;
  info: Record<string, unknown>;
  step?(ticks: number, alpha?: number): void;
  /** CSS pixels on the canvas for a ground point, or null when it is off screen. */
  screenOf?(x: number, z: number): { x: number; y: number } | null;
  /** The ground under a canvas point. */
  groundOf?(x: number, y: number): { x: number; z: number } | null;
  /** Points the camera at a ground point, for pictures of one place. */
  focus?(x: number, z: number): void;
  warnings: string[];
}
const hook: TestHook = { ready: false, info: { engine: ENGINE_VERSION }, warnings: [] };
(globalThis as { __engineTest?: TestHook }).__engineTest = hook;

const params = new URLSearchParams(location.search);
const manual = params.get('loop') === 'manual';
const menus = params.get('menus') === null ? !manual : params.get('menus') === '1';
/** Every map with a level, in the order its `battlefield` record gives. */
const MAPS = content.ids(Battlefield).filter((id) => content.has(LevelKind, id))
  .map((id) => ({ id, ...content.get(Battlefield, id) }))
  .sort((a, b) => a.order - b.order);
const firstMap = params.get('map') ?? content.game.startLevel!;
const randomStart = params.get('armies') === null ? menus : params.get('armies') === 'random';

const input = inputPlugin();
const ui = uiPlugin({ input });
const budgets = budgetOverlay();
const panel = replayPanel({ game: HEADLESS.id });
const effects = effectsPlugin();
// The game's battlefield ground is made in its own worker, beside the engine's generators. The same
// workers make the sounds, while a map loads.
const procgen = procgenPlugin({
  worker: () => new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module', name: 'wargame-gen' }),
});
const audio = audioPlugin({ ui, procgen });
const reporter = bugReport({ ui, panel, warnings: hook.warnings, game: HEADLESS.id });

/** The armies to set on the next map loaded: for rematches and map changes. */
let pending: [Army, Army] | undefined;
/** The armies as they stood when the last battle began. */
let lastArmies: [Army, Army] | undefined;
let firstLoad = true;
let engineRef: Engine | undefined;

const muster = musterPanel({
  ui,
  maps: MAPS,
  loadMap(map, armies) {
    pending = armies;
    void ui.play(map);
  },
  begun(armies) { lastArmies = armies; },
});

const hud = battleHud({
  ui,
  rematch() {
    pending = lastArmies;
    void ui.restart();
  },
  newBattle() {
    const e = engineRef!;
    pending = [{ ...readCommander(e.world, 0), blocks: [] }, { ...readCommander(e.world, 1), blocks: [] }];
    void ui.restart();
  },
});

/** Points the field camera at the map on each new level, and sets the armies waiting for it. Reads the world only. */
const field: ClientPlugin = {
  name: 'field',
  client: (engine: Engine) => ({
    levelLoaded() {
      const map = MAPS.find((m) => m.id === engine.level);
      engine.cameras.use(map?.camera ?? 'field', { blend: 0 });
      // The muster panel covers the left of the screen: look a little to its right, further on a wider field.
      engine.cameras.focusOn(new Vector3(map?.camera === 'grand' ? -34 : -14, 0, 0));
      const armies = pending;
      pending = undefined;
      if (armies !== undefined) {
        sendArmy(engine, 0, armies[0]);
        sendArmy(engine, 1, armies[1]);
      } else if (firstLoad && randomStart) {
        // A historic field starts with its historic armies; any other with random ones.
        if (!muster.historic()) muster.randomise();
      } else {
        // A fresh map with no armies: each side still gets a commander.
        sendArmy(engine, 0, { leader: 'strategos', blocks: [] });
        sendArmy(engine, 1, { leader: 'warlord', blocks: [] });
      }
      firstLoad = false;
    },
  }),
};

const r = (n: number): number => Math.round(n * 1000) / 1000;

function report(engine: Engine): void {
  const world = engine.world;
  const battle = world.resource(Battle);
  const regiments: Record<string, unknown>[] = [];
  for (const e of world.query(Regiment)) {
    const g = world.get(e, Regiment)!;
    regiments.push({
      entity: e, team: g.team, type: g.type, leader: g.leader, status: g.status, alive: g.alive, morale: r(g.morale), kills: g.kills,
      x: r(g.deployX), z: r(g.deployZ), cx: r(g.cx), cz: r(g.cz), goal: g.goal, goalX: g.goalX, goalZ: g.goalZ, captain: g.captain, lost: g.lost,
    });
  }
  hook.info = {
    engine: ENGINE_VERSION,
    level: engine.level,
    tick: world.tick,
    paused: engine.paused,
    ui: { state: ui.state, screens: [...ui.screens] },
    battle: { ...battle },
    blue: { cost: armyCost(world, 0), regiments: regimentCount(world, 0), strength: r(strengthOf(world, 0)) },
    red: { cost: armyCost(world, 1), regiments: regimentCount(world, 1), strength: r(strengthOf(world, 1)) },
    soldiers: world.query(Soldier).size,
    regiments,
    muster: { side: muster.side, picked: muster.picked, selected: muster.selected, aiming: muster.aiming },
    log: [...hud.log],
    results: hud.resultsOpen,
    camera: { active: engine.cameras.active, at: engine.view.position.toArray().map(r), focus: engine.cameras.state?.focus.toArray().map(r) ?? null },
    stats: engine.stats(),
    effects: effects.stats(),
    audio: audio.stats(),
    budget: budgets.state ?? null,
  };
}

async function start(): Promise<void> {
  if (manual) document.querySelector<HTMLElement>('#view')!.classList.add('fixed');
  const engine = await createEngine({
    canvas: document.querySelector<HTMLElement>('#view')!,
    content,
    // Order matters: input before what reads it; the game's panels before the ui; audio after the ui, for its volume;
    // the soundscape after the audio it plays through.
    plugins: [scenePlugin, budgets, panel, procgen, battlegroundPlugin, effects, game, facetsPlugin, motionPlugin(effects), input, field, muster, goalsView(), hud, reporter, ui, audio, soundscape(audio)],
    seed: SEED,
    loop: manual ? 'manual' : 'auto',
    assetBase: `${import.meta.env.BASE_URL}assets/`,
    warn: (m) => { hook.warnings.push(m); console.warn(m); },
  });
  engineRef = engine;

  if (menus) {
    await ui.boot({ play: firstMap });
  } else {
    await ui.play(firstMap);
  }

  hook.step = (ticks, alpha = 0) => {
    engine.advance(ticks, alpha);
    report(engine);
  };
  hook.screenOf = (x, z) => {
    const p = engine.screenPoint(new Vector3(x, heightAt(engine.world, x, z) ?? 0, z));
    return p.z < -1 || p.z > 1 ? null : { x: r(p.x), y: r(p.y) };
  };
  hook.focus = (x, z) => engine.cameras.focusOn(new Vector3(x, heightAt(engine.world, x, z) ?? 0, z));
  hook.groundOf = (x, y) => {
    const g = groundPoint(engine, x, y);
    return g === null ? null : { x: r(g.x), z: r(g.z) };
  };
  // Saving a KDL file sends the new content to the running game.
  if (import.meta.hot) {
    import.meta.hot.on('display-engine:content', (data: CompiledContent) => {
      if (reloadContent(engine.sim, data).needsPageReload) location.reload();
    });
  }
  engine.advance(0);
  report(engine);
  if (!manual) setInterval(() => report(engine), 250);
  hook.ready = true;
}

start().catch((err: unknown) => {
  hook.error = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
  console.error(err);
});
