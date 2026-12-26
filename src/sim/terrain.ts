// The battlefield generator: artgen's terrain map engine shapes the ground, and the level lays its own hills,
// ridges, rivers, lakes, roads and painted grounds on top, so Cemetery Ridge or Senlac Hill stand where they belong.
//
// The engine's terrain maps give the base: elevation and a ground class (grass, scrub, desert, marsh, forest, rock, snow, water)
// from the level's moisture, relief, roughness and sea settings. This file then
//   1. samples that map at each corner of the height grid and swaps classes the level names (winter: grass to snow),
//   2. adds farmland, a patchwork of fields and meadows over open grass,
//   3. adds the level's hills and ridges, paints its grounds and cuts its rivers, lakes and fords,
//   4. sinks the water: beds slope down from the shore, rivers run in a valley at the waterline,
//   5. lays roads, and turns ground too steep to stand on into rock.
//
// The result is the engine terrain's own form (`heightAt`, `sampleTerrain` work as on any map) plus a ground type for
// each corner and the height of the water's surface. `groundTypeAt` and `waterDepthAt` read them for the battle.
//
// `generate` is pure and runs in a worker or in the sim, in the browser or in Node: plain arithmetic only here.

import { Vector3 } from 'three';
import { defineComponent, defineGenerator, Origin, t, Transform, type World } from 'display-engine/core';
import { fbm, Grounds, hash2, sampleTerrain, type TerrainResult } from 'display-engine/procgen/gen';
import { contentOf, Generated } from 'display-engine/content';
import { generateMap, newMap, TERRAINS } from 'display-engine/maps/terrain';
import { GroundType } from './kinds.ts';

/**
 * Every ground a battlefield can have, in the order the result stores them. Each has a `ground` record in
 * content/grounds.kdl with its colour and what it does to men.
 */
export const GROUND_TYPES = [
  'grass', 'meadow', 'field', 'scrub', 'forest', 'marsh', 'sand', 'desert', 'rock', 'snow', 'road', 'ford', 'water',
  'deep', 'ice',
] as const;
export type GroundTypeId = (typeof GROUND_TYPES)[number];
const G = Object.fromEntries(GROUND_TYPES.map((id, i) => [id, i])) as Record<GroundTypeId, number>;
/** Grounds under water: men wade a ford or shallows, and cannot cross deep water. */
const WET = new Set<number>([G.ford, G.water, G.deep]);

/** What the battlefield generator makes: terrain, plus a ground type at each corner and the water's surface. */
export interface BattlefieldResult extends TerrainResult {
  /** An index into GROUND_TYPES at each corner of the height grid, along x then z. */
  types: Uint8Array;
  /** The height of still water's surface, in the terrain's own frame (its lowest point is 0). */
  water: number;
}

/** The battlefield as drawn: its result in the store, and the biome record that colours it. */
export const Battleground = defineComponent('Battleground', {
  key: t.str(),
  size: t.num(340),
  cells: t.int(170),
  biome: t.str('temperate'),
});

/** Metres the land stands above the water at the shore. */
const BANK = 0.25;
const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Height of a feature at distance `d` from its middle: full on the flat top, falling smoothly to 0 at `radius`. */
function profile(d: number, radius: number, flat: number): number {
  if (radius <= 0) return 0;
  return smooth((1 - d / radius) / Math.max(0.05, 1 - flat));
}

/** Distance from (px, pz) to the segment (ax, az)-(bx, bz). */
function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let k = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  k = clamp(k, 0, 1);
  const ex = px - (ax + dx * k), ez = pz - (az + dz * k);
  return Math.sqrt(ex * ex + ez * ez);
}

/** Distance from a point to a polyline of x, z pairs. */
function lineDistance(px: number, pz: number, pts: readonly { x: number; z: number }[]): number {
  if (pts.length === 1) return segmentDistance(px, pz, pts[0]!.x, pts[0]!.z, pts[0]!.x, pts[0]!.z);
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    best = Math.min(best, segmentDistance(px, pz, a.x, a.z, b.x, b.z));
  }
  return best;
}

/**
 * Metres from each marked corner to the nearest unmarked one (0 where unmarked), by a two-pass chamfer over the grid.
 */
function distanceField(mask: Uint8Array, n: number, step: number, inside: boolean): Float32Array {
  const far = 1e9, d = new Float32Array(n * n);
  const diag = step * 1.41421356;
  for (let i = 0; i < d.length; i++) d[i] = (mask[i] === 1) === inside ? far : 0;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      if (d[i] === 0) continue;
      let v = d[i]!;
      if (x > 0) v = Math.min(v, d[i - 1]! + step);
      if (z > 0) {
        v = Math.min(v, d[i - n]! + step);
        if (x > 0) v = Math.min(v, d[i - n - 1]! + diag);
        if (x < n - 1) v = Math.min(v, d[i - n + 1]! + diag);
      }
      d[i] = v;
    }
  }
  for (let z = n - 1; z >= 0; z--) {
    for (let x = n - 1; x >= 0; x--) {
      const i = z * n + x;
      if (d[i] === 0) continue;
      let v = d[i]!;
      if (x < n - 1) v = Math.min(v, d[i + 1]! + step);
      if (z < n - 1) {
        v = Math.min(v, d[i + n]! + step);
        if (x < n - 1) v = Math.min(v, d[i + n + 1]! + diag);
        if (x > 0) v = Math.min(v, d[i + n - 1]! + diag);
      }
      d[i] = v;
    }
  }
  return d;
}

/**
 * artgen's map for a spec, remembered for the last few specs: every sim in one process (Node tests, a rematch) that
 * loads the same field gets the same map without making it again. The map is only read, never changed.
 */
const maps = new Map<string, ReturnType<typeof generateMap>>();
function mapOf(spec: Parameters<typeof generateMap>[0]): ReturnType<typeof generateMap> {
  const key = JSON.stringify(spec);
  let map = maps.get(key);
  if (map === undefined) {
    map = generateMap(spec);
    if (maps.size >= 8) maps.delete(maps.keys().next().value!);
    maps.set(key, map);
  }
  return map;
}

const ground = t.oneOf(...GROUND_TYPES);
const point = t.list(t.struct({ x: t.num(0), z: t.num(0) }, { args: ['x', 'z'] }), { each: 'point' });

export const BattlefieldGen = defineGenerator('battlefield', {
  seed: t.maybe(t.int()),
  /** Metres across the square, and the cells along each side. */
  size: t.num(340),
  cells: t.int(170),
  at: t.vec3(),
  /** The biome record that colours the field (content/grounds.kdl). */
  biome: t.str('temperate'),
  /** Metres of rise from the waterline to artgen's highest ground, and extra fine bumps of up to `noise` metres. */
  height: t.num(6),
  noise: t.num(0.6),
  /**
   * artgen's terrain settings: dry (0) to wet (1), smooth to rugged, flat to peaked, the share under water, how many
   * rivers it traces itself, how much it merges small patches, and the metres across one hill or hollow.
   */
  moisture: t.num(0.5),
  roughness: t.num(0.35),
  relief: t.num(0.3),
  sea: t.num(0),
  rivers: t.int(0),
  simplify: t.num(2),
  feature: t.num(70),
  /** Metres one cell of artgen's map covers: finer is slower to make. */
  mapCell: t.num(4),
  /** The share of open grass laid out as fields and meadows, and the metres across one field. */
  farmland: t.num(0),
  plot: t.num(26),
  /** Water's greatest depth, in metres, and how fast the bed falls away from the shore (metres down a metre out). */
  depth: t.num(2.2),
  shelf: t.num(0.35),
  /** Metres either side of a river or lake over which the land falls to the water. */
  valley: t.num(14),
  /** Ground steeper than this (metres up a metre across) is bare rock; 0 never. */
  cliff: t.num(0.9),
  /** Grounds artgen made that this field has instead: `swap "forest" "meadow"`. */
  swaps: t.list(t.struct({ from: ground, to: ground }, { args: ['from', 'to'] }), { each: 'swap' }),
  /** Round hills, or hollows with a negative height. `flat` is the share of the radius that is level on top. */
  hills: t.list(t.struct({
    x: t.num(0), z: t.num(0), radius: t.num(30), height: t.num(8), flat: t.num(0),
  }, { args: ['x', 'z'] }), { each: 'hill' }),
  /** Ridges along a line from (x1, z1) to (x2, z2), `width` metres from the crest to the foot on each side. */
  ridges: t.list(t.struct({
    x1: t.num(0), z1: t.num(0), x2: t.num(0), z2: t.num(0), width: t.num(20), height: t.num(6), flat: t.num(0),
  }, { args: ['x1', 'z1', 'x2', 'z2'] }), { each: 'ridge' }),
  /** A ground laid over a rough circle: a lake is `paint "water"`, a bog `paint "marsh"`, a dune field `paint "sand"`. */
  paints: t.list(t.struct({
    ground, x: t.num(0), z: t.num(0), radius: t.num(20), depth: t.num(0),
  }, { args: ['ground', 'x', 'z'] }), { each: 'paint' }),
  /** A river through its points, `width` metres across and `depth` deep in the middle. */
  streams: t.list(t.struct({ width: t.num(8), depth: t.num(1.8), points: point }), { each: 'river' }),
  /** Shallows where men can wade a river: `depth` metres within `radius` of (x, z). */
  fords: t.list(t.struct({ x: t.num(0), z: t.num(0), radius: t.num(8), depth: t.num(0.4) }, { args: ['x', 'z'] }), { each: 'ford' }),
  /** A road through its points; where it crosses water it is a ford. */
  roads: t.list(t.struct({ width: t.num(4), points: point }), { each: 'road' }),
}, {
  version: 2,
  generate(s, seed): BattlefieldResult {
    const cells = Math.max(1, Math.min(1024, Math.floor(s.cells)));
    const n = cells + 1;
    const step = s.size / cells;
    const half = s.size / 2;

    // 1. artgen's map of the square: elevation 0..1 above the waterline, and a ground class, per sample.
    const cols = clamp(Math.round(s.size / Math.max(0.5, s.mapCell)), 8, 200);
    const unit = s.size / cols;
    const spec = newMap('battlefield', 'local', {
      cols, rows: cols, seed,
      gen: {
        land: 'inland', sea: clamp(s.sea, 0, 0.9), moisture: clamp(s.moisture, 0, 1), roughness: clamp(s.roughness, 0, 1),
        relief: clamp(s.relief, 0, 1), rivers: Math.max(0, s.rivers), simplify: Math.max(0, s.simplify),
        feature: Math.max(1, s.feature / unit),
      },
    });
    const map = mapOf(spec);
    const swap = new Map<number, number>();
    for (const w of s.swaps) swap.set(G[w.from], G[w.to]);
    const ARTGEN: Record<string, GroundTypeId> = {
      deep: 'deep', water: 'water', marsh: 'marsh', sand: 'sand', desert: 'desert', grass: 'grass', scrub: 'scrub',
      forest: 'forest', rock: 'rock', snow: 'snow',
    };

    const heights = new Float32Array(n * n);
    const types = new Uint8Array(n * n);
    const wet = new Uint8Array(n * n);
    const most = new Float32Array(n * n).fill(s.depth);
    const plot = Math.max(4, s.plot);
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        const wx = x * step - half, wz = z * step - half;
        const si = clamp(Math.floor(((wx + half) / unit) * map.res), 0, map.w - 1);
        const sj = clamp(Math.floor(((wz + half) / unit) * map.res), 0, map.h - 1);
        const k = sj * map.w + si;
        let type = G[ARTGEN[TERRAINS[map.terrain[k]!]!] ?? 'grass'];
        type = swap.get(type) ?? type;
        // 2. Farmland: rows of fields of differing lengths, each a field, a meadow or left as it was.
        if (type === G.grass && s.farmland > 0) {
          const row = Math.floor(wz / plot);
          const len = plot * (1 + hash2(seed + 11, row, 0) * 1.4);
          const col = Math.floor((wx + hash2(seed + 12, row, 1) * len) / len);
          const h = hash2(seed + 13, col, row);
          if (h < s.farmland * 0.55) type = G.field;
          else if (h < s.farmland) type = G.meadow;
        }
        types[i] = type;
        if (WET.has(type)) wet[i] = 1;
        heights[i] = map.elevation[k]! * s.height + fbm(seed + 3, wx / 9, wz / 9, 2, 0.5) * s.noise;
      }
    }

    // 3. The level's own ground: hills and ridges, painted grounds, rivers and fords.
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        const wx = x * step - half, wz = z * step - half;
        let h = 0;
        for (const hill of s.hills) {
          const dx = wx - hill.x, dz = wz - hill.z;
          h += hill.height * profile(Math.sqrt(dx * dx + dz * dz), hill.radius, hill.flat);
        }
        for (const r of s.ridges) {
          h += r.height * profile(segmentDistance(wx, wz, r.x1, r.z1, r.x2, r.z2), r.width, r.flat);
        }
        heights[i] = heights[i]! + h;
        for (const p of s.paints) {
          const dx = wx - p.x, dz = wz - p.z;
          // A ragged edge, so a painted lake or bog is not a perfect circle.
          const edge = p.radius * (0.8 + 0.4 * fbm(seed + 21, wx / 14, wz / 14, 2, 0.5));
          if (dx * dx + dz * dz > edge * edge) continue;
          types[i] = G[p.ground];
          wet[i] = WET.has(G[p.ground]) ? 1 : 0;
          if (wet[i] === 1 && p.depth > 0) most[i] = p.depth;
        }
        for (const r of s.streams) {
          if (r.points.length === 0) continue;
          // The banks wander a little either side of the line drawn.
          const w = r.width / 2 * (0.85 + 0.3 * fbm(seed + 31, wx / 18, wz / 18, 2, 0.5));
          if (lineDistance(wx, wz, r.points) > w) continue;
          types[i] = r.depth >= 1.2 ? G.deep : G.water;
          wet[i] = 1;
          most[i] = Math.min(most[i]!, r.depth);
        }
      }
    }

    // 4. Water: the land falls to the shore over `valley` metres, and the bed slopes down from it.
    const toWater = distanceField(wet, n, step, false);
    const toLand = distanceField(wet, n, step, true);
    for (let i = 0; i < n * n; i++) {
      if (wet[i] === 1) {
        heights[i] = -Math.min(most[i]!, 0.15 + toLand[i]! * s.shelf);
      } else if (s.valley > 0 && toWater[i]! < s.valley) {
        const k = smooth(toWater[i]! / s.valley);
        heights[i] = BANK + (heights[i]! - BANK) * k;
      }
    }
    // Shallow water near the shore is wadeable; the middle of a wide river or lake is deep.
    for (let i = 0; i < n * n; i++) {
      if (wet[i] !== 1) continue;
      types[i] = -heights[i]! >= 1.2 ? G.deep : G.water;
    }
    for (const f of s.fords) {
      for (let z = 0; z < n; z++) {
        for (let x = 0; x < n; x++) {
          const i = z * n + x;
          const dx = x * step - half - f.x, dz = z * step - half - f.z;
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d > f.radius) continue;
          if (wet[i] === 1) {
            heights[i] = Math.max(heights[i]!, -f.depth);
            types[i] = G.ford;
          } else {
            // The banks come down to the ford, so men can walk into it.
            heights[i] = heights[i]! + (BANK - heights[i]!) * smooth(1 - d / f.radius) * 0.8;
          }
        }
      }
    }
    // A frozen lake is a flat sheet at the waterline.
    for (let i = 0; i < n * n; i++) if (types[i] === G.ice) heights[i] = 0;

    // 5. Roads over the land, fords where they cross water; then rock where the ground is too steep to stand on.
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        const wx = x * step - half, wz = z * step - half;
        for (const r of s.roads) {
          if (r.points.length === 0 || lineDistance(wx, wz, r.points) > r.width / 2) continue;
          if (wet[i] === 1) {
            heights[i] = Math.max(heights[i]!, -0.35);
            types[i] = G.ford;
          } else if (types[i] !== G.ice) {
            types[i] = G.road;
          }
        }
      }
    }
    if (s.cliff > 0) {
      const steep = new Uint8Array(n * n);
      for (let z = 1; z < n - 1; z++) {
        for (let x = 1; x < n - 1; x++) {
          const i = z * n + x;
          if (wet[i] === 1 || types[i] === G.road) continue;
          const gx = (heights[i + 1]! - heights[i - 1]!) / (2 * step);
          const gz = (heights[i + n]! - heights[i - n]!) / (2 * step);
          if (gx * gx + gz * gz > s.cliff * s.cliff) steep[i] = 1;
        }
      }
      for (let i = 0; i < n * n; i++) if (steep[i] === 1 && types[i] !== G.snow) types[i] = G.rock;
    }

    // The lowest point is 0, as the engine's terrain has it; the water's surface moves with it.
    let lo = Infinity;
    for (const h of heights) lo = Math.min(lo, h);
    for (let i = 0; i < heights.length; i++) heights[i] = heights[i]! - lo;
    return { cells, size: s.size, heights, types, water: -lo };
  },
  place(world, result, s, ctx) {
    world.spawn(Transform.with({ position: s.at.clone() }), Origin.with({ spawn: -1, seed: ctx.seed }),
      Battleground.with({ key: ctx.key, size: result.size, cells: result.cells, biome: s.biome }));
  },
  publish(world, result, s, ctx) {
    // As the engine's terrain does: forget grounds of levels gone, then add this one.
    const grounds = world.resource(Grounds);
    const store = world.resource(Generated);
    for (const key of [...grounds.keys()]) if (!store.has(key)) grounds.delete(key);
    grounds.set(ctx.key, { at: new Vector3().copy(s.at), result });
  },
});

/** The battlefield under a world point, and the nearest corner of its grid; undefined off every battlefield. */
function cornerAt(world: World, x: number, z: number): { r: BattlefieldResult; at: Vector3; i: number } | undefined {
  const store = world.resource(Generated);
  for (const [key, g] of world.resource(Grounds)) {
    const r = g.result as Partial<BattlefieldResult> & TerrainResult;
    if (r.types === undefined || !store.has(key)) continue;
    const step = r.size / r.cells;
    const fx = (x - g.at.x + r.size / 2) / step, fz = (z - g.at.z + r.size / 2) / step;
    if (fx < 0 || fz < 0 || fx > r.cells || fz > r.cells) continue;
    const i = Math.round(fz) * (r.cells + 1) + Math.round(fx);
    return { r: r as BattlefieldResult, at: g.at, i };
  }
  return undefined;
}

/** The ground at a world point: one of GROUND_TYPES, or '' off every battlefield. */
export function groundTypeAt(world: World, x: number, z: number): GroundTypeId | '' {
  const c = cornerAt(world, x, z);
  return c === undefined ? '' : GROUND_TYPES[c.r.types[c.i]!] ?? '';
}

/** Metres of water over the ground at a world point: a ford's or the water's depth; 0 on dry land, ice and off every battlefield. */
export function waterDepthAt(world: World, x: number, z: number): number {
  const c = cornerAt(world, x, z);
  if (c === undefined || !WET.has(c.r.types[c.i]!)) return 0;
  const bed = sampleTerrain(c.r, x - c.at.x, z - c.at.z) ?? c.r.water;
  return Math.max(0, c.r.water - bed);
}

/** The height of the water's surface in world terms on the battlefield under a point, or undefined off it. */
export function waterLevelAt(world: World, x: number, z: number): number | undefined {
  const c = cornerAt(world, x, z);
  return c === undefined ? undefined : c.at.y + c.r.water;
}

/** What open ground does: the `ground` record's defaults, for '' and ids with no record. */
const OPEN_GROUND = { name: '', color: 0x6a9a43, slow: 1, cover: 1, horse: 1, wheels: 1, hides: false };

/** The `ground` record of a ground type (content/grounds.kdl), or open ground's numbers for '' or an unknown id. */
export function groundKindOf(world: World, id: string): typeof OPEN_GROUND {
  const { content } = contentOf(world);
  return id !== '' && content.has(GroundType, id) ? content.get(GroundType, id) : OPEN_GROUND;
}
