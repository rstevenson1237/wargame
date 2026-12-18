// Drawing a battlefield: the ground as flat-shaded low-poly facets, each coloured by its ground type (the `ground`
// records, with the level's biome tints), lighter on high ground; and the water as a sheet at its surface, shading
// from the shallow colour to the deep one. Reads the world only.

import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshLambertMaterial, MeshPhongMaterial, Object3D,
} from 'three';
import { hash2 } from 'display-engine/procgen/gen';
import { Generated, type Content } from 'display-engine/content';
import { type ClientPlugin, type ViewType } from 'display-engine/render';
import { Battleground, GROUND_TYPES, type BattlefieldResult } from '../sim/terrain.ts';
import { Biome, GroundType } from '../sim/kinds.ts';

const WATERY = new Set(['ford', 'water', 'deep']);

/** The colour of each ground type on a biome's maps. */
function palette(content: Content, biome: string): Color[] {
  const b = content.has(Biome, biome) ? content.get(Biome, biome) : undefined;
  return GROUND_TYPES.map((id) => {
    const tint = b?.tints.find((x) => x.ground === id);
    if (tint !== undefined) return new Color(tint.color);
    return new Color(content.has(GroundType, id) ? content.get(GroundType, id).color : 0xff00ff);
  });
}

/** The ground's facets: two triangles a cell, each its own colour, unshared corners so each is shaded flat. */
function groundGeometry(r: BattlefieldResult, colors: Color[], lift: number, speckle: number): BufferGeometry {
  const n = r.cells + 1, step = r.size / r.cells, half = r.size / 2;
  let top = 0;
  for (const h of r.heights) top = Math.max(top, h);
  const span = Math.max(1, top - r.water);
  const tris = r.cells * r.cells * 2;
  const pos = new Float32Array(tris * 9), col = new Float32Array(tris * 9);
  const c = new Color();
  let k = 0;
  const corner = (x: number, z: number): void => {
    const i = z * n + x;
    pos[k * 3] = x * step - half; pos[k * 3 + 1] = r.heights[i]!; pos[k * 3 + 2] = z * step - half;
    k++;
  };
  const face = (a: number, b: number, d: number, id: number): void => {
    // A facet takes the ground two of its corners share, else its first corner's; wet ground gives way to dry, so
    // shores are drawn as banks and the water sheet covers the rest.
    const ta = r.types[a]!, tb = r.types[b]!, td = r.types[d]!;
    let t = tb === td ? tb : ta;
    if (WATERY.has(GROUND_TYPES[t]!)) for (const o of [ta, tb, td]) if (!WATERY.has(GROUND_TYPES[o]!)) t = o;
    const h = (r.heights[a]! + r.heights[b]! + r.heights[d]!) / 3;
    const up = Math.max(0, Math.min(1, (h - r.water) / span));
    c.copy(colors[t]!);
    c.offsetHSL(0, 0, up * lift + (hash2(7, id, t) - 0.5) * speckle);
    for (let v = 0; v < 3; v++) col.set([c.r, c.g, c.b], (k - 3 + v) * 3);
  };
  let id = 0;
  for (let z = 0; z < r.cells; z++) {
    for (let x = 0; x < r.cells; x++) {
      const p00 = z * n + x, p10 = p00 + 1, p01 = p00 + n, p11 = p01 + 1;
      // Split from (x1, z0) to (x0, z1), as the engine's heightfield is.
      corner(x, z); corner(x, z + 1); corner(x + 1, z);
      face(p00, p01, p10, id++);
      corner(x + 1, z); corner(x, z + 1); corner(x + 1, z + 1);
      face(p10, p01, p11, id++);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** The water: a facet over every cell with a wet corner, at the surface, coloured by the depth below it. */
function waterGeometry(r: BattlefieldResult, shallow: Color, deep: Color): BufferGeometry | undefined {
  const n = r.cells + 1, step = r.size / r.cells, half = r.size / 2;
  const wet = (i: number): boolean => WATERY.has(GROUND_TYPES[r.types[i]!]!);
  const pos: number[] = [], col: number[] = [];
  const c = new Color();
  for (let z = 0; z < r.cells; z++) {
    for (let x = 0; x < r.cells; x++) {
      const p00 = z * n + x, p10 = p00 + 1, p01 = p00 + n, p11 = p01 + 1;
      if (!wet(p00) && !wet(p10) && !wet(p01) && !wet(p11)) continue;
      for (const [cx, cz, i] of [[x, z, p00], [x, z + 1, p01], [x + 1, z, p10], [x + 1, z, p10], [x, z + 1, p01], [x + 1, z + 1, p11]] as const) {
        pos.push(cx * step - half, r.water + 0.02, cz * step - half);
        const depth = Math.max(0, r.water - r.heights[i]!);
        c.copy(shallow).lerp(deep, Math.min(1, depth / 1.6));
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
    const geometry = groundGeometry(result, palette(ctx.content, data.biome), biome?.lift ?? 0.12, biome?.speckle ?? 0.06);
    const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    object.add(mesh);
    const water = waterGeometry(result, new Color(biome?.shallow ?? 0x4f8fa8), new Color(biome?.deep ?? 0x1f4f73));
    let waterMaterial: MeshPhongMaterial | undefined;
    if (water !== undefined) {
      waterMaterial = new MeshPhongMaterial({
        vertexColors: true, transparent: true, opacity: 1 - (biome?.clarity ?? 0.25), shininess: 60,
        specular: new Color(0x9fb8c8), side: DoubleSide, depthWrite: false,
      });
      const sheet = new Mesh(water, waterMaterial);
      sheet.renderOrder = 1;
      object.add(sheet);
    }
    return {
      object,
      dispose() {
        geometry.dispose();
        material.dispose();
        water?.dispose();
        waterMaterial?.dispose();
      },
    };
  },
};

/** The page's part: the battlefield view. */
export const battlegroundPlugin: ClientPlugin = { name: 'battleground', views: [battlegroundView] };
