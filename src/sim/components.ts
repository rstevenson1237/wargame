// The game's components, resource, commands and events. Everything a system writes is `.state()`, so saves and the
// replay hash hold it: regiments and soldiers are made by code, not by level files.

import { defineCommand, defineComponent, defineEvent, defineResource, t } from 'display-engine/core';

/** The two sides. Blue deploys in the south (+z) and faces north; red deploys in the north and faces south. */
export const TEAMS = ['blue', 'red'] as const;

/**
 * A regiment. Before battle it is a block on the map; once the battle begins its men are `Soldier` entities and the
 * regiment entity carries the banner at their centre and its orders, morale and score.
 */
export const Regiment = defineComponent('Regiment', {
  team: t.int(0).state(),
  type: t.str('').state(),
  /** The leader's id for a leader's retinue, else empty. */
  leader: t.str('').state(),
  status: t.oneOf('block', 'advancing', 'holding', 'engaged', 'withdrawing', 'routing', 'destroyed').state(),
  /** Where the block stood, for rematches. */
  deployX: t.num(0).state(),
  deployZ: t.num(0).state(),
  /** The formation's anchor: the point the men keep their places around, and the way it faces (yaw, radians). */
  ax: t.num(0).state(),
  az: t.num(0).state(),
  facing: t.num(0).state(),
  /** The middle of the men still fighting, and how many are. */
  cx: t.num(0).state(),
  cz: t.num(0).state(),
  men: t.int(0).state(),
  alive: t.int(0).state(),
  morale: t.num(0).state(),
  /** The enemy regiment it marches on. */
  target: t.entity().state(),
  /** Inside its own leader's aura this tick. */
  inspired: t.bool(false).state(),
  /** True once it has rallied: a regiment rallies once. */
  rallied: t.bool(false).state(),
  /** Seconds since its last loss. */
  quiet: t.num(0).state(),
  /** Score. */
  kills: t.int(0).state(),
  losses: t.int(0).state(),
  fled: t.int(0).state(),
  shots: t.int(0).state(),
  hits: t.int(0).state(),
  damage: t.num(0).state(),
  /** Seconds into the battle when it broke, or -1. */
  brokeAt: t.num(-1).state(),
  /** The next point on its way round buildings, woods and water to where it is going, and seconds until it looks
   * for the way again. */
  wx: t.num(0).state(),
  wz: t.num(0).state(),
  replan: t.num(0).state(),
  /** The ground it chose to stand on (see `choosePost` in battle.ts), and seconds until it looks again. */
  px: t.num(0).state(),
  pz: t.num(0).state(),
  repost: t.num(0).state(),
  /** It has raised its cry: once a battle, when it first comes to blows. */
  cried: t.bool(false).state(),
  /** Seconds its shooters have had no enemy in sight: long enough, and it moves up to find one. */
  blind: t.num(0).state(),
  /** The captain's strategic goal (a `goal` id, or '' for none) and its point on the field. */
  goal: t.str('').state(),
  goalX: t.num(0).state(),
  goalZ: t.num(0).state(),
  /** A `flank` march has reached its point. */
  reached: t.bool(false).state(),
  /** The soldier who captains it, once the battle begins (a leader's retinue has none: the leader leads it). */
  captain: t.entity().state(),
  /** The pennon over the captain's shoulder. */
  pennon: t.entity().state(),
  /** The captain has fallen: the goal is gone, and away from its leader the regiment fights without purpose. */
  lost: t.bool(false).state(),
  /** Lieutenants left to take up a fallen captain's pennon (the commander's `lieutenants`). */
  heirs: t.int(0).state(),
  /** The goal is the commander's order from their plan, not the player's: a `hold` lapses in a general advance. */
  planned: t.bool(false).state(),
});

/** One man, horse, gun or tank of a regiment. */
export const Soldier = defineComponent('Soldier', {
  regiment: t.entity().state(),
  team: t.int(0).state(),
  type: t.str('').state(),
  /** Place in the formation, from the front left. */
  slot: t.int(0).state(),
  hp: t.num(1).state(),
  /** Seconds until the next blow or shot. */
  wait: t.num(0).state(),
  target: t.entity().state(),
  /** Ticks until it looks for a new target. */
  look: t.int(0).state(),
  /** Seconds it has run at speed: a long enough run makes the next blow a charge. */
  run: t.num(0).state(),
  routing: t.bool(false).state(),
  /** A detour round a wall or a building: the point it walks to instead, for `detour` more seconds. */
  wx: t.num(0).state(),
  wz: t.num(0).state(),
  detour: t.num(0).state(),
});

/** A shot in flight: decided when fired, drawn as it flies, and applied where it lands. */
export const Shell = defineComponent('Shell', {
  team: t.int(0).state(),
  type: t.str('').state(),
  regiment: t.entity().state(),
  target: t.entity().state(),
  hit: t.bool(false).state(),
  fromX: t.num(0).state(),
  fromY: t.num(0).state(),
  fromZ: t.num(0).state(),
  toX: t.num(0).state(),
  toY: t.num(0).state(),
  toZ: t.num(0).state(),
  /** Seconds in flight so far, of `time`, and the top of its arc above the straight line. */
  flown: t.num(0).state(),
  time: t.num(1).state(),
  arc: t.num(0).state(),
  /** Multiplier from a flank or rear shot, decided when fired. */
  bonus: t.num(1).state(),
});

/** A fallen soldier: it lies where it fell for the rest of the battle. */
export const Fallen = defineComponent('Fallen', {
  team: t.int(0).state(),
});

/**
 * Cover within `radius` metres: woods, farms, a town. Shots into it hit only `cover` as often, and men in it move
 * at `slow` of their pace (horse and guns slower still). Trees or buildings are set over it for the look.
 */
export const Woodland = defineComponent('Woodland', {
  radius: t.num(8),
  cover: t.num(0.55),
  slow: t.num(0.6),
  /** Deep enough to hide what is in it: sight through more than the rules' `wood-sight` metres of it is blocked.
   * Farms, towns and orchards set this off; their buildings hide men instead. */
  hides: t.bool(true),
});

/**
 * A solid box: a building's wall or a field wall, on a `shape "box"`. Nobody walks through it. A tall one blocks
 * sight and shot; a low one (no taller than the rules' `sight-height`) is seen and shot over and shelters the men
 * behind it, who are hit only `cover` as often and fight better against men coming over it.
 */
export const Obstacle = defineComponent('Obstacle', {
  cover: t.num(0.5),
});

/** Marks the din of a battle: a place with a sound, set on the field while the battle lasts (soundscape.ts). */
export const Din = defineComponent('Din', {});

/**
 * A low-poly shape with fewer or other faces than the engine's `shape` has: a lumpy `blob` for a stone or a
 * face, a seven-sided `spike`, a leafy tree's `crown` and a `fir`'s three tiers. Only drawn (src/page/facets.ts): nothing in the sim
 * reads it. As a `shape` does, it stands on its origin and fills `size`.
 */
export const Facet = defineComponent('Facet', {
  kind: t.oneOf('blob', 'spike', 'crown', 'fir'),
  size: t.vec3(1, 1, 1),
  color: t.color('#a0a0a0'),
  castShadow: t.bool(true),
}, { args: ['kind'] });

/**
 * How a plant or a stone is drawn a little differently wherever it stands: each is up to `size` larger or smaller, and
 * leans `lean` radians in the wind. Only drawn (src/page/motion.ts).
 */
export const Growth = defineComponent('Growth', {
  size: t.num(0),
  lean: t.num(0),
});

/** The sound of a regiment on the move, carried in its midst while it marches (soundscape.ts). */
export const Tread = defineComponent('Tread', {});

/** Stands on the ground: a level's buildings and walls are set to the terrain's height when the level loads. */
export const Grounded = defineComponent('Grounded', {
  /** Metres it sits below the ground, so a building on a slope shows no gap under it. */
  sink: t.num(0.3),
});

/** The battle as a whole. */
export const Battle = defineResource('Battle', {
  phase: t.oneOf('muster', 'battle', 'over').state(),
  /** The map now loaded: its `battlefield` record says which rules apply. */
  field: t.str('').state(),
  /** Each side's strength when the battle began, for the army break. */
  blueStart: t.num(0).state(),
  redStart: t.num(0).state(),
  /** The commander each side chose (a `leader` id), their traits (`trait` ids, space between) and, for a rolled
   * commander, their name and the text id of their epithet. */
  blueLeader: t.str('').state(),
  redLeader: t.str('').state(),
  blueTraits: t.str('').state(),
  redTraits: t.str('').state(),
  blueName: t.str('').state(),
  redName: t.str('').state(),
  blueTitle: t.str('').state(),
  redTitle: t.str('').state(),
  /** Seconds since the battle began. */
  time: t.num(0).state(),
  /** 0 blue, 1 red, 2 a draw, -1 none yet. */
  winner: t.int(-1).state(),
  /** Why it ended: `rout`, `break` (an army quit the field) or `time`. */
  reason: t.str('').state(),
  /** Sim steps per tick: 1, 2 or 4. */
  speed: t.int(1).state(),
  /** Whether each side's leader has fallen. */
  blueLeaderFell: t.bool(false).state(),
  redLeaderFell: t.bool(false).state(),
  /** Whether each side's commander has ordered a general advance (see `general-advance` in the rules). */
  blueAdvanced: t.bool(false).state(),
  redAdvanced: t.bool(false).state(),
});

// Commands. Both players share one keyboard and mouse, so each muster command names its side.

/** Place a block of `type` for `team` with its centre at (x, z). Refused outside the zone, over budget or overlapping. */
export const Deploy = defineCommand('deploy', {
  team: t.int(0), type: t.str(''), x: t.num(0), z: t.num(0),
  /** The captain's goal ('' for none) and its point, as `set-goal`. */
  goal: t.str(''), gx: t.num(0), gz: t.num(0),
});
/** Give a block's captain a goal (a `goal` id, or '' for none) with its point (x, z). Refused for a leader's retinue,
 * or a point off the field. */
export const SetGoal = defineCommand('set-goal', { regiment: t.entity(), goal: t.str(''), x: t.num(0), z: t.num(0) });
/** Move a block to (x, z), on the same terms. */
export const MoveBlock = defineCommand('move-block', { regiment: t.entity(), x: t.num(0), z: t.num(0) });
export const RemoveBlock = defineCommand('remove-block', { regiment: t.entity() });
/**
 * Choose a side's commander; their retinue's block goes at (x, z), or at the back of the zone when both are 0. For a
 * `rolled` commander the roll comes too: `traits` (ids, space between), `name` and `title` (an epithet's text id).
 */
export const ChooseLeader = defineCommand('choose-leader', {
  team: t.int(0), leader: t.str(''), x: t.num(0), z: t.num(0), traits: t.str(''), name: t.str(''), title: t.str(''),
});
/** Take every block of a side off the map. */
export const ClearArmy = defineCommand('clear-army', { team: t.int(0) });
/** Start the battle. */
export const Begin = defineCommand('begin', {});
/** Sim steps per tick, 1 to 4. */
export const SetSpeed = defineCommand('set-speed', { speed: t.int(1) });

// Events, for the page: the battle log, sounds and the results screen.

export const BattleBegun = defineEvent('battle-begun', {});
export const Routed = defineEvent('routed', { regiment: t.entity(), team: t.int(0), type: t.str('') });
export const Rallied = defineEvent('rallied', { regiment: t.entity(), team: t.int(0), type: t.str('') });
export const Destroyed = defineEvent('destroyed', { regiment: t.entity(), team: t.int(0), type: t.str('') });
export const LeaderFell = defineEvent('leader-fell', { team: t.int(0), leader: t.str('') });
/** A regiment's captain fell (or fled the field): its goal is lost. */
export const CaptainFell = defineEvent('captain-fell', { regiment: t.entity(), team: t.int(0), type: t.str(''), goal: t.str('') });
/** A regiment's captain fell, and a lieutenant took up the pennon: the goal is kept. */
export const CaptainPromoted = defineEvent('captain-promoted', { regiment: t.entity(), team: t.int(0), type: t.str('') });
/** A commander's orders to hold have lapsed: the enemy is beaten down, and the whole army goes forward. */
export const GeneralAdvance = defineEvent('general-advance', { team: t.int(0) });
/** A commander's orders to a captain at the start of the battle, from their plan. */
export const OrdersGiven = defineEvent('orders-given', { team: t.int(0), plan: t.str(''), count: t.int(0) });
/** A regiment reached its goal's point (a `hold` came to its ground, a `flank` march to its turn). */
export const GoalReached = defineEvent('goal-reached', { regiment: t.entity(), team: t.int(0), type: t.str(''), goal: t.str('') });
export const BattleOver = defineEvent('battle-over', { winner: t.int(-1), reason: t.str('') });
/** A muster command that was refused, and why (a text id). */
export const Refused = defineEvent('refused', { team: t.int(0), reason: t.str('') });
