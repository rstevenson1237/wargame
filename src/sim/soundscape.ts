// How a battle sounds, as far as the world decides it: the air over the field (wind and echo), the din of a battle,
// the tread of regiments on the march, and which music plays and how tense it is. The numbers and names are in content/audio.kdl (`soundscape`, `era`). The
// system here only sets places with a sound on the field; the page's soundscape (src/page/soundscape.ts) plays the music.

import { defineSystem, Parent, type DataOf, type Entity, type World } from 'display-engine/core';
import { contentOf, LevelLoaded } from 'display-engine/content';
import { Battle, Din, Regiment, Tread } from './components.ts';
import { Era, Soundscape } from './kinds.ts';
import { unitOf } from './muster.ts';

/** Seconds after its last loss that a regiment still counts as in contact. */
const FRESH = 4;

export function soundscapeOf(world: World): DataOf<typeof Soundscape.schema> {
  return contentOf(world).content.get(Soundscape, 'default');
}

/** The latest age among the regiments still on the field, or undefined on an empty one. */
function latestEra(world: World): DataOf<typeof Era.schema> | undefined {
  const { content } = contentOf(world);
  let latest: DataOf<typeof Era.schema> | undefined;
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.status === 'destroyed' || !content.has(Era, unitOf(world, r.type).era)) continue;
    const era = content.get(Era, unitOf(world, r.type).era);
    if (latest === undefined || era.order > latest.order) latest = era;
  }
  return latest;
}

/** The music track for the battle as it stands: that of the latest age on the field, or the aftermath's once it is over. */
export function fieldMusic(world: World): string {
  if (world.resource(Battle).phase === 'over') return soundscapeOf(world).after;
  return (latestEra(world) ?? contentOf(world).content.get(Era, 'era-any')).music;
}

/**
 * The share of the regiments still fighting that are in contact: hand to hand, or losing men to shot. From 0 to 1.
 */
export function contactShare(world: World): number {
  const { time } = world.resource(Battle);
  let all = 0, inContact = 0;
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.status === 'block' || r.status === 'destroyed' || r.status === 'routing') continue;
    all++;
    // `quiet` counts from the start of the battle until the first loss.
    if (r.status === 'engaged' || (r.losses > 0 && r.quiet < Math.min(FRESH, time))) inContact++;
  }
  return all === 0 ? 0 : inContact / all;
}

/**
 * How tense the music is: `calm` before and after the battle, `explore` while the armies march, `fight` while enough
 * regiments are in contact. `now` is the intensity playing: a fight ends at a lower share than it starts, so the music
 * does not flicker between the two.
 */
export function fieldIntensity(world: World, now: string | null): 'calm' | 'explore' | 'fight' {
  if (world.resource(Battle).phase !== 'battle') return 'calm';
  const { fightAt, fightUntil } = soundscapeOf(world);
  return contactShare(world) >= (now === 'fight' ? fightUntil : fightAt) ? 'fight' : 'explore';
}

/** Ticks between looks at which regiments are on the move: a step or two of quiet at a halt is no loss. */
const TREAD_EVERY = 10;

/** Gives each regiment on the march the sound of its feet, hooves or engines, and takes it from those that have stopped. */
function treads(world: World): void {
  const has = new Map<Entity, Entity>();
  for (const e of world.query(Tread)) has.set(world.get(e, Parent)!.entity, e);
  const battle = world.resource(Battle).phase === 'battle';
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    const { tread } = unitOf(world, r.type);
    const moves = battle && tread !== '' && (r.status === 'advancing' || r.status === 'withdrawing');
    const at = has.get(e);
    if (moves && at === undefined) world.instantiate(tread, Parent.with({ entity: e }));
    else if (!moves && at !== undefined) world.despawn(at);
  }
}

/** Sets the air on a map when it loads, the tread of the regiments that march, and the din of the latest age from the start of a battle to its end. */
export const soundscapeSystem = defineSystem({
  name: 'soundscape',
  stage: 'after',
  run(world) {
    if (world.events(LevelLoaded).length > 0) world.instantiate(soundscapeOf(world).air);
    const wanted = world.resource(Battle).phase === 'battle';
    const dins = world.query(Din);
    if (wanted && dins.size === 0) {
      const din = latestEra(world)?.din ?? '';
      if (din !== '') world.instantiate(din);
    } else if (!wanted) {
      for (const e of dins) world.despawn(e);
    }
    if (!wanted || world.tick % TREAD_EVERY === 0) treads(world);
  },
});
