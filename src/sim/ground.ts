// The ground as the battle sees it: where men, horse and guns can go and how fast, what they can see, and what
// shelters them. Built once per map from the level's buildings and walls (`Obstacle`), its woods (`Woodland`), the
// terrain's slopes and water, and the ground types, then asked by the battle system.
//
// Three kinds of mover read it: foot (0), horse (1) and wheels or tracks (2). Each has its own grid of costs, so
// horse go round a wood that foot walk through, and guns keep off slopes that men climb.
//
// Nothing here is saved: it is rebuilt the same way from the level after a restore. Plain arithmetic only.

import { Matrix4 } from 'three';
import { defineResource, Transform, worldTransform, type World } from 'display-engine/core';
import { Shape } from 'display-engine/scene';
import { Grounds } from 'display-engine/procgen/gen';
import { Obstacle, Woodland } from './components.ts';
import { groundY, rulesOf, type RulesData, type UnitData } from './muster.ts';

import { groundKindOf, groundTypeAt, waterDepthAt } from './terrain.ts';

/** Foot, horse, or wheels and tracks. */
export type Mobility = 0 | 1 | 2;

export const mobilityOf = (u: UnitData): Mobility => (u.vehicle ? 2 : u.cavalry ? 1 : 0);

/** A building's wall or a field wall, as a box on the ground: middle, unit axes, half lengths and the top's height. */
export interface Box {
  x: number; z: number;
  ux: number; uz: number; hu: number;
  vx: number; vz: number; hv: number;
  top: number;
  /** Low enough to see and shoot over: it shelters men behind it instead of hiding them. */
  low: boolean;
  /** The share of shots that still hit a man sheltering behind it. */
  cover: number;
}

interface Wood { x: number; z: number; r2: number; cover: number; slow: number; hides: boolean }

/** What the ground at a point does to a mover: the share of its pace it keeps and the share of shots that hit it. */
export interface Footing { slow: number; cover: number }

export class GroundMap {
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly w: number;
  readonly d: number;
  /** Ground height at each cell's middle. */
  readonly height: Float32Array;
  /** Cost to enter a cell for each mobility, as a multiple of its length: 0 where it cannot go. */
  readonly cost: [Float32Array, Float32Array, Float32Array];
  /** Where each mobility cannot stand at all: deep water and cliffs (not buildings, which are exact boxes). */
  readonly barred: [Uint8Array, Uint8Array, Uint8Array];
  /** Cells inside woods that hide what is in them. */
  readonly hides: Uint8Array;
  /** Pace kept and cover given by each cell's ground type and water, before woods. */
  readonly slow: [Float32Array, Float32Array, Float32Array];
  readonly cover: Float32Array;
  readonly boxes: Box[] = [];
  /** The boxes that touch each cell, by index into `boxes`. */
  readonly boxCells: (number[] | undefined)[];
  readonly woods: Wood[] = [];
  // A* scratch, reused by every search.
  #g: Float32Array;
  #seen: Uint32Array;
  #from: Int32Array;
  #stamp = 0;
  #heap: Int32Array;
  #heapF: Float32Array;
  #boxStamp: Uint32Array = new Uint32Array(0);
  #boxMark = 0;

  constructor(x0: number, z0: number, cell: number, w: number, d: number) {
    this.x0 = x0; this.z0 = z0; this.cell = cell; this.w = w; this.d = d;
    const n = w * d;
    this.height = new Float32Array(n);
    this.cost = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    this.barred = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    this.slow = [new Float32Array(n).fill(1), new Float32Array(n).fill(1), new Float32Array(n).fill(1)];
    this.cover = new Float32Array(n).fill(1);
    this.hides = new Uint8Array(n);
    this.boxCells = new Array<number[] | undefined>(n);
    this.#g = new Float32Array(n);
    this.#seen = new Uint32Array(n);
    this.#from = new Int32Array(n);
    this.#heap = new Int32Array(n * 2 + 8);
    this.#heapF = new Float32Array(n * 2 + 8);
  }

  cellAt(x: number, z: number): number {
    const cx = Math.floor((x - this.x0) / this.cell), cz = Math.floor((z - this.z0) / this.cell);
    return cx < 0 || cz < 0 || cx >= this.w || cz >= this.d ? -1 : cz * this.w + cx;
  }
  centerX(i: number): number { return this.x0 + ((i % this.w) + 0.5) * this.cell; }
  centerZ(i: number): number { return this.z0 + (Math.floor(i / this.w) + 0.5) * this.cell; }

  /** Ground height at a point from the cell heights, smoothly between cell middles. */
  heightAt(x: number, z: number): number {
    const fx = (x - this.x0) / this.cell - 0.5, fz = (z - this.z0) / this.cell - 0.5;
    const cx = clampInt(Math.floor(fx), 0, this.w - 2), cz = clampInt(Math.floor(fz), 0, this.d - 2);
    const tx = clamp01(fx - cx), tz = clamp01(fz - cz);
    const i = cz * this.w + cx;
    const a = this.height[i]!, b = this.height[i + 1]!, c = this.height[i + this.w]!, e = this.height[i + this.w + 1]!;
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
  }

  /** True where the pathfinder lets a mover of `m` go: not in or right beside a building, water or cliff. */
  open(m: Mobility, x: number, z: number): boolean {
    const i = this.cellAt(x, z);
    return i < 0 || this.cost[m][i]! > 0;
  }

  /** True where a mover of `m` may stand, as far as water and cliffs go. Off the map is open. */
  standable(m: Mobility, x: number, z: number): boolean {
    const i = this.cellAt(x, z);
    return i < 0 || this.barred[m][i] === 0;
  }

  /** The pace kept and cover given at a point by its ground type, water and woods. */
  footing(m: Mobility, x: number, z: number, out: Footing): Footing {
    const i = this.cellAt(x, z);
    out.slow = i < 0 ? 1 : this.slow[m][i]!;
    out.cover = i < 0 ? 1 : this.cover[i]!;
    for (const w of this.woods) {
      const dx = x - w.x, dz = z - w.z;
      if (dx * dx + dz * dz > w.r2) continue;
      // A wood stands on forest ground: the harder of the two counts, not both.
      out.slow = Math.min(out.slow, woodSlow(m, w.slow));
      out.cover = Math.min(out.cover, w.cover);
      break;
    }
    return out;
  }

  /**
   * True when a mover of `m` can walk straight from a to b: every cell the line crosses can be entered. The cells
   * the line starts and ends in are not asked, so a man pressed against a wall can still walk away from it.
   */
  clearLine(m: Mobility, ax: number, az: number, bx: number, bz: number): boolean {
    const cost = this.cost[m];
    const first = this.cellAt(ax, az), last = this.cellAt(bx, bz);
    const len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
    const steps = Math.ceil(len / (this.cell * 0.5));
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const i = this.cellAt(ax + (bx - ax) * t, az + (bz - az) * t);
      if (i < 0 || i === first || i === last) continue;
      if (cost[i] === 0) return false;
    }
    return true;
  }

  /**
   * The next point to walk to on the cheapest way from a to b for a mover of `m`, pulled as far along the way as the
   * mover can walk straight, written into `out`. When b cannot be reached, the way leads to the reachable cell
   * nearest it. `budget` caps the cells searched, for short detours round one building. Returns false when no step
   * helps (already there, or boxed in).
   */
  nextStep(m: Mobility, ax: number, az: number, bx: number, bz: number, out: { x: number; z: number }, budget = 1e9): boolean {
    const start = this.cellAt(ax, az);
    let goal = this.cellAt(bx, bz);
    if (start < 0 || goal < 0) { out.x = bx; out.z = bz; return true; }
    if (start === goal) { out.x = bx; out.z = bz; return true; }
    const cost = this.cost[m];
    // Starting inside a building or on ground it cannot cross: first, out to the nearest ground it can.
    if (cost[start] === 0) {
      const open = this.nearestOpen(m, start, 6);
      if (open < 0) return false;
      out.x = this.centerX(open); out.z = this.centerZ(open);
      return true;
    }
    if (cost[goal] === 0) goal = this.nearestOpen(m, goal, 6);
    if (goal < 0) return false;
    const stamp = ++this.#stamp;
    const g = this.#g, seen = this.#seen, from = this.#from;
    const gx = goal % this.w, gz = Math.floor(goal / this.w);
    const h = (i: number): number => {
      const dx = Math.abs((i % this.w) - gx), dz = Math.abs(Math.floor(i / this.w) - gz);
      return (Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz)) * this.cell;
    };
    let size = 0;
    const heap = this.#heap, hf = this.#heapF;
    const push = (i: number, f: number): void => {
      let k = size++;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (hf[p]! <= f) break;
        heap[k] = heap[p]!; hf[k] = hf[p]!; k = p;
      }
      heap[k] = i; hf[k] = f;
    };
    const pop = (): number => {
      const top = heap[0]!;
      const li = heap[--size]!, lf = hf[size]!;
      let k = 0;
      for (;;) {
        let c = k * 2 + 1;
        if (c >= size) break;
        if (c + 1 < size && hf[c + 1]! < hf[c]!) c++;
        if (hf[c]! >= lf) break;
        heap[k] = heap[c]!; hf[k] = hf[c]!; k = c;
      }
      heap[k] = li; hf[k] = lf;
      return top;
    };
    seen[start] = stamp; g[start] = 0; from[start] = -1;
    push(start, h(start));
    let best = start, bestH = h(start), found = false, searched = 0;
    // A cell is closed once taken from the heap: its g is then stored negated, less one.
    while (size > 0 && searched < budget && size < heap.length - 8) {
      const i = pop();
      if (g[i]! < 0) continue;
      const gi = g[i]!;
      if (i === goal) { found = true; best = i; break; }
      const hi = h(i);
      if (hi < bestH) { bestH = hi; best = i; }
      g[i] = -1 - gi;
      searched++;
      const cx = i % this.w, cz = Math.floor(i / this.w);
      for (let dir = 0; dir < 8; dir++) {
        const nx = cx + DX[dir]!, nz = cz + DZ[dir]!;
        if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.d) continue;
        const j = nz * this.w + nx;
        const cj = cost[j]!;
        if (cj === 0) continue;
        const diag = dir >= 4;
        if (diag && (cost[cz * this.w + nx] === 0 || cost[nz * this.w + cx] === 0)) continue;
        const ng = gi + (diag ? 1.41421356 : 1) * this.cell * cj;
        if (seen[j] === stamp && (g[j]! < 0 || g[j]! <= ng)) continue;
        seen[j] = stamp; g[j] = ng; from[j] = i;
        push(j, ng + h(j));
      }
    }
    if (best === start) return false;
    // Walk back to the first cell, then pull tight: the farthest cell along the way that can be walked to straight.
    const chain: number[] = [];
    for (let i = best; i !== -1; i = from[i]!) chain.push(i);
    chain.reverse();
    let pick = chain.length - 1;
    const endX = found ? bx : this.centerX(best), endZ = found ? bz : this.centerZ(best);
    if (!this.clearLine(m, ax, az, endX, endZ)) {
      for (pick = chain.length - 2; pick > 1; pick--) {
        if (this.clearLine(m, ax, az, this.centerX(chain[pick]!), this.centerZ(chain[pick]!))) break;
      }
      pick = Math.max(1, pick);
      out.x = this.centerX(chain[pick]!); out.z = this.centerZ(chain[pick]!);
      return true;
    }
    out.x = endX; out.z = endZ;
    return true;
  }

  /** The nearest cell to `i` that `m` can enter, within `rings` rings, or -1. */
  nearestOpen(m: Mobility, i: number, rings: number): number {
    const cost = this.cost[m];
    const cx = i % this.w, cz = Math.floor(i / this.w);
    for (let r = 1; r <= rings; r++) {
      let best = -1, bestD = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = cx + dx, z = cz + dz;
          if (x < 0 || z < 0 || x >= this.w || z >= this.d) continue;
          const j = z * this.w + x;
          const d = dx * dx + dz * dz;
          if (cost[j]! > 0 && d < bestD) { bestD = d; best = j; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** Calls `fn` once for each box touching any cell the segment from a to b crosses. */
  boxesAlong(ax: number, az: number, bx: number, bz: number, fn: (b: Box) => boolean | void): void {
    if (this.boxes.length === 0) return;
    if (this.#boxStamp.length !== this.boxes.length) this.#boxStamp = new Uint32Array(this.boxes.length);
    const mark = ++this.#boxMark;
    const len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
    const steps = Math.max(1, Math.ceil(len / (this.cell * 0.5)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const i = this.cellAt(ax + (bx - ax) * t, az + (bz - az) * t);
      if (i < 0) continue;
      const list = this.boxCells[i];
      if (list === undefined) continue;
      for (const n of list) {
        if (this.#boxStamp[n] === mark) continue;
        this.#boxStamp[n] = mark;
        if (fn(this.boxes[n]!) === true) return;
      }
    }
  }

  /** The boxes near a point, within `r` metres, each once. */
  boxesNear(x: number, z: number, r: number, fn: (b: Box) => void): void {
    if (this.boxes.length === 0) return;
    if (this.#boxStamp.length !== this.boxes.length) this.#boxStamp = new Uint32Array(this.boxes.length);
    const mark = ++this.#boxMark;
    const c0 = Math.floor((x - r - this.x0) / this.cell), c1 = Math.floor((x + r - this.x0) / this.cell);
    const r0 = Math.floor((z - r - this.z0) / this.cell), r1 = Math.floor((z + r - this.z0) / this.cell);
    for (let cz = Math.max(0, r0); cz <= Math.min(this.d - 1, r1); cz++) {
      for (let cx = Math.max(0, c0); cx <= Math.min(this.w - 1, c1); cx++) {
        const list = this.boxCells[cz * this.w + cx];
        if (list === undefined) continue;
        for (const n of list) {
          if (this.#boxStamp[n] === mark) continue;
          this.#boxStamp[n] = mark;
          fn(this.boxes[n]!);
        }
      }
    }
  }
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1] as const;
const DZ = [0, 0, 1, -1, 1, -1, 1, -1] as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clampInt = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Woods are harder going for horse, and guns keep most of their pace on the rides through them. */
export function woodSlow(m: Mobility, slow: number): number {
  if (slow >= 1) return slow;
  return m === 1 ? slow * 0.75 : m === 2 ? Math.max(slow, 0.8) : slow;
}

/** Rebuilt for each map, never saved. */
export const GroundCache = defineResource('GroundCache', () => ({ map: undefined as GroundMap | undefined, terrain: undefined as unknown }));

/** Forget the ground, so the next ask rebuilds it: on a new level, and when a battle begins. */
export function forgetGround(world: World): void {
  world.resource(GroundCache).map = undefined;
}

/** The ground of the map now loaded, built on first ask. */
export function groundOf(world: World): GroundMap {
  const cache = world.resource(GroundCache);
  // In the browser the terrain is made in a worker and arrives a few frames after the level: build again when it does.
  const terrain = terrainOf(world);
  if (cache.map === undefined || cache.terrain !== terrain) {
    cache.map = buildGround(world, rulesOf(world));
    cache.terrain = terrain;
  }
  return cache.map;
}

/** The terrain the heights come from now, or undefined before it is made. */
function terrainOf(world: World): unknown {
  for (const g of world.resource(Grounds).values()) return g.result;
  return undefined;
}

const m4 = new Matrix4();

function buildGround(world: World, rules: RulesData): GroundMap {
  const cell = rules.cell;
  const margin = 10;
  const w = Math.ceil((rules.half * 2 + margin * 2) / cell);
  const d = Math.ceil((rules.depth * 2 + margin * 2) / cell);
  const map = new GroundMap(-rules.half - margin, -rules.depth - margin, cell, w, d);
  const n = w * d;

  // Heights first: slopes come from them.
  for (let i = 0; i < n; i++) map.height[i] = groundY(world, map.centerX(i), map.centerZ(i));

  // Ground types and water.
  const kinds = new Map<string, ReturnType<typeof groundKindOf>>();
  for (let i = 0; i < n; i++) {
    const x = map.centerX(i), z = map.centerZ(i);
    const type = groundTypeAt(world, x, z);
    let k = kinds.get(type);
    if (k === undefined) kinds.set(type, (k = groundKindOf(world, type)));
    const depth = waterDepthAt(world, x, z);
    // A river bank can fall steeply inside one cell, so the deepest of its middle, corners and edges decides
    // whether it is barred: a cell judged by its middle alone let men stand in water over their heads.
    let deepest = depth;
    for (let k = 0; k < 8; k++) deepest = Math.max(deepest, waterDepthAt(world, x + DX[k]! * cell * 0.5, z + DZ[k]! * cell * 0.5));
    let foot = k.slow, horse = k.slow * k.horse, wheels = k.slow * k.wheels;
    if (depth > 0) {
      // Wading slows everyone; deeper than a man can wade, no one crosses; guns need shallower water still.
      const wade = 1 - Math.min(0.6, depth / rules.fordDepth * 0.6);
      foot = Math.min(foot, wade); horse = Math.min(horse, wade * 1.15); wheels = Math.min(wheels, wade * 0.8);
    }
    if (deepest > rules.fordDepth) { map.barred[0][i] = 1; map.barred[1][i] = 1; map.barred[2][i] = 1; }
    if (deepest > rules.fordDepth * 0.75) map.barred[2][i] = 1;
    map.slow[0][i] = foot; map.slow[1][i] = Math.min(1.2, horse); map.slow[2][i] = Math.min(1.2, wheels);
    // Ground no one of a kind can move on at all (deep water; water for guns) bars it.
    for (let m = 0; m < 3; m++) if (map.slow[m]![i]! <= 0) map.barred[m]![i] = 1;
    map.cover[i] = k.cover;
    if (k.hides) map.hides[i] = 1;
  }

  // Slopes: cliffs bar everyone, steep slopes bar horse and guns, and every slope costs something to cross.
  const slope = new Float32Array(n);
  for (let cz = 0; cz < d; cz++) {
    for (let cx = 0; cx < w; cx++) {
      const i = cz * w + cx, h = map.height[i]!;
      let most = 0;
      if (cx > 0) most = Math.max(most, Math.abs(map.height[i - 1]! - h));
      if (cx < w - 1) most = Math.max(most, Math.abs(map.height[i + 1]! - h));
      if (cz > 0) most = Math.max(most, Math.abs(map.height[i - w]! - h));
      if (cz < d - 1) most = Math.max(most, Math.abs(map.height[i + w]! - h));
      const g = most / cell;
      slope[i] = g;
      if (g > rules.cliff) { map.barred[0][i] = 1; map.barred[1][i] = 1; map.barred[2][i] = 1; }
      else if (g > rules.steep) { map.barred[1][i] = 1; map.barred[2][i] = 1; }
    }
  }

  // Woods.
  for (const e of world.query(Woodland, Transform)) {
    const p = world.get(e, Transform)!.position;
    const wd = world.get(e, Woodland)!;
    map.woods.push({ x: p.x, z: p.z, r2: wd.radius * wd.radius, cover: wd.cover, slow: wd.slow, hides: wd.hides });
    if (!wd.hides) continue;
    const r = wd.radius;
    for (let cz = Math.max(0, Math.floor((p.z - r - map.z0) / cell)); cz <= Math.min(d - 1, Math.floor((p.z + r - map.z0) / cell)); cz++) {
      for (let cx = Math.max(0, Math.floor((p.x - r - map.x0) / cell)); cx <= Math.min(w - 1, Math.floor((p.x + r - map.x0) / cell)); cx++) {
        const i = cz * w + cx;
        const dx = map.centerX(i) - p.x, dz = map.centerZ(i) - p.z;
        if (dx * dx + dz * dz <= r * r) map.hides[i] = 1;
      }
    }
  }

  // Buildings and walls: exact boxes for bodies and shots, and the cells they touch closed to the pathfinder.
  const blocked = new Uint8Array(n);
  for (const e of world.query(Obstacle, Shape)) {
    const shape = world.get(e, Shape)!;
    if (shape.kind !== 'box') continue;
    const ob = world.get(e, Obstacle)!;
    worldTransform(world, e, m4);
    const el = m4.elements;
    const sx = shape.size.x / 2, sy = shape.size.y, sz = shape.size.z / 2;
    // Columns of the world matrix: the box's x and z axes (with scale), and its origin.
    const axx = el[0]! * sx, axz = el[2]! * sx, azx = el[8]! * sz, azz = el[10]! * sz;
    const ox = el[12]!, oz = el[14]!;
    const hu = Math.sqrt(axx * axx + axz * axz), hv = Math.sqrt(azx * azx + azz * azz);
    if (hu < 1e-6 || hv < 1e-6) continue;
    // Measured from the ground under it, not from where the box stands: in the browser the terrain may arrive after
    // the buildings were set on it.
    const tall = el[5]! * sy;
    const box: Box = {
      x: ox, z: oz, ux: axx / hu, uz: axz / hu, hu, vx: azx / hv, vz: azz / hv, hv,
      top: groundY(world, ox, oz) + tall, low: tall <= rules.sightHeight, cover: ob.cover,
    };
    const index = map.boxes.length;
    map.boxes.push(box);
    // Cells within half a cell of the box, padded, so the pathfinder keeps men clear of the walls.
    const reach = Math.abs(hu * box.ux) + Math.abs(hv * box.vx), reachZ = Math.abs(hu * box.uz) + Math.abs(hv * box.vz);
    const pad = cell * 0.5;
    for (let cz = Math.max(0, Math.floor((oz - reachZ - pad - map.z0) / cell)); cz <= Math.min(d - 1, Math.floor((oz + reachZ + pad - map.z0) / cell)); cz++) {
      for (let cx = Math.max(0, Math.floor((ox - reach - pad - map.x0) / cell)); cx <= Math.min(w - 1, Math.floor((ox + reach + pad - map.x0) / cell)); cx++) {
        const i = cz * w + cx;
        const dx = map.centerX(i) - ox, dz = map.centerZ(i) - oz;
        const u = Math.abs(dx * box.ux + dz * box.uz), v = Math.abs(dx * box.vx + dz * box.vz);
        if (u <= hu + pad + cell * 0.5 && v <= hv + pad + cell * 0.5) {
          (map.boxCells[i] ??= []).push(index);
        }
        if (u <= hu + pad && v <= hv + pad) blocked[i] = 1;
      }
    }
  }

  // The costs the pathfinder reads.
  for (let i = 0; i < n; i++) {
    const climb = 1 + slope[i]! * rules.slopeCost;
    for (let m = 0; m < 3; m++) {
      const mm = m as Mobility;
      if (blocked[i] === 1 || map.barred[mm][i] === 1) { map.cost[mm][i] = 0; continue; }
      let s = map.slow[mm][i]!;
      for (const wd of map.woods) {
        const dx = map.centerX(i) - wd.x, dz = map.centerZ(i) - wd.z;
        if (dx * dx + dz * dz <= wd.r2) { s = Math.min(s, woodSlow(mm, wd.slow)); break; }
      }
      map.cost[mm][i] = climb / Math.max(0.1, s);
    }
  }
  return map;
}

// ---------------------------------------------------------------------------------------------------------------
// Bodies against walls.

/**
 * Pushes a body of `radius` at (x, z) out of every box it overlaps, along the box's nearest face, and writes where
 * it ends up into `out`. Movement along the face is kept, so men slide round a corner instead of stopping.
 */
export function pushOutOfBoxes(map: GroundMap, x: number, z: number, radius: number, out: { x: number; z: number }): void {
  out.x = x; out.z = z;
  map.boxesNear(x, z, radius + 0.5, (b) => {
    const dx = out.x - b.x, dz = out.z - b.z;
    const u = dx * b.ux + dz * b.uz, v = dx * b.vx + dz * b.vz;
    const eu = b.hu + radius - Math.abs(u), ev = b.hv + radius - Math.abs(v);
    if (eu <= 0 || ev <= 0) return;
    // Round the corners: a body near a corner is pushed out from the corner, not along a face.
    const cu = Math.abs(u) - b.hu, cv = Math.abs(v) - b.hv;
    if (cu > 0 && cv > 0) {
      const dist = Math.sqrt(cu * cu + cv * cv);
      if (dist >= radius) return;
      const k = (radius - dist) / Math.max(dist, 1e-6);
      const pu = Math.sign(u) * cu * k, pv = Math.sign(v) * cv * k;
      out.x += b.ux * pu + b.vx * pv; out.z += b.uz * pu + b.vz * pv;
      return;
    }
    if (eu < ev) { const p = Math.sign(u || 1) * eu; out.x += b.ux * p; out.z += b.uz * p; }
    else { const p = Math.sign(v || 1) * ev; out.x += b.vx * p; out.z += b.vz * p; }
  });
}

/** Where the segment from a to b first enters a box, as a share of the way from a (0 to 1), or -1 if it misses. */
function segmentHits(b: Box, ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - b.x, dz = az - b.z;
  const su = dx * b.ux + dz * b.uz, sv = dx * b.vx + dz * b.vz;
  const ex = bx - ax, ez = bz - az;
  const du = ex * b.ux + ez * b.uz, dv = ex * b.vx + ez * b.vz;
  let t0 = 0, t1 = 1;
  for (const [s, dd, h] of [[su, du, b.hu], [sv, dv, b.hv]] as const) {
    if (Math.abs(dd) < 1e-9) { if (Math.abs(s) > h) return -1; continue; }
    let ta = (-h - s) / dd, tb = (h - s) / dd;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return -1;
  }
  return t0;
}

// ---------------------------------------------------------------------------------------------------------------
// Sight and shelter.

/**
 * True when an eye at (ax, ay, az) can see a mark at (bx, by, bz): no rise of the ground, tall building or depth of
 * woods comes between them. Low walls are seen over.
 */
export function canSee(map: GroundMap, rules: RulesData, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const ex = bx - ax, ez = bz - az;
  const len = Math.sqrt(ex * ex + ez * ez);
  if (len < 2) return true;
  const steps = Math.ceil(len / map.cell);
  let wood = 0;
  // Skip the ground right at each end: a man's own hillock or hedge does not blind him.
  const skip = 1.5 / len;
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    if (t < skip || t > 1 - skip) continue;
    const x = ax + ex * t, z = az + ez * t;
    const y = ay + (by - ay) * t;
    if (map.heightAt(x, z) > y) return false;
    const i = map.cellAt(x, z);
    if (i >= 0 && map.hides[i] === 1) {
      wood += len / steps;
      if (wood > rules.woodSight) return false;
    }
  }
  let blocked = false;
  map.boxesAlong(ax, az, bx, bz, (b) => {
    if (b.low) return;
    const t = segmentHits(b, ax, az, bx, bz);
    if (t < 0 || t > 1 - skip / 2) return;
    if (ay + (by - ay) * t < b.top) { blocked = true; return true; }
  });
  return !blocked;
}

/**
 * The shelter a man at b has from a blow or shot coming from a: the cover of a low wall the line crosses within
 * `reach` metres of him, or 1 when nothing shelters him.
 */
export function wallCover(map: GroundMap, ax: number, az: number, bx: number, bz: number, reach: number): number {
  const ex = ax - bx, ez = az - bz;
  const len = Math.sqrt(ex * ex + ez * ez);
  if (len < 1e-6) return 1;
  const k = Math.min(1, reach / len);
  const fx = bx + ex * k, fz = bz + ez * k;
  let cover = 1;
  map.boxesAlong(bx, bz, fx, fz, (b) => {
    if (!b.low) return;
    if (segmentHits(b, bx, bz, fx, fz) >= 0) cover = Math.min(cover, b.cover);
  });
  return cover;
}

/** True when the point lies inside a building or wall, padded by `radius`. */
export function insideBox(map: GroundMap, x: number, z: number, radius: number): boolean {
  let inside = false;
  map.boxesNear(x, z, radius + 0.5, (b) => {
    const dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx * b.ux + dz * b.uz) < b.hu + radius && Math.abs(dx * b.vx + dz * b.vz) < b.hv + radius) inside = true;
  });
  return inside;
}
