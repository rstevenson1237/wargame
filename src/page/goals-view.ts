// The captains' goals on the field: a line from each regiment to its goal's point, along the ground, and a staff at
// the point, in its side's colour. Drawn while mustering and through the battle; a regiment whose captain has fallen,
// or that has broken or finished going round, has no line. It only reads the world. (Math.cos here only draws: it is
// page code, not the simulation.)

import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments } from 'three';
import { Transform } from 'display-engine/core';
import { type ClientPlugin } from 'display-engine/render';
import { heightAt } from 'display-engine/procgen/gen';
import { Battle, Regiment } from '../sim/components.ts';
import { goalOf, rulesOf } from '../sim/muster.ts';

/** Pieces each line is cut into to follow the ground, how far above it the line and the staff run, the ring's radius
 * round the point, and how far the side's colour is lightened to stand out on the grass. */
const PIECES = 16;
const LIFT = 0.5;
const STAFF = 4;
const RING = 2;
const LIGHTEN = 0.35;
const WHITE = new Color(0xffffff);

export function goalsView(): ClientPlugin {
  return {
    name: 'goals-view',
    requires: ['scene'],
    client(e) {
      const geometry = new BufferGeometry();
      const lines = new LineSegments(geometry, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false }));
      lines.renderOrder = 2;
      lines.frustumCulled = false;
      e.scene.add(lines);
      let capacity = 0;
      const color = new Color();
      return {
        frameEnd() {
          const world = e.world;
          if (e.level === '') { lines.visible = false; return; }
          const phase = world.resource(Battle).phase;
          const rules = rulesOf(world, e.level);
          const pos: number[] = [], col: number[] = [];
          const y = (x: number, z: number): number => (heightAt(world, x, z) ?? 0) + LIFT;
          for (const id of world.query(Regiment, Transform)) {
            const r = world.get(id, Regiment)!;
            if (r.goal === '' || r.lost || r.status === 'routing' || r.status === 'destroyed') continue;
            if (r.reached && goalOf(world, r.goal).does === 'flank') continue;
            const from = r.status === 'block' ? world.get(id, Transform)!.position : { x: r.cx, z: r.cz };
            color.set(r.team === 0 ? rules.blue : rules.red).lerp(WHITE, LIGHTEN);
            const push = (x: number, yy: number, z: number): void => { pos.push(x, yy, z); col.push(color.r, color.g, color.b); };
            for (let k = 0; k < PIECES; k++) {
              const a = k / PIECES, b = (k + 1) / PIECES;
              const ax = from.x + (r.goalX - from.x) * a, az = from.z + (r.goalZ - from.z) * a;
              const bx = from.x + (r.goalX - from.x) * b, bz = from.z + (r.goalZ - from.z) * b;
              push(ax, y(ax, az), az);
              push(bx, y(bx, bz), bz);
            }
            const gy = y(r.goalX, r.goalZ);
            push(r.goalX, gy, r.goalZ);
            push(r.goalX, gy + STAFF, r.goalZ);
            // A ring on the ground round the point.
            for (let k = 0; k < PIECES; k++) {
              const a = (k / PIECES) * Math.PI * 2, b = ((k + 1) / PIECES) * Math.PI * 2;
              const ax = r.goalX + Math.cos(a) * RING, az = r.goalZ + Math.sin(a) * RING;
              const bx = r.goalX + Math.cos(b) * RING, bz = r.goalZ + Math.sin(b) * RING;
              push(ax, y(ax, az), az);
              push(bx, y(bx, bz), bz);
            }
          }
          lines.visible = pos.length > 0 && phase !== 'over';
          if (!lines.visible) return;
          if (pos.length > capacity) {
            capacity = pos.length * 2;
            geometry.setAttribute('position', new BufferAttribute(new Float32Array(capacity), 3));
            geometry.setAttribute('color', new BufferAttribute(new Float32Array(capacity), 3));
          }
          const p = geometry.getAttribute('position') as BufferAttribute, c = geometry.getAttribute('color') as BufferAttribute;
          (p.array as Float32Array).set(pos);
          (c.array as Float32Array).set(col);
          p.needsUpdate = c.needsUpdate = true;
          geometry.setDrawRange(0, pos.length / 3);
        },
        dispose() {
          e.scene.remove(lines);
          geometry.dispose();
          (lines.material as LineBasicMaterial).dispose();
        },
      };
    },
  };
}
