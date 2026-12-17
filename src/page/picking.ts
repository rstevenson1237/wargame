// Where the pointer meets the ground, and which block stands there. Reads the world only.

import { Plane, Ray, Vector3 } from 'three';
import { Transform, type Entity, type World } from 'display-engine/core';
import { type Engine } from 'display-engine/render';
import { heightAt } from 'display-engine/procgen/gen';
import { Regiment } from '../sim/components.ts';
import { footprint, unitOf } from '../sim/muster.ts';

const ray = new Ray();
const flat = new Plane(new Vector3(0, 1, 0), 0);
const p = new Vector3();

/** The ground point under a canvas point, marching the ray over the terrain's heights; null when it misses. */
export function groundPoint(engine: Engine, x: number, y: number, out = new Vector3()): Vector3 | null {
  engine.pointerRay(x, y, ray);
  const world = engine.world;
  const step = 0.5;
  for (let t = 0; t < 500; t += step) {
    ray.at(t, p);
    const h = heightAt(world, p.x, p.z);
    if (h === undefined) continue;
    if (p.y <= h) {
      let lo = Math.max(0, t - step), hi = t;
      for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2;
        ray.at(mid, p);
        if (p.y <= (heightAt(world, p.x, p.z) ?? 0)) hi = mid; else lo = mid;
      }
      return ray.at(hi, out);
    }
  }
  return ray.intersectPlane(flat, out);
}

/** The block under a ground point, if any. */
export function blockAt(world: World, x: number, z: number): Entity {
  for (const e of world.query(Regiment, Transform)) {
    const r = world.get(e, Regiment)!;
    if (r.status !== 'block') continue;
    const at = world.get(e, Transform)!.position;
    const f = footprint(unitOf(world, r.type));
    if (Math.abs(at.x - x) <= f.w / 2 + 0.4 && Math.abs(at.z - z) <= f.d / 2 + 0.4) return e;
  }
  return 0;
}
