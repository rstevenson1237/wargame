// The battlefield generator: ground shaped to a battle. Hills and ridges are laid on a gentle noise, so a level can
// put Cemetery Ridge or Senlac Hill where they belong. The result has the engine terrain's own form, and the
// generator hands it to the engine's terrain view and `heightAt`, so slopes and height bonuses work as on any map.
//
// `generate` is pure and runs in a worker or in the sim, in the browser or in Node: plain arithmetic only, so every
// place gets the same heights.

import { Vector3 } from 'three';
import { defineGenerator, Origin, t, Transform } from 'display-engine/core';
import { Generated } from 'display-engine/content';
import { fbm, Grounds, Terrain, type TerrainResult } from 'display-engine/procgen/gen';

const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** Height of a feature at distance `d` from its middle: full on the flat top, falling smoothly to 0 at `radius`. */
function profile(d: number, radius: number, flat: number): number {
  if (radius <= 0) return 0;
  return smooth((1 - d / radius) / Math.max(0.05, 1 - flat));
}

export const BattlefieldGen = defineGenerator('battlefield', {
  seed: t.maybe(t.int()),
  /** Metres across the square, and the cells along each side. */
  size: t.num(340),
  cells: t.int(170),
  /** Metres of rise the noise adds, and the metres across one bump of it. */
  height: t.num(3),
  feature: t.num(60),
  octaves: t.int(3),
  roughness: t.num(0.45),
  at: t.vec3(),
  colors: t.struct({ low: t.color('#5d7a3e'), high: t.color('#a89a70') }),
  /** Round hills, or hollows with a negative height. `flat` is the share of the radius that is level on top. */
  hills: t.list(t.struct({
    x: t.num(0), z: t.num(0), radius: t.num(30), height: t.num(8), flat: t.num(0),
  }, { args: ['x', 'z'] }), { each: 'hill' }),
  /** Ridges along a line from (x1, z1) to (x2, z2), `width` metres from the crest to the foot on each side. */
  ridges: t.list(t.struct({
    x1: t.num(0), z1: t.num(0), x2: t.num(0), z2: t.num(0), width: t.num(20), height: t.num(6), flat: t.num(0),
  }, { args: ['x1', 'z1', 'x2', 'z2'] }), { each: 'ridge' }),
}, {
  version: 1,
  generate(s, seed): TerrainResult {
    const cells = Math.max(1, Math.min(1024, Math.floor(s.cells)));
    const n = cells + 1;
    const step = s.size / cells;
    const feature = Math.max(0.001, s.feature);
    const heights = new Float32Array(n * n);
    let lo = Infinity;
    const raw = new Float64Array(n * n);
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const wx = x * step - s.size / 2, wz = z * step - s.size / 2;
        let h = fbm(seed, wx / feature, wz / feature, s.octaves, s.roughness) * s.height;
        for (const hill of s.hills) {
          const dx = wx - hill.x, dz = wz - hill.z;
          h += hill.height * profile(Math.sqrt(dx * dx + dz * dz), hill.radius, hill.flat);
        }
        for (const ridge of s.ridges) {
          // Distance to the crest line, a segment with rounded ends.
          const ax = ridge.x2 - ridge.x1, az = ridge.z2 - ridge.z1;
          const len2 = ax * ax + az * az;
          let k = len2 > 0 ? ((wx - ridge.x1) * ax + (wz - ridge.z1) * az) / len2 : 0;
          k = k < 0 ? 0 : k > 1 ? 1 : k;
          const dx = wx - (ridge.x1 + ax * k), dz = wz - (ridge.z1 + az * k);
          h += ridge.height * profile(Math.sqrt(dx * dx + dz * dz), ridge.width, ridge.flat);
        }
        raw[z * n + x] = h;
        if (h < lo) lo = h;
      }
    }
    for (let i = 0; i < raw.length; i++) heights[i] = raw[i]! - lo;
    return { cells, size: s.size, heights };
  },
  place(world, result, s, ctx) {
    world.spawn(Transform.with({ position: s.at.clone() }), Origin.with({ spawn: -1, seed: ctx.seed }),
      Terrain.with({ key: ctx.key, size: result.size, cells: result.cells, low: s.colors.low, high: s.colors.high }));
  },
  publish(world, result, s, ctx) {
    // As the engine's terrain does: forget grounds of levels gone, then add this one.
    const grounds = world.resource(Grounds);
    const store = world.resource(Generated);
    for (const key of [...grounds.keys()]) if (!store.has(key)) grounds.delete(key);
    grounds.set(ctx.key, { at: new Vector3().copy(s.at), result });
  },
});
