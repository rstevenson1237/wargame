// The game's content kinds: unit types, leaders and the battle rules. Every tuning number lives in KDL records of
// these kinds (content/units.kdl, content/leaders.kdl, content/rules.kdl); the systems only read them.

import { defineKind, t } from 'display-engine/core';

/**
 * How a soldier moves to the eye (src/page/motion.ts): how a man walks, a horse gallops or a gun kicks. The battle does
 * not read it. Angles are in degrees.
 */
export const Figure = defineKind('figure', {
  /** Metres to a pace, and the speed, in metres a second, at which the walk is at its fullest. */
  pace: t.num(1.5),
  full: t.num(2),
  /** At each pace: metres it rises, how far it rocks from side to side and from front to back, and its lean into the run. */
  bob: t.num(0),
  roll: t.angle(0),
  pitch: t.angle(0),
  lean: t.angle(0),
  /** At a blow or a shot: seconds it takes, metres forward (below 0: back) and how far it tips with it. */
  blow: t.num(0.4),
  lunge: t.num(0),
  nod: t.angle(0),
  /** Seconds it takes to go down when it falls. */
  fall: t.num(0.5),
  /** Puffs of dust a second it raises, above a speed of `dust-at`. */
  dust: t.num(0),
  dustAt: t.num(3),
});

/** A kind of regiment: how many men it has, how they look, fight, move and hold their nerve, and what it costs. */
export const UnitType = defineKind('unit-type', {
  /** Text ids for the muster panel. */
  name: t.str(''),
  blurb: t.str(''),
  era: t.str(''),
  /** Where it sorts in the muster panel. */
  order: t.int(0),
  /** The prefab of one soldier, and of the mark on top of the block before battle. */
  prefab: t.ref('prefab', ''),
  icon: t.ref('prefab', ''),
  figure: t.ref('figure', 'foot'),
  men: t.int(16),
  columns: t.int(8),
  /** Metres between soldiers in formation. */
  spacing: t.num(1.2),
  /** How far a soldier's body reaches, for spacing in a crowd. */
  radius: t.num(0.35),
  hp: t.num(10),
  armour: t.num(0),
  /** Damage of one melee blow, how far it reaches, and seconds between blows. */
  melee: t.num(2),
  reach: t.num(1),
  swing: t.num(1),
  /** Damage of one shot, from `min-range` to `range` metres, every `reload` seconds. */
  ranged: t.num(0),
  range: t.num(0),
  minRange: t.num(0),
  reload: t.num(2),
  /** Chance to hit at point blank. It falls with distance. */
  accuracy: t.num(0.5),
  /** Metres around the point of impact that a shot also hurts; for a unit with no shot, around the target of a blow. */
  splash: t.num(0),
  /** How a shot looks and flies. Lobbed shots fly over friends. */
  shot: t.oneOf('none', 'arrow', 'bullet', 'ball', 'shell', 'stone'),
  shotSpeed: t.num(40),
  lobbed: t.bool(false),
  /** Share of the target's armour a hit ignores. */
  piercing: t.num(0),
  /** Damage multiplier against cavalry. Above 1, the unit also braces against a cavalry charge. */
  antiCavalry: t.num(1),
  /** Damage multiplier of the first blow after a run-up. */
  charge: t.num(1),
  speed: t.num(2),
  morale: t.num(60),
  /** From 0 to 1: how little losses shake the regiment. */
  discipline: t.num(0.5),
  /** Morale a second it takes from enemy regiments close by. */
  fearsome: t.num(0),
  cavalry: t.bool(false),
  vehicle: t.bool(false),
  /** Skirmishers keep their distance: they fall back from enemies closer than half their range, shooting as they go. */
  skirmish: t.bool(false),
  /** Loose order, from 0 to 1: the share of shots at it that miss because there is little to hit. */
  dodge: t.num(0),
  /** Effects (content/effects.kdl) played when it fires, and where its shot lands. */
  fireEffect: t.str(''),
  impactEffect: t.str(''),
  /** Cues (content/audio.kdl) of a shot, of where it lands, and of a melee blow. */
  fireSound: t.ref('cue', ''),
  impactSound: t.ref('cue', ''),
  strikeSound: t.ref('cue', ''),
  /** Cues of the regiment as a whole: the cry it raises when it first comes to blows, and its tread, heard while it marches. */
  crySound: t.ref('cue', ''),
  tread: t.ref('prefab', ''),
  cost: t.int(100),
});

/**
 * A commander: a named general, from history or imagined, who leads one side. What they do comes from their traits
 * (`trait` records); the record itself gives only who they are, their retinue and how far their presence reaches.
 * A `rolled` record is the base of an imagined commander rolled at the muster: the roll brings the name and traits.
 */
export const Leader = defineKind('leader', {
  /** Text ids: the commander's name, the epithet under it and a line about them. */
  name: t.str(''),
  title: t.str(''),
  blurb: t.str(''),
  /** The age they fought in (a text id, as a unit type's `era`), for the muster panel's filter. */
  era: t.str(''),
  order: t.int(0),
  /** The commander's own figure; the rest of the retinue are `retinue` soldiers. */
  prefab: t.ref('prefab', ''),
  retinue: t.ref('unit-type', ''),
  /** Metres from the commander that their aura reaches, before traits. */
  aura: t.num(20),
  /** Morale every regiment of the army loses when the commander falls, before traits. */
  loss: t.num(25),
  /** What any commander's presence gives the men inside the aura: morale, and morale regained a second. */
  morale: t.num(8),
  rally: t.num(1),
  /** Their traits: at most one `plan` or `style`, which sets how the army fights, and the rest. */
  traits: t.list(t.ref('trait', '')),
  /** The base of a rolled commander: not in the list, and its name and traits come with the roll. */
  rolled: t.bool(false),
});

/**
 * A commander's trait. Each one touches the troops it `applies` to, either inside the commander's aura or across the
 * whole army (`within`), and some change how the commander sends the captains in (`plan`, `doctrine`) and what
 * happens when a captain falls. Additive fields add across traits, multipliers multiply.
 */
export const Trait = defineKind('trait', {
  /** Text ids: the trait's name and a line on what it does. */
  name: t.str(''),
  blurb: t.str(''),
  order: t.int(0),
  /** Its kind, for the muster panel and for rolling a commander: a plan or a style sets how the army fights, and a
   * commander has one of them at most; presence works in the aura; army across the army; captains on the officers. */
  group: t.oneOf('plan', 'style', 'presence', 'army', 'captains'),
  /** Where its effects on the troops reach: the commander's aura, or the whole army. */
  within: t.oneOf('aura', 'army'),
  /** Which troops: everyone, foot, horse, guns (lobbed fire), armour (machines that close), shooters (foot and horse
   * with a shot that is not lobbed), fighters (no shot at all) or mobile (horse and armour). */
  applies: t.oneOf('all', 'foot', 'horse', 'guns', 'armour', 'shooters', 'fighters', 'mobile'),
  /** Added to the troops' morale, to morale regained a second, to the chance to hit, and to their discipline. */
  morale: t.num(0),
  rally: t.num(0),
  accuracy: t.num(0),
  discipline: t.num(0),
  /** Multipliers of the troops' blows, seconds between shots, pace, and the weight of a charge. */
  melee: t.num(1),
  reload: t.num(1),
  speed: t.num(1),
  charge: t.num(1),
  /** Metres added to the aura, morale added to what the army loses if the commander falls, and a share added to
   * the points the army may spend. */
  aura: t.num(0),
  loss: t.num(0),
  budget: t.num(0),
  /** Morale a second that enemy regiments inside the commander's aura lose. */
  fear: t.num(0),
  /** Multiplier of the morale the army's regiments lose to their own losses and to friends breaking nearby. */
  shock: t.num(1),
  /** The orders the commander gives the captains who have none at the start of the battle (see `issueOrders` in
   * command.ts), and the army's way of fighting. */
  plan: t.oneOf('none', 'assault', 'envelop', 'concentrate', 'broad-front', 'defend', 'oblique'),
  doctrine: t.oneOf('none', 'steady', 'aggressive', 'flanking'),
  /** Horse and armour ride down men who break, instead of letting them go. */
  pursuit: t.bool(false),
  /** Times in each regiment a fallen captain's place is taken, so the goal is kept. */
  lieutenants: t.int(0),
  /** Multipliers of the morale a regiment loses when its captain falls, and of the seconds a steady army waits. */
  captainShock: t.num(1),
  steadyWait: t.num(1),
});

/** The parts imagined commanders' names are rolled from: given names, family names and epithets. */
export const NamePool = defineKind('name-pool', {
  given: t.list(t.str('')),
  family: t.list(t.str('')),
  /** Text ids of epithets: "the Bold". */
  epithets: t.list(t.str('')),
});

/**
 * The battle rules of one scale of field. Each `battlefield` names the record it uses; a map without one uses
 * `default`.
 */
export const Rules = defineKind('rules', {
  /** Points each army may spend, and the most regiments it may field. */
  budget: t.int(1500),
  regiments: t.int(10),
  /** Half the battlefield's width and depth, in metres: the playing area runs from -half to half across (x) and
   * from -depth to depth along the line of battle (z). */
  half: t.num(50),
  depth: t.num(50),
  /** Each deployment zone runs from `zone-front` metres off the centre line to `zone-back`. */
  zoneFront: t.num(14),
  zoneBack: t.num(46),
  /** Block colours of the two sides, and the colour of their soldiers. */
  blue: t.color('#2f6fd6'),
  red: t.color('#c8392b'),
  /** Seconds before a battle is called on the strength left. */
  timeLimit: t.num(300),
  /** A side quits the field when its strength falls below this share of what it began with; 0 fights to the last. */
  breakAt: t.num(0),
  /** Morale lost when a regiment loses all its men, spread over each man lost. */
  lossShock: t.num(140),
  /** Morale lost when a friendly regiment close by breaks, and how close counts. */
  routShock: t.num(12),
  routRadius: t.num(22),
  /** Morale regained a second while not under attack. */
  recover: t.num(1.5),
  /** Extra damage from the side and from behind, and the morale a blow from behind costs. */
  flank: t.num(1.25),
  rear: t.num(1.6),
  rearShock: t.num(0.6),
  /** Morale at which a routing regiment rallies, if its leader is close and no enemy is. */
  rallyAt: t.num(35),
  /** Share of a braced spearman's blow, times its anti-cavalry, that a charging horseman takes. */
  brace: t.num(0.6),
  /** Morale a charging blow takes from its target's regiment, times the charge multiplier. */
  chargeShock: t.num(1),
  /** Seconds a cavalry soldier must run before its blow counts as a charge. */
  runUp: t.num(1.2),
  /** Chance to hit, per metre the shooter stands above the target. */
  heightAim: t.num(0.015),
  /** Seconds a steady army holds its foot before advancing anyway. */
  steadyWait: t.num(35),
  /** Metres from an enemy at which a regiment's men break formation to fight. */
  engage: t.num(9),
  /** Metres of terrain that one cell of the generated map covers: for slope. */
  slopeStep: t.num(1.5),
  /** Metres across one cell of the ground the pathfinder reads. */
  cell: t.num(2),
  /** Rise per metre of a slope no one can climb, and of one horse and guns cannot. */
  cliff: t.num(1.1),
  steep: t.num(0.7),
  /** How much dearer the pathfinder counts ground for each metre of rise per metre. */
  slopeCost: t.num(2),
  /** Metres of water a man can wade; guns stop at three quarters of it. */
  fordDepth: t.num(0.9),
  /** Buildings and walls up to this tall (metres) are seen and shot over. */
  sightHeight: t.num(2.4),
  /** Metres of deep woods that block sight. */
  woodSight: t.num(10),
  /** Heights of a soldier's eye, a horseman's or a gunner's on a tank, and of the mark shot at. */
  eye: t.num(1.6),
  eyeMounted: t.num(2.4),
  mark: t.num(1.2),
  /** Metres behind a low wall in which a man shelters behind it, and the share of a blow across it that lands. */
  wallReach: t.num(2.5),
  wallMelee: t.num(0.7),
  /** Extra range per metre a shooter stands above its target, up to `height-range-most`. */
  heightRange: t.num(0.02),
  heightRangeMost: t.num(0.3),
  /** Chance to hit, times this, for a lobbed shot at an enemy the shooter cannot see. */
  blindFire: t.num(0.5),
  /** Seconds a regiment of shooters waits with too few men who can see an enemy before moving up, and the share of
   * its men that must see one for it to halt. */
  blindWait: t.num(3),
  sightShare: t.num(0.4),
  /** Metres below its target at which a charge loses its weight, uphill. */
  uphillCharge: t.num(1.5),
  /** Against wavering: metres further an enemy must go before a regiment that has closed with it, or is falling back
   * from it, lets go; and the share of its present target's score a new target must beat to draw it away. */
  settle: t.num(3),
  keepTarget: t.num(0.8),
  /** Seconds between a regiment's looks for its way round obstacles. */
  replan: t.num(1),
  /** Choosing ground to stand on: worth per metre above the enemy (up to 8), per share of shots the ground's cover
   * stops, and cost per metre walked to it. Seconds between looks, and how far a regiment waiting for the enemy
   * moves from where it was set to stand on better ground. */
  postHeight: t.num(1),
  postCover: t.num(12),
  postWalk: t.num(0.12),
  repost: t.num(4),
  /** What seeing the enemy is worth to shooters who have seen nobody for `blind-wait` seconds. */
  postSight: t.num(12),
  postReach: t.num(8),
  /** Captains (see `goal` in content/goals.kdl): a captain's health, times his men's; the morale his regiment loses
   * when he falls; and how close an enemy must come before a regiment without a captain, out of its leader's aura,
   * stirs to fight it. */
  captainHp: t.num(2),
  captainShock: t.num(15),
  aimlessReach: t.num(12),
  /** Holding ground (`hold`): the share of a blow or flat shot from the front that lands on a regiment at its post,
   * less `hold-height` for each metre it stands above the enemy and `hold-cover` times the share of shots its cover or
   * a wall stops, but never below `hold-least`; and how near its post it must be. */
  holdGuard: t.num(0.8),
  holdHeight: t.num(0.05),
  holdCover: t.num(0.5),
  holdLeast: t.num(0.4),
  /** The part of that protection that counts against a blow from the side; from behind, none does. */
  holdFlank: t.num(0.5),
  /** Metres before the regiment, toward the enemy, at which the ground is compared with its own for `hold-height`. */
  holdSlope: t.num(12),
  holdNear: t.num(6),
  /** How far from the point it was given a regiment moves to stand on better ground. */
  holdPost: t.num(4),
  /**
   * The same for shooters holding by their commander's plan who have seen nobody for `blind-wait` seconds: they step
   * out this far to find a view. Ground the player told them to hold they keep to, view or no view.
   */
  holdLook: t.num(24),
  /** Metres from its point within which a holding regiment goes to help a friend at grips with an enemy, and how many
   * times further the horse go. */
  support: t.num(26),
  supportHorse: t.num(1.6),
  /** Metres from its goal's point at which a regiment counts as there. */
  arrive: t.num(4),
  /** A commander's own orders to hold lapse, and the army advances, once the enemy's strength still fighting falls
   * below this share of the army's own. */
  generalAdvance: t.num(0.6),
});

/**
 * A strategic goal a regiment's captain can be given at the muster, with a point on the field. It holds while the
 * captain lives; when he falls the regiment forgets it. `does` is how the regiment pursues it:
 * - `hold`: march to the point and keep the best ground by it, fighting enemies that come within `reach` metres of it
 *   and helping friends attacked close by. At its post it is hard to hurt from the front (the rules' `hold-*`).
 * - `strike`: go for whichever enemy regiment stands nearest the point, and on to the next nearest when it is gone.
 * - `flank`: march by way of the point, fighting only what blocks the road, then fall on the enemy from there.
 */
export const Goal = defineKind('goal', {
  /** Text ids: the order's name on its button, and a line on what it does. */
  name: t.str(''),
  blurb: t.str(''),
  order: t.int(0),
  does: t.oneOf('hold', 'strike', 'flank'),
  /** Metres round the point: the ground a `hold` keeps, the distance at which a `flank` march counts as there. */
  reach: t.num(18),
});

/**
 * An age of war (a unit type's `era`): its place in time, and how its battles sound. See content/audio.kdl.
 */
export const Era = defineKind('era', {
  /** Later ages have higher numbers: a field with armies of two ages hears the later one. */
  order: t.int(0),
  /** The music of its muster and battle, whose layers follow the fighting. */
  music: t.ref('music', ''),
  /** A prefab with the din of its battles, on the field from the start of a battle to its end. */
  din: t.ref('prefab', ''),
});

/** How the battlefield sounds, whatever the age. The game reads the record `default` (content/audio.kdl). */
export const Soundscape = defineKind('soundscape', {
  /** A prefab set on every map when it loads: the wind, and the echo of the place. */
  air: t.ref('prefab', ''),
  /** Cues of the battle itself: it begins, a regiment breaks, and it is over. */
  begin: t.ref('cue', ''),
  rout: t.ref('cue', ''),
  victory: t.ref('cue', ''),
  /** A regiment rallies, an army goes forward as one, and a commander falls. */
  rally: t.ref('cue', ''),
  advance: t.ref('cue', ''),
  leaderFell: t.ref('cue', ''),
  /** The page's own: a button pressed, a block set down, and an order refused. */
  press: t.ref('cue', ''),
  place: t.ref('cue', ''),
  refuse: t.ref('cue', ''),
  /** The music once the battle is over. */
  after: t.ref('music', ''),
  /** The share of fighting regiments in contact at which the music rises to `fight`, and below which it falls back. */
  fightAt: t.num(0.25),
  fightUntil: t.num(0.12),
  /** Every cue the troops use. The engine makes the sounds that a level's content leads to before the level starts, and
   * nothing in a level says which troops the players will pick. */
  cues: t.list(t.ref('cue', '')),
});

/** A map the players can fight on: its level has the same id. */
export const Battlefield = defineKind('battlefield', {
  /** Text ids: the map's name in the list, and a line about it. */
  name: t.str(''),
  blurb: t.str(''),
  order: t.int(0),
  /** The rules record for this scale of field, and the camera that looks over it. */
  rules: t.ref('rules', 'default'),
  camera: t.str('field'),
});

/** A historic army: who leads it, which side it musters on, and where each regiment stands. */
export const ArmyList = defineKind('army', {
  /** The field it fought on, its side there (0 blue, 1 red) and a text id for its name. */
  field: t.ref('battlefield', ''),
  team: t.int(0),
  name: t.str(''),
  leader: t.ref('leader', ''),
  /** Where the leader's retinue stands; 0 and 0 put it at the back of the zone. */
  leaderX: t.num(0),
  leaderZ: t.num(0),
  /** Each regiment's type and place, and its captain's goal (a `goal` id, or none) and the goal's point. */
  regiments: t.list(t.struct({
    type: t.ref('unit-type', ''), x: t.num(0), z: t.num(0), goal: t.str(''), gx: t.num(0), gz: t.num(0),
  }, { args: ['type', 'x', 'z'] }), { each: 'regiment' }),
});

/**
 * A kind of ground on a generated battlefield (`groundTypeAt` in terrain.ts names one): how it looks, and what it
 * does to men crossing or fighting on it. `slow` is the share of their pace men keep on it, `cover` the share of
 * shots that still hit them there; open ground is 1 and 1.
 */
export const GroundType = defineKind('ground', {
  /** Text id of its name, for the HUD and the map legend. */
  name: t.str(''),
  color: t.color('#5e8a3a'),
  slow: t.num(1),
  cover: t.num(1),
  /** Further shares of pace for horsemen, and for guns and machines, on top of `slow`. */
  horse: t.num(1),
  wheels: t.num(1),
  /** Whether it blocks sight, as a forest does. */
  hides: t.bool(false),
  /**
   * What grows or lies on it, only for the look (src/page/dressing.ts): `density` plants or stones in 100 square metres, each
   * about `width` by `height` metres, lighter or darker than the ground by `shade`, or of a colour of their own.
   * `row` sets them in rows that many metres apart, as crops stand.
   */
  dress: t.list(t.struct({
    kind: t.oneOf('blade', 'stone', 'flower'), density: t.num(5), width: t.num(0.3), height: t.num(0.5), shade: t.num(-0.06),
    color: t.maybe(t.color()), row: t.num(0),
  }, { args: ['kind'] }), { each: 'dress' }),
});

/**
 * The look of a battlefield: colours that stand in for the grounds' own on maps of this biome, and the water's.
 * The ground's shape and which grounds it has are the level's `generate "battlefield"` settings.
 */
export const Biome = defineKind('biome', {
  /** Water's colour where it is shallow and where it is deep, and how much of the bed shows through it. */
  shallow: t.color('#4f8fa8'),
  deep: t.color('#1f4f73'),
  clarity: t.num(0.25),
  /** How much lighter the high ground is drawn, and how much each facet's colour may vary, from 0 to 1. */
  lift: t.num(0.12),
  speckle: t.num(0.06),
  /** How much broad patches of the ground differ in lightness, from 0 to 1. */
  patches: t.num(0.05),
  /** The trees of the woods beyond the field's edge, which only the eye reaches: their crowns' shape and colour. */
  woods: t.oneOf('crown', 'fir'),
  woodsColor: t.color('#44803a'),
  /** The effect (content/effects.kdl) that running horses and wheels raise from the ground. */
  dust: t.str('dust'),
  /** Colours for some grounds on this biome's maps: `tint "grass" "#9aa86a"`. */
  tints: t.list(t.struct({ ground: t.str(''), color: t.color('#5e8a3a') }, { args: ['ground', 'color'] }), { each: 'tint' }),
});

/**
 * Where the page's "Report a bug" button files issues (content/report.kdl): the address of a new GitHub issue, and
 * the labels it is given (commas between). The `github` record is the one used; without it there is no issue button.
 */
export const BugReport = defineKind('bug-report', {
  issues: t.str(''),
  labels: t.str(''),
});
