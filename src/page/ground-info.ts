// What the ground under the mouse does to the men on it, as one line for the muster panel: its name, the pace foot,
// horse and guns keep there, the cover it gives, and whether it hides men, blocks the way or shelters them.
// Reads the world only.

import { type World } from 'display-engine/core';
import { groundKindOf, groundTypeAt } from '../sim/terrain.ts';
import { groundOf, insideBox, type Footing } from '../sim/ground.ts';

type Text = (id: string, extra?: Record<string, string | number>) => string;

const pct = (v: number): number => Math.round(v * 100);
const footing: Footing = { slow: 1, cover: 1 };

/** One line about the ground at (x, z), or '' off the field. */
export function groundReadout(world: World, x: number, z: number, text: Text): string {
  const type = groundTypeAt(world, x, z);
  if (type === '') return '';
  const map = groundOf(world);
  const parts: string[] = [];
  let what = text(groundKindOf(world, type).name || 'ground-grass');
  let low = false, tall = false;
  if (insideBox(map, x, z, 0)) {
    map.boxesNear(x, z, 0.5, (b) => { if (b.low) low = true; else tall = true; });
  }
  if (tall) return text('ground-info-building');
  if (low) return text('ground-info-wall');
  const wood = map.woods.find((w) => (x - w.x) * (x - w.x) + (z - w.z) * (z - w.z) <= w.r2);
  if (wood !== undefined && wood.hides) what = text('ground-forest');
  parts.push(what);
  const foot = map.standable(0, x, z) ? map.footing(0, x, z, footing).slow : 0;
  const horse = map.standable(1, x, z) ? map.footing(1, x, z, footing).slow : 0;
  const guns = map.standable(2, x, z) ? map.footing(2, x, z, footing).slow : 0;
  const cover = map.footing(0, x, z, footing).cover;
  if (foot === 0) parts.push(text('ground-info-impassable'));
  else {
    parts.push(text('ground-info-pace', { foot: pct(foot), horse: pct(horse), guns: pct(guns) }));
    if (cover < 1) parts.push(text('ground-info-cover', { cover: pct(1 - cover) }));
    if ((wood?.hides ?? false) || groundKindOf(world, type).hides) parts.push(text('ground-info-hides'));
    if (horse === 0 && guns === 0) parts.push(text('ground-info-steep'));
  }
  return parts.join(' · ');
}
