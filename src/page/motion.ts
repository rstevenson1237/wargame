// Movement that is only for the eye. The world says where each man stands and which way he faces; here he rocks from foot to
// foot as he walks, a horse gallops, a man lunges when he strikes and is thrown back when he fires, and one who falls goes
// down instead of being down. Trees differ in size and lean in the wind. It reads the world and never changes it.
//
// A soldier is an entity with children (his helmet, his spear), and each has a drawing of its own. A movement is worked out
// once a frame for the soldier, and his parts are then placed on him: they never move upon him, so each keeps one matrix.

import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { Parent, Transform, type DataOf, type Entity } from 'display-engine/core';
import { type EffectsPlugin } from 'display-engine/effects';
import { hash2 } from 'display-engine/procgen/gen';
import { type ClientPlugin, type FrameInfo, type View, type ViewContext, type ViewType } from 'display-engine/render';
import { Fallen, Growth, Soldier } from '../sim/components.ts';
import { Biome, Figure } from '../sim/kinds.ts';
import { Battleground, waterDepthAt } from '../sim/terrain.ts';
import { unitOf } from '../sim/muster.ts';

type FigureData = DataOf<typeof Figure.schema>;

/** What is remembered about one soldier, plant or stone from frame to frame. */
interface Track {
  figure?: FigureData;
  /** The parts that go with it, and where each sits upon it. */
  parts: Map<Entity, Matrix4>;
  /** Whether it was drawn moved in the last frame, and so has to be put back when it stops. */
  moved: boolean;
  x: number; z: number;
  /** Paces taken, and how fast it goes now, in metres a second. */
  stride: number;
  speed: number;
  /** When it last struck or fired, and the soldier's `wait` last seen: `wait` jumps up at each blow. */
  struck: number;
  wait: number;
  /** When it fell, and how it was turned then. */
  fell: number;
  upright: Quaternion;
  seed: number;
}

const TAU = Math.PI * 2;
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);

export function motionPlugin(effects: EffectsPlugin): ClientPlugin {
  const tracks = new Map<Entity, Track>();
  let still = false;
  let frames = 0, seen = -1, now = 0, last = 0;
  let dust = '';
  let rootOf: (e: Entity) => Object3D | undefined = () => undefined;
  const placed = new Matrix4();
  const at = new Vector3(), turn = new Quaternion(), size = new Vector3(), tip = new Quaternion();

  function trackOf(e: Entity): Track {
    let t = tracks.get(e);
    if (t === undefined) tracks.set(e, (t = {
      parts: new Map(), moved: false, x: Number.NaN, z: 0, stride: hash2(5, e, 1), speed: 0, struck: -9,
      wait: Infinity, fell: -1, upright: new Quaternion(), seed: hash2(9, e, 2),
    }));
    return t;
  }

  /** A soldier on his feet: his walk, his blow and the dust he raises. True when he is to be drawn at `at`, `turn`, `size`. */
  function march(ctx: ViewContext, e: Entity, t: Track, root: Object3D): boolean {
    const { world } = ctx;
    const s = world.get(e, Soldier)!;
    const p = root.position;
    const f = (t.figure ??= ctx.content.get(Figure, unitOf(world, s.type).figure));
    t.upright.copy(root.quaternion);
    const dt = now - last;
    if (dt > 0) {
      const dx = p.x - t.x, dz = p.z - t.z;
      const gone = Math.sqrt(dx * dx + dz * dz);
      // Not a number at first sight, and a leap when a battle is restored: neither is a walk.
      const walked = gone < 3 ? gone : 0;
      t.speed += (walked / dt - t.speed) * Math.min(1, dt * 8);
      t.stride += Math.min(walked / f.pace, 0.5);
      t.x = p.x; t.z = p.z;
      if (s.wait > t.wait + 0.05) t.struck = now;
      t.wait = s.wait;
      // Dust behind what runs: a puff now and then from each.
      if (f.dust > 0 && t.speed > f.dustAt && dust !== '' && !still && hash2(e, frames, 7) < f.dust * dt
        && waterDepthAt(world, p.x, p.z) === 0) {
        effects.play(dust, 0, p);
      }
    }
    if (still) return false;
    const go = Math.min(1, t.speed / f.full);
    // The blow: quickly out, slowly back.
    const k = (now - t.struck) / f.blow;
    const hit = k < 0 || k >= 1 ? 0 : k < 0.25 ? k * 4 : 1 - (k - 0.25) / 0.75;
    if (go < 0.02 && hit === 0) return false;
    const phase = t.stride * TAU;
    const pitch = f.lean * go + Math.sin(phase) * f.pitch * go + hit * f.nod;
    at.set(0, Math.abs(Math.sin(phase / 2)) * f.bob * go, hit * f.lunge).applyQuaternion(root.quaternion).add(p);
    turn.copy(root.quaternion).multiply(tip.setFromAxisAngle(X, pitch)).multiply(tip.setFromAxisAngle(Z, Math.sin(phase / 2) * f.roll * go));
    size.copy(root.scale);
    return true;
  }

  /** One who falls. The world has him lying already, so he is stood up again and let go, slowly at first. */
  function topple(_ctx: ViewContext, _e: Entity, t: Track, root: Object3D): boolean {
    // Never seen on his feet: a battle restored with him lying there.
    if (t.figure === undefined || still) return false;
    if (t.fell < 0) t.fell = now;
    const k = (now - t.fell) / t.figure.fall;
    if (k >= 1) return false;
    at.copy(root.position);
    turn.copy(t.upright).slerp(root.quaternion, k * k);
    size.copy(root.scale);
    return true;
  }

  /** A tree or a stone: of its own size, and leaning in a wind that blows one way over the whole field. */
  function grow(ctx: ViewContext, e: Entity, t: Track, root: Object3D): boolean {
    const g = ctx.world.get(e, Growth)!;
    const p = root.position;
    const gust = 0.5 + 0.5 * Math.sin(now * 0.9 + p.x * 0.07 + p.z * 0.04) + 0.3 * Math.sin(now * 2.3 + t.seed * TAU);
    at.copy(p);
    turn.setFromAxisAngle(Z, still ? 0 : -g.lean * gust).multiply(root.quaternion);
    size.copy(root.scale).multiplyScalar(1 + (t.seed * 2 - 1) * g.size);
    return true;
  }

  /** A kind of thing that moves: it is worked out by `how`, and it and its parts are drawn so. */
  const mover = (name: string, needs: ViewType['needs'], how: typeof march): ViewType => ({
    name,
    needs,
    create: (ctx, e) => ({
      update(_ctx, _e, frame) {
        begin(ctx, frame);
        const root = rootOf(e);
        if (root === undefined) return;
        const t = trackOf(e);
        const moves = how(ctx, e, t, root);
        if (!moves && !t.moved) return;
        t.moved = moves;
        // While it moves, it is drawn from the matrix set here; otherwise from its place, as any other thing.
        root.matrixAutoUpdate = !moves;
        if (moves) {
          root.matrix.compose(at, turn, size);
          root.matrixWorldNeedsUpdate = true;
        }
        for (const [part, on] of t.parts) {
          const own = rootOf(part);
          if (own === undefined) continue;
          own.matrixAutoUpdate = !moves;
          if (!moves) continue;
          own.matrix.multiplyMatrices(root.matrix, on);
          own.matrixWorldNeedsUpdate = true;
        }
      },
      dispose() { if (!ctx.world.isAlive(e)) tracks.delete(e); },
    }),
  });

  /** A part of something: it only makes itself known to what it is part of. */
  const part: ViewType = {
    name: 'motion-part',
    needs: [Parent, Transform],
    create(ctx, e): View {
      const { world } = ctx;
      const on = new Matrix4();
      let head = e;
      for (let p = world.get(head, Parent); p !== undefined && world.isAlive(p.entity); p = world.get(head, Parent)) {
        const own = world.get(head, Transform);
        if (own !== undefined) on.premultiply(placed.compose(own.position, own.rotation, own.scale));
        head = p.entity;
      }
      if (!world.has(head, Soldier) && !world.has(head, Growth)) return { dispose() {} };
      const { parts } = trackOf(head);
      parts.set(e, on);
      return { dispose() { parts.delete(e); } };
    },
  };

  /** Once a frame, by whichever drawing comes first: the time, and the settings that hold for the frame. */
  function begin(ctx: ViewContext, frame: FrameInfo): void {
    if (seen === frames) return;
    seen = frames;
    const time = (frame.tick + frame.alpha) * frame.dt;
    last = Math.min(now, time);
    now = time;
    still = document.querySelector('.de-reduced-motion') !== null;
    const ground = [...ctx.world.query(Battleground)][0];
    const biome = ground === undefined ? '' : ctx.world.get(ground, Battleground)!.biome;
    dust = ctx.content.has(Biome, biome) ? ctx.content.get(Biome, biome).dust : '';
  }

  return {
    name: 'motion',
    requires: ['game', 'effects'],
    views: [
      part, mover('motion-soldier', [Soldier, Transform], march), mover('motion-fallen', [Fallen, Transform], topple),
      mover('motion-growth', [Growth, Transform], grow),
    ],
    client(e) {
      rootOf = (id) => e.views.rootOf(id);
      return {
        frameEnd() { frames++; },
        levelLoaded() { tracks.clear(); now = 0; },
        restored() { tracks.clear(); now = 0; },
      };
    },
  };
}
