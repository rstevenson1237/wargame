// Drawing `facet` shapes: low-poly forms the engine's `shape` has no kind for. As the engine's own shapes do, they share
// a geometry for each kind and size and a material for each colour, and are drawn in batches.

import { BufferAttribute, type BufferGeometry, ConeGeometry, IcosahedronGeometry, type Material, Mesh } from 'three';
import { loadData, type SaveValue } from 'display-engine/core';
import { type Loader } from 'display-engine/assets';
import { hash2 } from 'display-engine/procgen/gen';
import { type ClientPlugin, type ViewType } from 'display-engine/render';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Facet } from '../sim/components.ts';

/** How far a blob's corners are pushed in, as a share of its radius, so that it is a lump and not a ball. */
const LUMPS = 0.2;
const SPIKE_SIDES = 7;

/** An icosahedron cut once and dented: 80 faces, where a smooth ball has hundreds. */
function blob(): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, 1);
  const p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    // Faces do not share corners, so a dent goes by where the corner is: the same for every face that meets there.
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 - LUMPS * hash2(3, Math.round(x * 40) + Math.round(y * 40) * 101, Math.round(z * 40));
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}

const spike = (): BufferGeometry => new ConeGeometry(0.5, 1, SPIKE_SIDES, 1).toNonIndexed();

/** Several forms as one, each scaled and set down in a box one metre on a side that stands on y = 0. */
function pile(make: () => BufferGeometry, parts: readonly { wide: number; tall: number; x?: number; y: number; z?: number; turn?: number }[]): BufferGeometry {
  const made = parts.map((p) => make().rotateY(p.turn ?? 0).scale(p.wide, p.tall, p.wide).translate(p.x ?? 0, p.y + p.tall / 2, p.z ?? 0));
  const whole = mergeGeometries(made)!;
  for (const g of made) g.dispose();
  return whole;
}

/** Each kind's form, in a box one metre on a side that stands on y = 0. */
const FORMS: Record<string, () => BufferGeometry> = {
  blob: () => pile(blob, [{ wide: 1, tall: 1, y: 0 }]),
  spike: () => pile(spike, [{ wide: 1, tall: 1, y: 0 }]),
  // A broad lump of leaves and a smaller one on its shoulder.
  crown: () => pile(blob, [{ wide: 1, tall: 0.72, y: 0 }, { wide: 0.7, tall: 0.56, x: 0.1, y: 0.44, z: 0.07 }]),
  // A fir's three tiers.
  fir: () => pile(spike, [{ wide: 1, tall: 0.56, y: 0 }, { wide: 0.76, tall: 0.5, y: 0.29, turn: 0.45 }, { wide: 0.48, tall: 0.42, y: 0.58, turn: 0.9 }]),
};

export function facetGeometry(kind: string, x: number, y: number, z: number): BufferGeometry {
  return FORMS[kind]!().scale(x, y, z);
}

const facetLoader: Loader = (id) => {
  const [kind, size] = id.split(':');
  const [x, y, z] = size!.split(',').map(Number);
  const g = facetGeometry(kind!, x!, y!, z!);
  return { value: g, dispose: () => g.dispose() };
};

interface FacetData { kind: string; size: { x: number; y: number; z: number }; color: number; castShadow: boolean }
const keysOf = (f: FacetData): [string, string] =>
  [`facet:${f.kind}:${f.size.x},${f.size.y},${f.size.z}`, `material:#${f.color.toString(16).padStart(6, '0')}`];

const facetView: ViewType = {
  name: 'facet',
  needs: [Facet],
  create(ctx, e) {
    const facet = ctx.world.get(e, Facet)!;
    const [shape, colour] = keysOf(facet);
    const geometry = ctx.assets.acquire(shape), material = ctx.assets.acquire(colour);
    // The batch draws it: this mesh is only the instance's anchor, on no layer the cameras draw.
    const object = new Mesh();
    object.layers.disableAll();
    let slot: { release(): void } | undefined;
    return {
      object,
      update() {
        if (slot !== undefined || geometry.value === undefined || material.value === undefined) return;
        slot = ctx.batches.slot(object, geometry.value as BufferGeometry, material.value as Material, { castShadow: facet.castShadow });
      },
      dispose() {
        slot?.release();
        ctx.assets.release(geometry);
        ctx.assets.release(material);
      },
    };
  },
  assetsOf: (components) => keysOf(loadData(Facet.schema, components['Facet'] as SaveValue, 'Facet')),
};

export const facetsPlugin: ClientPlugin = { name: 'facets', views: [facetView], assets: () => ({ facet: facetLoader }) };
