// What grows and lies on the ground: tufts of grass, standing corn, reeds, stones and flowers, from the `dress` lines of the
// `ground` records (content/grounds.kdl), in the colours of the biome. Only for the look: the battle knows the ground type
// alone. One draw call for each shape. Seen from high up, where they would be specks that glitter, they sink into the ground.
// The woods beyond the field's edge get their trees here too, as the level's own stand only on the field.

import {
  BufferGeometry, type Camera, Color, ConeGeometry, IcosahedronGeometry, InstancedMesh, type IUniform, Matrix4, MeshLambertMaterial, Object3D, Quaternion,
  Vector3,
} from 'three';
import { type Content } from 'display-engine/content';
import { hash2, sampleTerrain } from 'display-engine/procgen/gen';
import { GROUND_TYPES, type BattlefieldResult } from '../sim/terrain.ts';
import { GroundType } from '../sim/kinds.ts';
import { facetGeometry } from './facets.ts';

/** The camera's height, in metres, below which plants stand at their full size, and above which there are none. */
const FULL_BELOW = 70;
const NONE_ABOVE = 170;
/** The most plants of one shape on a field. */
const MOST = 24000;

export interface Dressing {
  readonly object: Object3D;
  update(camera: Camera, time: number): void;
  dispose(): void;
}

type Shape = 'blade' | 'stone' | 'flower';

function geometryOf(shape: Shape): BufferGeometry {
  // A tuft is a three-sided spike with no floor; a flower a small gem held off the ground.
  if (shape === 'blade') {
    const g = new ConeGeometry(0.5, 1, 3, 1, true).translate(0, 0.5, 0);
    // Lit as the ground it stands on is: by its own steep sides, half of every tuft would be a black fleck.
    const normal = g.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
    return g;
  }
  if (shape === 'stone') return new IcosahedronGeometry(0.5, 0).translate(0, 0.2, 0);
  return new IcosahedronGeometry(0.5, 0).translate(0, 1.5, 0);
}

/** Trees in 100 square metres of the woods beyond the field, and about how tall and wide each is, in metres. */
const TREES = 5;
const TREE = { crown: { wide: 3.2, tall: 4.4 }, fir: { wide: 2.6, tall: 5.6 } };
const FOREST = GROUND_TYPES.indexOf('forest');

/**
 * Scatters the plants of a battlefield over it, and trees over the woods of its mirror images on every side. The same
 * field has the same plants.
 */
export function dressing(content: Content, r: BattlefieldResult, colors: readonly Color[], woods: 'crown' | 'fir', leaves: Color): Dressing {
  const n = r.cells + 1, step = r.size / r.cells, half = r.size / 2;
  const object = new Object3D();
  object.name = 'dressing';
  const time: IUniform<number> = { value: 0 }, grow: IUniform<number> = { value: 1 };
  const made: { mesh: InstancedMesh; geometry: BufferGeometry; material: MeshLambertMaterial }[] = [];

  const plants: Record<Shape, { m: Matrix4; c: Color }[]> = { blade: [], stone: [], flower: [] };
  const lines = GROUND_TYPES.map((id) => (content.has(GroundType, id) ? content.get(GroundType, id).dress : []));
  const trees: Matrix4[] = [];
  const at = new Vector3(), turn = new Quaternion(), size = new Vector3(), up = new Vector3(0, 1, 0);
  for (let z = 0; z < r.cells; z++) {
    for (let x = 0; x < r.cells; x++) {
      const i = z * n + x, t = r.types[i]!;
      // Only where the whole cell is of one ground, so nothing grows on a road's edge.
      if (t === FOREST && hash2(41, i, 0) < (TREES * step * step) / 100) {
        const px = (x + hash2(41, i, 1)) * step - half, pz = (z + hash2(41, i, 2)) * step - half;
        const { wide, tall } = TREE[woods], big = 0.75 + hash2(41, i, 3) * 0.5;
        at.set(px, sampleTerrain(r, px, pz) ?? 0, pz);
        turn.setFromAxisAngle(up, hash2(41, i, 4) * Math.PI * 2);
        size.set(wide * big, tall * big, wide * big);
        trees.push(new Matrix4().compose(at, turn, size));
      }
      if (r.types[i + 1] !== t || r.types[i + n] !== t || r.types[i + n + 1] !== t) continue;
      lines[t]!.forEach((d, k) => {
        const list = plants[d.kind];
        const wanted = (d.density * step * step) / 100;
        const count = Math.floor(wanted) + (hash2(21 + k, i, 0) < wanted % 1 ? 1 : 0);
        for (let j = 0; j < count && list.length < MOST; j++) {
          const seed = i * 8 + j;
          let px = (x + hash2(31 + k, seed, 1)) * step - half;
          const pz = (z + hash2(31 + k, seed, 2)) * step - half;
          if (d.row > 0) px = Math.round(px / d.row) * d.row;
          const h = sampleTerrain(r, px, pz);
          if (h === undefined) continue;
          const big = 0.7 + hash2(31 + k, seed, 3) * 0.6;
          at.set(px, h, pz);
          turn.setFromAxisAngle(up, hash2(31 + k, seed, 4) * Math.PI * 2);
          size.set(d.width * big, d.height * big, d.width * big);
          const c = d.color === null ? colors[t]!.clone().offsetHSL(0, 0, d.shade + (hash2(31 + k, seed, 5) - 0.5) * 0.06) : new Color(d.color);
          list.push({ m: new Matrix4().compose(at, turn, size), c });
        }
      });
    }
  }

  for (const shape of ['blade', 'stone', 'flower'] as const) {
    const list = plants[shape];
    if (list.length === 0) continue;
    const geometry = geometryOf(shape);
    const material = new MeshLambertMaterial({ flatShading: shape !== 'blade' });
    material.onBeforeCompile = (shader) => {
      shader.uniforms['uTime'] = time;
      shader.uniforms['uGrow'] = grow;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uGrow;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed *= uGrow;
          ${shape === 'stone' ? '' : 'transformed.x += position.y * 0.35 * sin(uTime * 1.7 + instanceMatrix[3].x * 0.25 + instanceMatrix[3].z * 0.15);'}`);
    };
    const mesh = new InstancedMesh(geometry, material, list.length);
    list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); mesh.setColorAt(i, p.c); });
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    object.add(mesh);
    made.push({ mesh, geometry, material });
  }

  const crown = facetGeometry(woods, 1, 1, 1);
  const leaf = new MeshLambertMaterial({ flatShading: true, color: leaves });
  const far: InstancedMesh[] = [];
  for (let z = -1; z <= 1 && trees.length > 0; z++) {
    for (let x = -1; x <= 1; x++) {
      if (x === 0 && z === 0) continue;
      const mesh = new InstancedMesh(crown, leaf, trees.length);
      trees.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.position.set(x * r.size, 0, z * r.size);
      mesh.scale.set(x === 0 ? 1 : -1, 1, z === 0 ? 1 : -1);
      object.add(mesh);
      far.push(mesh);
    }
  }

  return {
    object,
    update(camera, now) {
      time.value = now;
      grow.value = Math.max(0, Math.min(1, (NONE_ABOVE - camera.position.y) / (NONE_ABOVE - FULL_BELOW)));
      for (const { mesh } of made) mesh.visible = grow.value > 0;
    },
    dispose() {
      for (const mesh of far) mesh.dispose();
      crown.dispose();
      leaf.dispose();
      for (const { mesh, geometry, material } of made) { mesh.dispose(); geometry.dispose(); material.dispose(); }
    },
  };
}
