// Drawing a battlefield: the ground as flat-shaded low-poly facets, each coloured by its ground type (the `ground`
// records, with the level's biome tints), lighter on high ground; and the water as a sheet at its surface, shading
// from the shallow colour to the deep one, that moves a little. Where two grounds meet, the facets are cut along a line
// between them, so a road or a wood has a clean edge and not the grid's teeth. Beyond the field's edge the land goes on:
// the same ground again, mirrored, so that heights, roads and rivers meet at the seam. Reads the world only.

import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, type IUniform, Mesh, MeshLambertMaterial, MeshPhongMaterial, Object3D,
} from 'three';
import { fbm, hash2 } from 'display-engine/procgen/gen';
import { Generated, type Content } from 'display-engine/content';
import { type ClientPlugin, type ViewType } from 'display-engine/render';
import { Battleground, GROUND_TYPES, type BattlefieldResult } from '../sim/terrain.ts';
import { Biome, GroundType } from '../sim/kinds.ts';
import { dressing } from './dressing.ts';

const WATERY = GROUND_TYPES.map((id) => id === 'ford' || id === 'water' || id === 'deep');
/** Metres across of the broad lighter and darker patches. */
const PATCH = 26;
/** The land beyond the field, in shade against the field itself. */
const BEYOND = 0.8;

/** The colour of each ground type on a biome's maps. */
export function palette(content: Content, biome: string): Color[] {
  const b = content.has(Biome, biome) ? content.get(Biome, biome) : undefined;
  return GROUND_TYPES.map((id) => {
    const tint = b?.tints.find((x) => x.ground === id);
    if (tint !== undefined) return new Color(tint.color);
    return new Color(content.has(GroundType, id) ? content.get(GroundType, id).color : 0xff00ff);
  });
}

/** How much of the ground round corner `i` is of type `t`, from 0 to 1: near corners count for more. */
function share(r: BattlefieldResult, i: number, t: number): number {
  const n = r.cells + 1, x = i % n, z = (i - x) / n;
  let sum = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = Math.max(0, Math.min(n - 1, x + dx)), cz = Math.max(0, Math.min(n - 1, z + dz));
      if (r.types[cz * n + cx] === t) sum += (2 - Math.abs(dx)) * (2 - Math.abs(dz));
    }
  }
  return sum / 16;
}

/** How much of the ground round corner `i` is under water (or, for `wet` false, dry), from 0 to 1. */
function wetShare(r: BattlefieldResult, i: number, wet: boolean): number {
  let under = 0;
  for (let t = 0; t < WATERY.length; t++) if (WATERY[t]) under += share(r, i, t);
  return wet ? under : 1 - under;
}

/** A corner of a facet: where it is on the grid, in cells, and its height. */
type Corner = readonly [x: number, z: number, h: number];

/** The ground's facets, with unshared corners so each is shaded flat. */
function groundGeometry(r: BattlefieldResult, colors: Color[], lift: number, speckle: number, patches: number): BufferGeometry {
  const n = r.cells + 1, step = r.size / r.cells, half = r.size / 2;
  let top = 0;
  for (const h of r.heights) top = Math.max(top, h);
  const span = Math.max(1, top - r.water);
  const pos: number[] = [], col: number[] = [];
  const c = new Color();
  let id = 0;

  const facet = (a: Corner, b: Corner, d: Corner, t: number): void => {
    const h = (a[2] + b[2] + d[2]) / 3;
    const up = Math.max(0, Math.min(1, (h - r.water) / span));
    const broad = fbm(17, ((a[0] + b[0] + d[0]) / 3) * step / PATCH, ((a[1] + b[1] + d[1]) / 3) * step / PATCH, 2, 0.5) - 0.5;
    c.copy(colors[t]!).offsetHSL(0, 0, up * lift + (hash2(7, id, t) - 0.5) * speckle + broad * 2 * patches);
    for (const p of [a, b, d]) {
      pos.push(p[0] * step - half, p[2], p[1] * step - half);
      col.push(c.r, c.g, c.b);
    }
  };

  /**
   * Where, on the grid's edge from corner `i` to corner `j`, their two grounds meet. A shore is drawn at the water's own
   * height there, so that the bank comes out of the water along that line: the bed beside it is a little higher than
   * the one men wade on, under water where it does not show.
   */
  const meet = (i: number, j: number, ti: number, tj: number): Corner => {
    const wi = WATERY[ti]!, wj = WATERY[tj]!;
    const shore = wi !== wj;
    const mine = shore ? 2 * wetShare(r, i, wi) - 1 : share(r, i, ti) - share(r, i, tj);
    const theirs = shore ? 2 * wetShare(r, j, wj) - 1 : share(r, j, tj) - share(r, j, ti);
    const a = Math.max(0.06, mine), b = Math.max(0.06, theirs);
    const c = between(i, j, Math.max(0.1, Math.min(0.9, a / (a + b))));
    return shore ? [c[0], c[1], r.water + 0.04] : c;
  };
  const at = (i: number): Corner => { const x = i % n; return [x, (i - x) / n, r.heights[i]!]; };
  const between = (i: number, j: number, k: number): Corner => {
    const a = at(i), b = at(j);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };

  /** One half of a cell. On dry land the cuts lie in its plane, so the ground drawn is the ground men stand on. */
  const triangle = (i: number, j: number, k: number): void => {
    id++;
    const ti = r.types[i]!, tj = r.types[j]!, tk = r.types[k]!;
    if (ti === tj && tj === tk) { facet(at(i), at(j), at(k), ti); return; }
    // Two alike and one apart: cut off the odd corner. Turned so that the odd one comes first.
    if (tj === tk) apart(i, j, k, ti, tj);
    else if (ti === tk) apart(j, k, i, tj, tk);
    else if (ti === tj) apart(k, i, j, tk, ti);
    else {
      const ij = meet(i, j, ti, tj), jk = meet(j, k, tj, tk), ki = meet(k, i, tk, ti);
      const mid: Corner = [(ij[0] + jk[0] + ki[0]) / 3, (ij[1] + jk[1] + ki[1]) / 3, (ij[2] + jk[2] + ki[2]) / 3];
      facet(at(i), ij, mid, ti); facet(at(i), mid, ki, ti);
      facet(at(j), jk, mid, tj); facet(at(j), mid, ij, tj);
      facet(at(k), ki, mid, tk); facet(at(k), mid, jk, tk);
    }
  };
  const apart = (odd: number, j: number, k: number, to: number, t: number): void => {
    const a = meet(odd, j, to, t), b = meet(odd, k, to, t);
    facet(at(odd), a, b, to);
    facet(a, at(j), at(k), t);
    facet(a, at(k), b, t);
  };

  for (let z = 0; z < r.cells; z++) {
    for (let x = 0; x < r.cells; x++) {
      const p00 = z * n + x, p10 = p00 + 1, p01 = p00 + n, p11 = p01 + 1;
      // Split from (x1, z0) to (x0, z1), as the engine's heightfield is.
      triangle(p00, p01, p10);
      triangle(p10, p01, p11);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** The water: a facet over every cell with a wet corner, at the surface, coloured by the depth below it. */
function waterGeometry(r: BattlefieldResult, shallow: Color, deep: Color): BufferGeometry | undefined {
  const n = r.cells + 1, step = r.size / r.cells, half = r.size / 2;
  const wet = (i: number): boolean => WATERY[r.types[i]!]!;
  const pos: number[] = [], col: number[] = [];
  const c = new Color();
  const foam = shallow.clone().lerp(new Color(0xffffff), 0.2);
  for (let z = 0; z < r.cells; z++) {
    for (let x = 0; x < r.cells; x++) {
      const p00 = z * n + x, p10 = p00 + 1, p01 = p00 + n, p11 = p01 + 1;
      if (!wet(p00) && !wet(p10) && !wet(p01) && !wet(p11)) continue;
      for (const [cx, cz, i] of [[x, z, p00], [x, z + 1, p01], [x + 1, z, p10], [x + 1, z, p10], [x, z + 1, p01], [x + 1, z + 1, p11]] as const) {
        pos.push(cx * step - half, r.water + 0.02, cz * step - half);
        const depth = r.water - r.heights[i]!;
        // Pale where it laps the bank.
        if (depth <= 0) c.copy(foam); else c.copy(shallow).lerp(deep, Math.min(1, depth / 1.6));
        col.push(c.r, c.g, c.b);
      }
    }
  }
  if (pos.length === 0) return undefined;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Slow, low waves, a few centimetres high: enough that the facets catch the light in turn. */
function wave(material: MeshPhongMaterial, time: IUniform<number>): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uTime'] = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y += 0.035 * sin(position.x * 0.9 + uTime * 1.1) + 0.035 * sin(position.z * 1.3 - uTime * 0.8 + position.x * 0.4);`);
  };
}

export const battlegroundView: ViewType = {
  name: 'battleground',
  needs: [Battleground],
  create(ctx, e) {
    const data = ctx.world.get(e, Battleground)!;
    const result = ctx.world.resource(Generated).get(data.key) as BattlefieldResult | undefined;
    const object = new Object3D();
    object.name = 'battleground';
    if (result?.types === undefined) {
      ctx.warn(`battleground:${data.key}`, `battlefield ${data.key} has no ground in the results store, so it is not drawn`);
      return { object, dispose() {} };
    }
    if (!ctx.content.has(Biome, data.biome)) ctx.warn(`biome:${data.biome}`, `no biome "${data.biome}": the grounds' own colours are used`);
    const biome = ctx.content.has(Biome, data.biome) ? ctx.content.get(Biome, data.biome) : undefined;
    const colors = palette(ctx.content, data.biome);
    const geometry = groundGeometry(result, colors, biome?.lift ?? 0.12, biome?.speckle ?? 0.06, biome?.patches ?? 0.05);
    const near = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const far = new MeshLambertMaterial({ vertexColors: true, flatShading: true, color: new Color().setScalar(BEYOND) });
    const time: IUniform<number> = { value: 0 };
    const water = waterGeometry(result, new Color(biome?.shallow ?? 0x4f8fa8), new Color(biome?.deep ?? 0x1f4f73));
    const waterMaterial = new MeshPhongMaterial({
      vertexColors: true, transparent: true, opacity: 1 - (biome?.clarity ?? 0.25), shininess: 60, flatShading: true,
      specular: new Color(0x9fb8c8), side: DoubleSide, depthWrite: false,
    });
    wave(waterMaterial, time);
    // The field in the middle, and its mirror images on every side.
    for (let z = -1; z <= 1; z++) {
      for (let x = -1; x <= 1; x++) {
        const field = x === 0 && z === 0;
        const mesh = new Mesh(geometry, field ? near : far);
        mesh.receiveShadow = field;
        const parts: Mesh[] = [mesh];
        if (water !== undefined) {
          const sheet = new Mesh(water, waterMaterial);
          sheet.renderOrder = 1;
          parts.push(sheet);
        }
        for (const part of parts) {
          part.position.set(x * result.size, 0, z * result.size);
          part.scale.set(x === 0 ? 1 : -1, 1, z === 0 ? 1 : -1);
          object.add(part);
        }
      }
    }
    const plants = dressing(ctx.content, result, colors, biome?.woods ?? 'crown', new Color(biome?.woodsColor ?? 0x44803a).multiplyScalar(BEYOND));
    object.add(plants.object);
    return {
      object,
      update(_ctx, _e, frame) {
        const still = document.querySelector('.de-reduced-motion') !== null;
        if (!still) time.value = (frame.tick + frame.alpha) * frame.dt;
        plants.update(frame.camera, time.value);
      },
      dispose() {
        geometry.dispose();
        near.dispose();
        far.dispose();
        water?.dispose();
        waterMaterial.dispose();
        plants.dispose();
      },
    };
  },
};

/** The page's part: the battlefield view. */
export const battlegroundPlugin: ClientPlugin = { name: 'battleground', views: [battlegroundView] };
