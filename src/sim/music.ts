// Which music track a battle plays: read by the page's soundscape (src/page/soundscape.ts) and by the tests. It only
// reads the world.
import { type World } from 'display-engine/core';
import { contentOf } from 'display-engine/content';
import { MusicKind } from 'display-engine/audio';
import { Regiment } from './components.ts';
import { Era } from './kinds.ts';
import { unitOf } from './muster.ts';

/**
 * The music for `phase`: `<phase>-<ambience>` for the latest era among the regiments still on the field, where the
 * era has an ambience and that track exists; otherwise the plain track of the phase.
 */
export function fieldMusic(world: World, phase: string): string {
  const { content } = contentOf(world);
  let latest = -1, ambience = '';
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.status === 'destroyed' || !content.has(Era, unitOf(world, r.type).era)) continue;
    const era = content.get(Era, unitOf(world, r.type).era);
    if (era.order > latest) { latest = era.order; ambience = era.ambience; }
  }
  const track = `${phase}-${ambience}`;
  return ambience !== '' && content.has(MusicKind, track) ? track : phase;
}
