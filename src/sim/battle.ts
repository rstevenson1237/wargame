// The battle: blocks break into soldiers, regiments choose targets and keep formation, soldiers move, shoot and
// fight, shots fly, morale breaks and the field is decided. One system runs the whole step, `speed` times a tick, so
// a faster battle is the same battle. Structural changes (spawns, despawns) apply when the system returns, so within
// a tick a fallen soldier is known by `hp <= 0` and a landed shot by `time < 0`.

import { Quaternion, Vector3 } from 'three';
import {
  defineResource, defineSystem, Parent, sameAtan2, sameCos, sameHypot, sameSin, setEulerYXZ, setYaw, SpatialHash,
  Transform, wrapAngle, type DataOf, type Entity, type World,
} from 'display-engine/core';
import { Shape } from 'display-engine/scene';
import { EffectRequested } from 'display-engine/effects/sim';
import { SoundRequested } from 'display-engine/audio';
import { soundscapeOf } from './soundscape.ts';
import {
  Battle, BattleBegun, BattleOver, Begin, CaptainFell, CaptainPromoted, Destroyed, Fallen, GeneralAdvance, GoalReached, LeaderFell, OrdersGiven,
  Rallied, Regiment, Routed, SetSpeed, Shell, Soldier,
} from './components.ts';
import {
  captainSlot, dropChildren, facingOf, footprint, goalOf, groundY, leaderOf, rulesOf, unitOf, type RulesData,
  type UnitData,
} from './muster.ts';
import { commandOf, issueOrders } from './command.ts';
import {
  canSee, forgetGround, groundOf, mobilityOf, type Mobility, pushOutOfBoxes, wallCover, type Footing, type GroundMap,
} from './ground.ts';

type RegimentData = NonNullable<ReturnType<typeof regimentOf>>;
type SoldierData = NonNullable<ReturnType<typeof soldierOf>>;

const regimentOf = (world: World, e: Entity) => world.get(e, Regiment);
const soldierOf = (world: World, e: Entity) => world.get(e, Soldier);

/** Rebuilt every step and never saved: who stands where, by side, and each regiment's tally this step. */
export const BattleCache = defineResource('BattleCache', () => ({
  hashes: [new SpatialHash(8), new SpatialHash(8)],
  tally: new Map<Entity, { sx: number; sz: number; fighting: number; all: number }>(),
  /** Each regiment's living men, so a shooter can look over its target regiment without searching the field. */
  members: new Map<Entity, Entity[]>(),
  /** Every living soldier where it stands after moving, for keeping bodies apart. */
  bodies: new SpatialHash(1.5),
  /** How many shooters of each regiment had an enemy in sight this step. */
  sighted: new Map<Entity, number>(),
  /** Each side's strength still fighting (see `strengthOf`), as tallied this step. */
  strength: [0, 0],
}));

/** A formation place, from the front left, as an offset from the anchor of a block facing `facing`. */
export function slotOffset(u: UnitData, slot: number, facing: number, out = { x: 0, z: 0 }): { x: number; z: number } {
  const cols = Math.max(1, Math.min(u.columns, u.men));
  const rows = Math.ceil(u.men / cols);
  const lx = ((slot % cols) - (cols - 1) / 2) * u.spacing;
  const lz = ((rows - 1) / 2 - Math.floor(slot / cols)) * u.spacing;
  const s = sameSin(facing), c = sameCos(facing);
  out.x = c * lx + s * lz;
  out.z = -s * lx + c * lz;
  return out;
}

/** Asks for a cue, at an entity when one is given; nothing for ''. */
function sound(world: World, cue: string, entity: Entity = 0): void {
  if (cue !== '') world.emit(SoundRequested, { cue, entity });
}

const fighting = (r: RegimentData): boolean => r.status !== 'routing' && r.status !== 'destroyed' && r.status !== 'block';
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The commander's bonuses for a regiment's men, inside the aura or out of it. */
const modsOf = (world: World, r: { team: number; type: string; inspired: boolean }) =>
  commandOf(world, r.team).mods(r.type, r.inspired);

/** The leader's regiment of a side, if it still has men. */
function leaderRegiment(world: World, team: number): Entity {
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.team === team && r.leader !== '' && r.status !== 'destroyed') return e;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Begin: blocks to soldiers.

function begin(world: World): void {
  const battle = world.resource(Battle);
  const rules = rulesOf(world);
  const at = { x: 0, z: 0 };
  // The ground is built afresh, now the terrain and buildings have surely settled.
  forgetGround(world);
  const map = groundOf(world);
  // The commanders give their captains their orders, before the blocks become men.
  const ordered = [0, 1].map((team) => issueOrders(world, team, rules, (type) => unitOf(world, type)));
  for (const e of world.query(Regiment, Transform)) {
    const r = world.get(e, Regiment)!;
    if (r.status !== 'block') continue;
    const u = unitOf(world, r.type);
    const color = r.team === 0 ? rules.blue : rules.red;
    dropChildren(world, e);
    world.remove(e, Shape);
    r.men = r.alive = u.men;
    const command = commandOf(world, r.team);
    r.morale = u.morale + command.mods(r.type, false).morale;
    r.status = 'holding';
    r.cx = r.ax = r.wx = r.deployX;
    r.cz = r.az = r.wz = r.deployZ;
    r.px = r.deployX; r.pz = r.deployZ; r.repost = 0;
    r.quiet = 0;
    r.facing = facingOf(r.team);
    const worth = u.cost > 0 ? u.cost : RETINUE_WORTH * u.men;
    if (r.team === 0) battle.blueStart += worth; else battle.redStart += worth;
    // Every regiment but a leader's retinue has a captain: a hardier man in the middle of it, under a pennon.
    const captain = r.leader === '' ? captainSlot(u) : -1;
    r.captain = r.pennon = 0;
    r.lost = false;
    r.heirs = captain >= 0 ? command.lieutenants : 0;
    // A regiment set to hold the ground it musters on is there already: no news of it.
    r.reached = r.goal !== '' && goalOf(world, r.goal).does === 'hold' && sameHypot(r.goalX - r.deployX, r.goalZ - r.deployZ) <= rules.arrive;
    for (let slot = 0; slot < u.men; slot++) {
      slotOffset(u, slot, r.facing, at);
      // A place that falls in a building is moved out to its wall.
      pushOutOfBoxes(map, r.ax + at.x, r.az + at.z, u.radius, way);
      const x = way.x, z = way.z;
      const prefab = slot === 0 && r.leader !== '' ? leaderOf(world, r.leader).prefab : u.prefab;
      const man = world.instantiate(prefab,
        Transform.with({ position: new Vector3(x, groundY(world, x, z), z), rotation: setYaw(new Quaternion(), r.facing) }),
        Shape.with({ color }),
        Soldier.with({
          regiment: e, team: r.team, type: r.type, slot, hp: slot === captain ? u.hp * rules.captainHp : u.hp,
          wait: world.random() * Math.max(u.reload, u.swing), look: slot % 8,
        }));
      if (slot === captain) {
        r.captain = man;
        r.pennon = world.instantiate(u.cavalry || u.vehicle ? 'captain-mounted' : 'captain', Parent.with({ entity: man }), Shape.with({ color }));
      }
    }
    world.instantiate('banner', Parent.with({ entity: e }), Shape.with({ color }));
  }
  battle.phase = 'battle';
  battle.time = 0;
  world.emit(BattleBegun, {});
  ordered.forEach((count, team) => { if (count > 0) world.emit(OrdersGiven, { team, plan: commandOf(world, team).plan, count }); });
  sound(world, soundscapeOf(world).begin);
}

// ---------------------------------------------------------------------------------------------------------------
// Regiments: tally, morale, orders and the anchor.

function tally(world: World): void {
  const cache = world.resource(BattleCache);
  cache.tally.clear();
  for (const list of cache.members.values()) list.length = 0;
  cache.hashes[0]!.clear();
  cache.hashes[1]!.clear();
  cache.strength[0] = cache.strength[1] = 0;
  for (const e of world.query(Soldier, Transform)) {
    const s = world.get(e, Soldier)!;
    if (s.hp <= 0) continue;
    const p = world.get(e, Transform)!.position;
    let t = cache.tally.get(s.regiment);
    if (t === undefined) cache.tally.set(s.regiment, (t = { sx: 0, sz: 0, fighting: 0, all: 0 }));
    t.all++;
    if (!s.routing) {
      t.fighting++; t.sx += p.x; t.sz += p.z;
      const u = unitOf(world, s.type);
      cache.strength[s.team]! += u.cost > 0 ? u.cost / u.men : RETINUE_WORTH;
    }
    let list = cache.members.get(s.regiment);
    if (list === undefined) cache.members.set(s.regiment, (list = []));
    list.push(e);
    cache.hashes[s.team]!.insert(e, p.x, p.z);
  }
}

const footing: Footing = { slow: 1, cover: 1 };

function shake(world: World, r: RegimentData, amount: number): void {
  const discipline = clamp(unitOf(world, r.type).discipline + modsOf(world, r).discipline, 0, 1);
  r.morale -= amount * (1 - discipline * 0.6);
}

function rout(world: World, e: Entity, r: RegimentData, rules: RulesData): void {
  r.status = 'routing';
  r.brokeAt = world.resource(Battle).time;
  dropChildren(world, e);
  for (const s of world.query(Soldier)) {
    const d = world.get(s, Soldier)!;
    if (d.regiment === e) d.routing = true;
  }
  world.emit(Routed, { regiment: e, team: r.team, type: r.type });
  sound(world, soundscapeOf(world).rout);
  for (const o of world.query(Regiment)) {
    const f = world.get(o, Regiment)!;
    if (o === e || f.team !== r.team || !fighting(f)) continue;
    const dx = f.cx - r.cx, dz = f.cz - r.cz;
    if (dx * dx + dz * dz <= rules.routRadius * rules.routRadius) shake(world, f, rules.routShock * commandOf(world, f.team).shock);
  }
}

function destroy(world: World, e: Entity, r: RegimentData): void {
  const battle = world.resource(Battle);
  r.status = 'destroyed';
  if (r.brokeAt < 0) r.brokeAt = battle.time;
  dropChildren(world, e);
  world.emit(Destroyed, { regiment: e, team: r.team, type: r.type });
  if (r.leader === '') return;
  if (r.team === 0) battle.blueLeaderFell = true; else battle.redLeaderFell = true;
  world.emit(LeaderFell, { team: r.team, leader: r.leader });
  sound(world, soundscapeOf(world).leaderFell);
  const loss = commandOf(world, r.team).loss;
  for (const o of world.query(Regiment)) {
    const f = world.get(o, Regiment)!;
    if (f.team === r.team && fighting(f)) shake(world, f, loss);
  }
}

/**
 * The regiment's captain has fallen or fled. If the commander's lieutenants have one left in it, the man standing
 * nearest the regiment's middle takes up the pennon and the goal; the regiment is shaken half as much. Otherwise its
 * goal is lost with him, and from now on, away from its leader's aura, it fights without purpose (see `regiments`).
 */
function loseCaptain(world: World, e: Entity, r: RegimentData, rules: RulesData): void {
  if (world.isAlive(r.pennon)) world.despawn(r.pennon);
  r.pennon = 0;
  const shock = rules.captainShock * commandOf(world, r.team).captainShock;
  const heir = r.heirs > 0 ? heirOf(world, e, r) : 0;
  if (heir !== 0) {
    r.heirs--;
    r.captain = heir;
    const u = unitOf(world, r.type);
    const color = r.team === 0 ? rules.blue : rules.red;
    r.pennon = world.instantiate(u.cavalry || u.vehicle ? 'captain-mounted' : 'captain', Parent.with({ entity: heir }), Shape.with({ color }));
    shake(world, r, shock * 0.5);
    world.emit(CaptainPromoted, { regiment: e, team: r.team, type: r.type });
    return;
  }
  r.lost = true;
  shake(world, r, shock);
  world.emit(CaptainFell, { regiment: e, team: r.team, type: r.type, goal: r.goal });
}

/** The man of a regiment, on his feet and not running, who stands nearest its middle: the next captain. */
function heirOf(world: World, e: Entity, r: RegimentData): Entity {
  let best = 0, bestD = Infinity;
  for (const m of world.resource(BattleCache).members.get(e) ?? []) {
    const s = world.get(m, Soldier)!;
    if (s.hp <= 0 || s.routing) continue;
    const p = world.get(m, Transform)!.position;
    const d = sameHypot(p.x - r.cx, p.z - r.cz);
    if (d < bestD) { bestD = d; best = m; }
  }
  return best;
}

/** A regiment comes to its goal's point: once only. */
function arrive(world: World, e: Entity, r: RegimentData): void {
  r.reached = true;
  world.emit(GoalReached, { regiment: e, team: r.team, type: r.type, goal: r.goal });
}

/** The fighting enemy regiment of `team` standing nearest (x, z), within `reach` metres, or 0. */
function nearestTo(world: World, list: readonly Entity[], team: number, x: number, z: number, reach: number): Entity {
  let best = 0, bestD = reach;
  for (const o of list) {
    const f = world.get(o, Regiment)!;
    if (f.team === team || !fighting(f)) continue;
    const d = sameHypot(f.cx - x, f.cz - z);
    if (d <= bestD) { bestD = d; best = o; }
  }
  return best;
}

/**
 * For a regiment that holds its ground: the nearest enemy at grips with a friend, within the rules' `support` metres
 * of the point it holds (horse, who are the reserve, go further), or 0.
 */
function neighbourInNeed(world: World, rules: RulesData, list: readonly Entity[], r: RegimentData, u: UnitData): Entity {
  const reach = rules.support * (u.cavalry ? rules.supportHorse : 1) + (r.target !== 0 && r.status !== 'holding' ? rules.settle : 0);
  let best = 0, bestD = Infinity;
  for (const o of list) {
    const f = world.get(o, Regiment)!;
    if (f.team === r.team || !fighting(f) || sameHypot(f.cx - r.goalX, f.cz - r.goalZ) > reach) continue;
    const d = sameHypot(f.cx - r.cx, f.cz - r.cz);
    if (d >= bestD) continue;
    const fd = footprint(unitOf(world, f.type)).d;
    const attacked = list.some((g) => {
      const m = world.get(g, Regiment)!;
      return m !== r && m.team === r.team && fighting(m)
        && sameHypot(m.cx - f.cx, m.cz - f.cz) < rules.engage + (fd + footprint(unitOf(world, m.type)).d) / 2;
    });
    if (attacked) { bestD = d; best = o; }
  }
  return best;
}

/** True for a regiment that has its ground to hold and has reached it, under a captain who still stands. */
const atPost = (world: World, r: RegimentData): boolean =>
  r.goal !== '' && !r.lost && r.reached && fighting(r) && goalOf(world, r.goal).does === 'hold';

/**
 * True for foot who meet an enemy at the post they hold: they keep their ranks there and strike at who comes within
 * reach, and do not run out, down the hill or round the wall, to meet him.
 */
function receives(world: World, rules: RulesData, r: RegimentData, u: UnitData): boolean {
  if (u.ranged > 0 || u.cavalry || !atPost(world, r) || sameHypot(r.cx - r.px, r.cz - r.pz) > rules.holdNear) return false;
  const f = world.get(r.target, Regiment);
  return f === undefined || unitOf(world, f.type).ranged === 0;
}

/**
 * The share of a blow or flat shot that lands on a man (at b) of a regiment holding its ground against
 * an enemy (at a). A regiment that keeps its point under its captain has had time to make ready, and the ground adds
 * to it: height above the enemy, the cover it stands in, a wall before it (`sheltered`). It counts in full
 * from the front, in part (`hold-flank`) from the side and not at all from behind (`bonus` says which), so going round
 * such a regiment is the way to beat it; nor does it count once the regiment leaves its post.
 */
function holdGuard(world: World, rules: RulesData, r: RegimentData, u: UnitData, a: Vector3, b: Vector3, sheltered: boolean, bonus: number): number {
  if (bonus >= rules.rear || !atPost(world, r) || sameHypot(r.cx - r.px, r.cz - r.pz) > rules.holdNear) return 1;
  const cover = 1 - groundOf(world).footing(mobilityOf(u), b.x, b.z, footing).cover;
  // The rise is taken from the ground the enemy comes up from, not from the man a step below.
  const dx = a.x - b.x, dz = a.z - b.z;
  const k = Math.max(1, rules.holdSlope / Math.max(0.001, sameHypot(dx, dz)));
  const rise = clamp(b.y - Math.min(a.y, groundY(world, b.x + dx * k, b.z + dz * k)), 0, 8);
  const guard = rules.holdGuard - rules.holdHeight * rise - rules.holdCover * Math.max(cover, sheltered ? 0.5 : 0);
  const most = clamp(guard, rules.holdLeast, 1);
  return bonus > 1 ? 1 - (1 - most) * rules.holdFlank : most;
}

/** True while a regiment's captain is on the field and on his feet. */
function captainStands(world: World, r: RegimentData): boolean {
  const c = world.get(r.captain, Soldier);
  return c !== undefined && c.hp > 0;
}

/** How much a regiment would rather fight `t` than its nearest enemy: lower is keener. */
function preference(u: UnitData, tu: UnitData, t: RegimentData, doctrine: string): number {
  let w = 1;
  if (u.cavalry && tu.ranged > 0) w *= doctrine === 'flanking' ? 0.5 : 0.8;
  if (u.cavalry && tu.antiCavalry > 1) w *= 1.7;
  if (u.antiCavalry > 1 && tu.cavalry) w *= 0.7;
  if (u.ranged > 0 && tu.vehicle && u.piercing < 0.5) w *= 1.5;
  if (t.leader !== '') w *= 1.4;
  return w;
}

function regiments(world: World, dt: number, rules: RulesData): void {
  const cache = world.resource(BattleCache);
  const battle = world.resource(Battle);
  const leaders = [leaderRegiment(world, 0), leaderRegiment(world, 1)];
  const list = world.query(Regiment, Transform).entities();
  for (const e of list) {
    const r = world.get(e, Regiment)!;
    if (r.status === 'destroyed' || r.status === 'block') continue;
    const t = cache.tally.get(e);
    r.alive = t?.all ?? 0;
    if (r.alive === 0) { destroy(world, e, r); continue; }
    if (r.captain !== 0 && !r.lost && !captainStands(world, r)) loseCaptain(world, e, r, rules);
    if (t!.fighting > 0) {
      r.cx = t!.sx / t!.fighting;
      r.cz = t!.sz / t!.fighting;
      const pos = world.get(e, Transform)!.position;
      pos.set(r.cx, groundY(world, r.cx, r.cz), r.cz);
    }
  }
  for (const e of list) {
    const r = world.get(e, Regiment)!;
    if (r.status === 'destroyed' || r.status === 'block') continue;
    const u = unitOf(world, r.type);
    const command = commandOf(world, r.team);
    const lr = leaders[r.team]!;
    const lrd = lr === 0 ? undefined : world.get(lr, Regiment)!;
    r.inspired = false;
    if (lrd !== undefined && lrd.status !== 'routing') {
      const dx = r.cx - lrd.cx, dz = r.cz - lrd.cz;
      r.inspired = dx * dx + dz * dz <= command.aura * command.aura;
    }
    const mods = command.mods(r.type, r.inspired);
    r.quiet += dt;
    r.repost -= dt;
    const top = u.morale + mods.morale;
    // A dreaded enemy commander close by: the men near them lose heart.
    const foe = commandOf(world, 1 - r.team);
    const fr = leaders[1 - r.team]!;
    const frd = fr === 0 || foe.fear <= 0 ? undefined : world.get(fr, Regiment)!;
    if (frd !== undefined && fighting(frd) && r.status !== 'routing' && sameHypot(r.cx - frd.cx, r.cz - frd.cz) <= foe.aura) {
      shake(world, r, foe.fear * dt);
    }
    /** Horse and armour of a commander who pursues ride down men who break. */
    const pursue = command.pursuit && (u.cavalry || (u.vehicle && !u.lobbed));

    // Nearest enemy regiments: for fear, rallying and the target.
    let best = 0, bestScore = Infinity, nearest = Infinity, nearestE = 0;
    // The nearest enemy that would close to fight (foot or horse, not shooters standing off): skirmishers fall back from it.
    let threat = Infinity, threatX = 0, threatZ = 0;
    for (const o of list) {
      const f = world.get(o, Regiment)!;
      if (f.team === r.team) continue;
      if (!fighting(f)) {
        // A broken regiment still on the field: worth riding down for a pursuer, close enough, and nothing else.
        if (!pursue || f.status !== 'routing' || f.alive === 0 || r.status === 'routing') continue;
        const d = sameHypot(f.cx - r.cx, f.cz - r.cz);
        if (d < 40 && d * 0.8 < bestScore) { bestScore = d * 0.8; best = o; }
        continue;
      }
      const dx = f.cx - r.cx, dz = f.cz - r.cz;
      const d = sameHypot(dx, dz);
      if (d < nearest) { nearest = d; nearestE = o; }
      const fu = unitOf(world, f.type);
      if ((fu.ranged === 0 || fu.cavalry) && d < threat) { threat = d; threatX = f.cx; threatZ = f.cz; }
      if (fu.fearsome > 0 && d < 16 && r.status !== 'routing') shake(world, r, fu.fearsome * dt);
      // The regiment it is already going for keeps it unless another is clearly better: two of much the same worth
      // would otherwise pull it this way and that, tick by tick.
      const score = d * preference(u, fu, f, command.doctrine) * (o === r.target ? rules.keepTarget : 1);
      if (score < bestScore) { bestScore = score; best = o; }
    }

    if (r.status === 'routing') {
      if (r.inspired && !r.rallied && nearest > 14) {
        r.morale += (rules.recover + mods.rally) * 2 * dt;
        if (r.morale >= rules.rallyAt) {
          r.status = 'holding';
          r.rallied = true;
          r.ax = r.cx;
          r.az = r.cz;
          for (const s of world.query(Soldier)) {
            const d = world.get(s, Soldier)!;
            if (d.regiment === e) d.routing = false;
          }
          world.instantiate('banner', Parent.with({ entity: e }), Shape.with({ color: r.team === 0 ? rules.blue : rules.red }));
          world.emit(Rallied, { regiment: e, team: r.team, type: r.type });
          sound(world, soundscapeOf(world).rally, e);
        }
      }
      continue;
    }
    if (r.quiet > 3) r.morale = Math.min(top, r.morale + (rules.recover + mods.rally) * dt);
    if (r.morale <= 0) { rout(world, e, r, rules); continue; }

    // The captain's goal, while he stands. Without him the goal is gone; inside the leader's aura the leader takes
    // the regiment in hand and it fights by the army's doctrine, but away from it the regiment has no purpose.
    // The commander's own orders to hold lapse once the enemy is beaten down: a general advance.
    if (r.planned && r.goal !== '' && cache.strength[1 - r.team]! < rules.generalAdvance * cache.strength[r.team]!
      && goalOf(world, r.goal).does === 'hold') {
      r.goal = '';
      r.planned = false;
      if (!(r.team === 0 ? battle.blueAdvanced : battle.redAdvanced)) {
        if (r.team === 0) battle.blueAdvanced = true; else battle.redAdvanced = true;
        world.emit(GeneralAdvance, { team: r.team });
        sound(world, soundscapeOf(world).advance);
      }
    }
    const order = r.lost || r.goal === '' ? undefined : goalOf(world, r.goal);
    /** Where the regiment goes instead of at an enemy: its goal's point, or the ground it stands on. */
    let march: { x: number; z: number } | undefined;
    // A regiment already at grips, or falling back, counts the enemy as close a little further out, so that it does
    // not turn back to its goal the moment the enemy is a step beyond the line, and round again the next.
    const held = r.status === 'engaged' || r.status === 'withdrawing' ? rules.settle : 0;
    const close = nearestE !== 0 && nearest < rules.engage + held + (footprint(u).d + footprint(unitOf(world, world.get(nearestE, Regiment)!.type)).d) / 2;
    // Skirmishers falling back keep at it until the enemy is well away, rather than march back into it.
    const fleeing = u.skirmish && u.ranged > 0 && threat < skirmishGap(u, r);
    if (r.lost && !r.inspired) {
      // Without purpose: they fight what comes close, the nearest first, and otherwise stand where they are. Once at it
      // they let the enemy get a little further off before they stop, or they would start and stop at the edge.
      best = nearest <= rules.aimlessReach + held ? nearestE : 0;
      if (best === 0) march = { x: r.ax, z: r.az };
    } else if (order !== undefined) {
      const gpx = r.goalX, gpz = r.goalZ;
      if (order.does === 'strike') {
        // The enemy regiment nearest the point, whatever else is about.
        best = nearestTo(world, list, r.team, gpx, gpz, Infinity);
        // But an enemy at its throat on the way there is fought first, not marched past.
        if (close && best !== nearestE && u.ranged === 0) best = nearestE;
      } else if (order.does === 'hold') {
        // Anyone on the ground it holds, then anyone at its throat; else to the ground, and stay there.
        best = nearestTo(world, list, r.team, gpx, gpz, order.reach + (r.target !== 0 && r.status !== 'holding' ? rules.settle : 0));
        // Foot let an enemy who means to close come to them, and meet the blow at their post; they go out only against
        // one who stands off and shoots.
        const inReach = best;
        // An enemy across a wall is not at grips yet: they stay behind it.
        const near = close && (u.ranged > 0 || groundOf(world).clearLine(mobilityOf(u), r.cx, r.cz, world.get(nearestE, Regiment)!.cx, world.get(nearestE, Regiment)!.cz));
        if (best !== 0 && !near && u.ranged === 0 && !u.cavalry && unitOf(world, world.get(best, Regiment)!.type).ranged === 0) best = 0;
        if (best === 0 && (near || fleeing)) best = nearestE;
        // Shooters who hold fire together at the nearest enemy in range, from where they stand. Ones who see nobody keep
        // to their post, and look for a better one close by.
        if (best === 0 && u.ranged > 0 && nearest <= u.range * 0.95 && (u.lobbed || r.blind <= rules.blindWait)
          && sameHypot(r.cx - r.px, r.cz - r.pz) <= rules.holdNear) best = nearestE;
        // Nobody on its own ground: it goes to help a neighbour who is attacked, and comes back afterwards.
        if (best === 0 && u.ranged === 0 && (inReach === 0 || u.cavalry)) best = neighbourInNeed(world, rules, list, r, u);
        if (best === 0) {
          // It stands on the best ground by its point: a rise, a wood's edge, behind a wall.
          // Shooters with nobody in sight step out further, to where they can see the enemy, and stay there while it
          // serves; but not from ground the player chose for them.
          const looks = r.planned && u.ranged > 0 && !u.lobbed;
          if (sameHypot(r.px - gpx, r.pz - gpz) > (looks ? rules.holdLook : rules.holdPost) + 0.1) { r.px = gpx; r.pz = gpz; r.repost = 0; }
          const out = looks && r.blind <= rules.blindWait && sameHypot(r.px - gpx, r.pz - gpz) > rules.holdPost + 0.1;
          if (r.repost <= 0 && nearestE !== 0 && !out) {
            waitingPost(world, rules, r, u, world.get(nearestE, Regiment)!, gpx, gpz, looks && r.blind > rules.blindWait ? rules.holdLook : rules.holdPost);
            r.repost = rules.repost;
          }
          march = { x: r.px, z: r.pz };
        }
        if (!r.reached && (sameHypot(r.cx - gpx, r.cz - gpz) <= rules.arrive || sameHypot(r.cx - r.px, r.cz - r.pz) <= rules.arrive && sameHypot(r.px - gpx, r.pz - gpz) <= rules.holdPost + 0.1)) arrive(world, e, r);
      } else {
        // On the road to the point: fight only what blocks it. Once there, the regiment falls on the enemy.
        if (!r.reached && sameHypot(r.cx - gpx, r.cz - gpz) <= order.reach) arrive(world, e, r);
        if (!r.reached) march = close || fleeing ? undefined : { x: gpx, z: gpz };
        if (!r.reached && (close || fleeing)) best = nearestE;
      }
    }

    r.target = best;
    // What it faces: its target, or the nearest enemy while it marches or stands.
    const look = best !== 0 ? best : march !== undefined ? nearestE : 0;
    if (look === 0) { r.status = 'holding'; continue; }
    const f = world.get(look, Regiment)!;
    const fu = unitOf(world, f.type);
    let dx = f.cx - r.cx, dz = f.cz - r.cz;
    const d = Math.max(0.001, sameHypot(dx, dz));
    // Once at grips, it stays at grips until the enemy is a little further off than where it closed.
    const contact = rules.engage + (footprint(u).d + footprint(fu).d) / 2 + (r.status === 'engaged' ? rules.settle : 0);
    const doctrine = command.doctrine;
    let gx = r.ax, gz = r.az;

    if (march !== undefined) {
      gx = march.x; gz = march.z;
      const far = sameHypot(gx - r.cx, gz - r.cz) > rules.arrive;
      r.status = far ? 'advancing' : 'holding';
      // On the march it faces the way it goes; there, it faces the enemy.
      if (far) { dx = gx - r.cx; dz = gz - r.cz; }
    } else if (r.leader !== '') {
      // The leader keeps behind the army's middle, where the aura reaches most regiments.
      let sx = 0, sz = 0, n = 0;
      for (const o of list) {
        const g = world.get(o, Regiment)!;
        if (g.team !== r.team || g.leader !== '' || !fighting(g)) continue;
        sx += g.cx; sz += g.cz; n++;
      }
      if (n > 0) { gx = sx / n; gz = sz / n + (r.team === 0 ? 9 : -9); }
      r.status = nearest < contact ? 'engaged' : 'holding';
    } else if (u.ranged > 0) {
      if (u.skirmish && threat < skirmishGap(u, r)) {
        // Fall back from it, shooting as they go, but not off the field.
        const ax = r.cx - threatX, az = r.cz - threatZ;
        const ad = Math.max(0.001, sameHypot(ax, az));
        const wantX = r.cx + (ax / ad) * 12, wantZ = r.cz + (az / ad) * 12;
        gx = clamp(wantX, -rules.half + 6, rules.half - 6);
        gz = clamp(wantZ, -rules.depth + 6, rules.depth - 6);
        // Pinned against an edge: slide along it, away from the threat, rather than wait to be caught.
        if (Math.abs(gz - wantZ) > 3) gx = clamp(r.cx + (r.cx >= threatX ? 12 : -12), -rules.half + 6, rules.half - 6);
        if (Math.abs(gx - wantX) > 3) gz = clamp(r.cz + (r.cz >= threatZ ? 12 : -12), -rules.depth + 6, rules.depth - 6);
        r.status = 'withdrawing';
      } else if (d > u.range * (r.status === 'holding' ? 0.97 : 0.9) || (r.status === 'advancing' && d > u.range * 0.5 && sameHypot(r.px - r.ax, r.pz - r.az) > 2)) {
        // Out of range: march to a place to shoot from, on high ground or in cover where there is some, and on
        // the way there until it is reached. Once halted it stays halted until the enemy is nearly out of range,
        // or it would step forward and back as the enemy's middle shifts about the line.
        // One that holds its ground goes on to the post it has chosen there.
        if (r.repost <= 0 && order?.does !== 'hold') { firingPost(world, rules, r, u, f, fu); r.repost = rules.repost; }
        gx = r.px; gz = r.pz;
        r.status = 'advancing';
      } else if (!u.lobbed && r.blind > rules.blindWait && d > contact) {
        // In range but nobody in sight (behind a crest, a wood or a town): go for the enemy, round whatever is in
        // the way, until someone comes in sight; then halt and shoot. The place it goes on from is its post now, so
        // that once it sees it halts there, and does not march back to the old one where it saw no one.
        gx = f.cx; gz = f.cz;
        r.px = r.ax; r.pz = r.az; r.repost = rules.repost;
        r.status = 'advancing';
      } else {
        r.status = d < contact && u.melee > 0 ? 'engaged' : 'holding';
        gx = r.cx; gz = r.cz;
      }
    } else {
      // A regiment with a goal of its own does not wait for the enemy.
      // Hurt, it goes forward; and once it has gone forward it goes on: a lull in the shooting must not send it back
      // to wait, and the next shot forward again. (`quiet` has run as long as the battle while it is unhurt.)
      const steady = r.status === 'holding' && (r.quiet > 2 || r.quiet >= battle.time - 0.01);
      const waiting = order === undefined && doctrine === 'steady' && !u.cavalry && !u.vehicle && steady
        && battle.time < rules.steadyWait * command.steadyWait && d > 30;
      if (waiting) {
        // Waiting for the enemy to come on: on the best ground near where it was set, a rise or a wood's edge.
        // Only where it was set: a regiment that has already marched off and fought holds where it is.
        r.status = 'holding';
        if (sameHypot(r.ax - r.deployX, r.az - r.deployZ) <= rules.postReach + 1) {
          if (r.repost <= 0) { waitingPost(world, rules, r, u, f, r.deployX, r.deployZ, rules.postReach); r.repost = rules.repost; }
          gx = r.px; gz = r.pz;
        }
      } else if (d < contact) {
        r.status = 'engaged';
        if (receives(world, rules, r, u)) { gx = r.px; gz = r.pz; } else { gx = f.cx; gz = f.cz; }
      } else {
        r.status = 'advancing';
        gx = f.cx; gz = f.cz;
        if (u.cavalry && doctrine === 'flanking' && d > 22) {
          // Swing wide: aim beside the target, on the side the regiment already is.
          const side = (dx * sameCos(f.facing) - dz * sameSin(f.facing)) > 0 ? -1 : 1;
          gx += sameCos(f.facing) * 18 * side;
          gz -= sameSin(f.facing) * 18 * side;
        }
      }
    }

    if (r.status === 'engaged' && !r.cried) {
      r.cried = true;
      sound(world, u.crySound, e);
    }
    // Turn toward the enemy while not locked in a fight.
    if (r.status !== 'engaged') {
      const want = sameAtan2(dx, dz);
      const turn = wrapAngle(want - r.facing);
      const most = 0.6 * dt;
      r.facing = wrapAngle(r.facing + clamp(turn, -most, most));
    }
    // The way there: straight when nothing stands between, otherwise round the buildings, woods, water and slopes,
    // looked for again every so often and whenever the last point on it is reached.
    const map = groundOf(world);
    const m = mobilityOf(u);
    r.replan -= dt;
    if (map.clearLine(m, r.ax, r.az, gx, gz)) {
      r.wx = gx; r.wz = gz; r.replan = 0;
    } else if (r.replan <= 0 || (r.replan < rules.replan * 0.75 && sameHypot(r.wx - r.ax, r.wz - r.az) < 0.5)) {
      r.replan = rules.replan;
      if (map.nextStep(m, r.ax, r.az, gx, gz, way, WAY_SEARCH)) { r.wx = way.x; r.wz = way.z; } else { r.wx = r.ax; r.wz = r.az; }
    }
    // The anchor moves along the way at the regiment's pace, but never far ahead of its men.
    // (The anchor is only a mark: over water it cannot stand in, it still moves, slowly.)
    const speed = u.speed * mods.speed * Math.max(0.3, map.footing(m, r.ax, r.az, footing).slow) * 0.9;
    const mx = r.wx - r.ax, mz = r.wz - r.az;
    const md = sameHypot(mx, mz);
    if (md > 0.01) {
      const step = Math.min(md, speed * dt);
      r.ax += (mx / md) * step;
      r.az += (mz / md) * step;
    }
    const lx = r.ax - r.cx, lz = r.az - r.cz;
    const lag = sameHypot(lx, lz);
    if (lag > 4) { r.ax = r.cx + (lx / lag) * 4; r.az = r.cz + (lz / lag) * 4; }
  }
}

/**
 * How near the closest enemy that would come to blows must be before skirmishers fall back from it: further once they
 * have begun, so they finish falling back instead of stepping in and out of the line.
 */
function skirmishGap(u: UnitData, r: RegimentData): number {
  return u.range * (u.cavalry ? 0.6 : 0.45) * (r.status === 'withdrawing' ? 1.3 : 1);
}

// ---------------------------------------------------------------------------------------------------------------
// Choosing ground: a regiment that has a choice of where to stand takes high ground and cover.

/** Steps, in radians, of the arc round the target that shooters look along for a place to shoot from. */
const POST_TURNS = [0, -0.2, 0.2, -0.4, 0.4, -0.6, 0.6] as const;
/** Shares of a shooter's range at which it looks for a place: inside the range at which it halts. */
const POST_RANGES = [0.84, 0.72, 0.6] as const;

/**
 * What a place to stand is worth to a regiment of mobility `m`: height above the enemy, the cover of its ground and
 * woods or of a wall before it, less the walk from (fromX, fromZ). A place it cannot enter, or off the field, is worth nothing.
 */
function postWorth(map: GroundMap, rules: RulesData, m: Mobility, x: number, z: number, f: RegimentData, fromX: number, fromZ: number): number {
  if (Math.abs(x) > rules.half - 4 || Math.abs(z) > rules.depth - 4 || !map.open(m, x, z)) return -Infinity;
  const rise = clamp(map.heightAt(x, z) - map.heightAt(f.cx, f.cz), -8, 8);
  const cover = map.footing(m, x, z, footing).cover * wallCover(map, f.cx, f.cz, x, z, rules.wallReach);
  return rules.postHeight * rise + rules.postCover * (1 - cover) - rules.postWalk * sameHypot(x - fromX, z - fromZ);
}

/**
 * Where shooters out of range go to shoot from: the best place, by `postWorth`, on an arc round their target inside
 * their range, from which the target can be seen. With none in sight, the nearest point in range on the straight line.
 */
function firingPost(world: World, rules: RulesData, r: RegimentData, u: UnitData, f: RegimentData, fu: UnitData): void {
  const map = groundOf(world);
  const m = mobilityOf(u);
  const enemyY = map.heightAt(f.cx, f.cz);
  const mark = enemyY + (fu.cavalry || fu.vehicle ? rules.eyeMounted : rules.mark);
  const eye = u.cavalry || u.vehicle ? rules.eyeMounted : rules.eye;
  const bearing = sameAtan2(r.cx - f.cx, r.cz - f.cz);
  const d = Math.max(0.001, sameHypot(r.cx - f.cx, r.cz - f.cz));
  r.px = f.cx + ((r.cx - f.cx) / d) * u.range * 0.8;
  r.pz = f.cz + ((r.cz - f.cz) / d) * u.range * 0.8;
  let best = -Infinity;
  for (const share of POST_RANGES) {
    for (const turn of POST_TURNS) {
      const x = f.cx + sameSin(bearing + turn) * u.range * share;
      const z = f.cz + sameCos(bearing + turn) * u.range * share;
      const worth = postWorth(map, rules, m, x, z, f, r.cx, r.cz);
      if (worth <= best) continue;
      if (!canSee(map, rules, x, map.heightAt(x, z) + eye, z, f.cx, mark, f.cz)) continue;
      best = worth; r.px = x; r.pz = z;
    }
  }
}

/** Where a regiment waiting for the enemy stands: the best place, by `postWorth`, within `reach` metres of (homeX, homeZ). */
function waitingPost(world: World, rules: RulesData, r: RegimentData, u: UnitData, f: RegimentData, homeX: number, homeZ: number, reach: number): void {
  const map = groundOf(world);
  const m = mobilityOf(u);
  // Shooters who have seen nobody for a while would rather see than be sheltered.
  const blind = u.ranged > 0 && !u.lobbed && r.blind > rules.blindWait;
  const fu = unitOf(world, f.type);
  const eye = u.cavalry || u.vehicle ? rules.eyeMounted : rules.eye;
  const mark = map.heightAt(f.cx, f.cz) + (fu.cavalry || fu.vehicle ? rules.eyeMounted : rules.mark);
  // Where it stands now wins a tie, so it does not wander between places of the same worth.
  let best = postWorth(map, rules, m, r.px, r.pz, f, homeX, homeZ) + 0.5;
  if (best === -Infinity) { r.px = homeX; r.pz = homeZ; best = postWorth(map, rules, m, r.px, r.pz, f, homeX, homeZ); }
  for (const share of reach > rules.postReach ? WIDE_RINGS : RINGS) {
    for (let k = 0; k < 8; k++) {
      const x = homeX + DIRS[k]![0] * reach * share;
      const z = homeZ + DIRS[k]![1] * reach * share;
      let worth = postWorth(map, rules, m, x, z, f, homeX, homeZ);
      if (blind && canSee(map, rules, x, map.heightAt(x, z) + eye, z, f.cx, mark, f.cz)) worth += rules.postSight;
      if (worth > best) { best = worth; r.px = x; r.pz = z; }
    }
  }
}

/** The rings, as shares of the reach, that `waitingPost` looks at: more of them when it looks far. */
const RINGS = [0.5, 1], WIDE_RINGS = [0.25, 0.5, 0.75, 1];
/** Eight ways round a point, each a metre long. */
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]] as const;

// ---------------------------------------------------------------------------------------------------------------
// Damage.

const q = new Quaternion();
const way = { x: 0, z: 0 };
/** Cells searched for a regiment's way: enough to cross a grand field round a town. */
const WAY_SEARCH = 8000;

function fall(world: World, e: Entity, s: SoldierData, u: UnitData): void {
  s.hp = 0;
  world.remove(e, Soldier);
  world.add(e, Fallen, { team: s.team });
  const at = world.get(e, Transform)!;
  const yaw = 2 * sameAtan2(at.rotation.y, at.rotation.w);
  // Men and horses fall over; guns and tanks stay where they stand, knocked askew.
  const tip = u.vehicle ? 0.12 : 1.45;
  at.rotation.copy(setEulerYXZ(q, tip, yaw + (world.random() - 0.5), 0));
  if (!u.vehicle) at.position.y -= 0.15;
  const shape = world.get(e, Shape);
  if (shape !== undefined) shape.color = darken(shape.color);
}

/** A fallen man's colour: his side's still, but dull and dark, as cloth in the mud. */
function darken(c: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const grey = (r + g + b) / 3;
  const dull = (v: number): number => Math.floor((v * 0.6 + grey * 0.4) * 0.62);
  return (dull(r) << 16) | (dull(g) << 8) | dull(b);
}

/** Hurts a soldier. Returns true when it falls. */
function hurt(world: World, e: Entity, amount: number, piercing: number, by: Entity, rules: RulesData): boolean {
  const s = world.get(e, Soldier);
  if (s === undefined || s.hp <= 0) return false;
  const u = unitOf(world, s.type);
  const dmg = Math.max(amount * 0.15, amount - u.armour * (1 - piercing));
  s.hp -= dmg;
  const r = world.get(s.regiment, Regiment)!;
  const src = world.get(by, Regiment);
  if (src !== undefined) src.damage += Math.min(dmg, dmg + s.hp);
  r.quiet = 0;
  if (s.hp > 0) return false;
  r.losses++;
  if (src !== undefined) src.kills++;
  shake(world, r, (rules.lossShock / Math.max(1, r.men)) * commandOf(world, r.team).shock);
  fall(world, e, s, u);
  return true;
}

/** Multiplier for where a blow lands on the target regiment: front, flank or rear. Rear blows also shake it. */
function flankBonus(world: World, tr: RegimentData, fromX: number, fromZ: number, toX: number, toZ: number, rules: RulesData): number {
  if (tr.status === 'routing') return rules.rear;
  const dx = fromX - toX, dz = fromZ - toZ;
  const d = sameHypot(dx, dz);
  if (d < 0.001) return 1;
  const dot = (dx * sameSin(tr.facing) + dz * sameCos(tr.facing)) / d;
  if (dot < -0.35) { shake(world, tr, rules.rearShock); return rules.rear; }
  if (dot < 0.35) return rules.flank;
  return 1;
}

// ---------------------------------------------------------------------------------------------------------------
// Soldiers.

const goal = { x: 0, z: 0 };

function strike(world: World, e: Entity, s: SoldierData, u: UnitData, t: Entity, rules: RulesData): void {
  const ts = world.get(t, Soldier)!;
  const tu = unitOf(world, ts.type);
  const r = world.get(s.regiment, Regiment)!;
  const tr = world.get(ts.regiment, Regiment)!;
  const mods = modsOf(world, r);
  const a = world.get(e, Transform)!.position, b = world.get(t, Transform)!.position;
  let dmg = u.melee * mods.melee;
  if (tu.cavalry) dmg *= u.antiCavalry;
  const bonus = flankBonus(world, tr, a.x, a.z, b.x, b.z, rules);
  const map = groundOf(world);
  // Charging uphill, or over a wall, the horse arrive blown and broken up: no charge.
  const sheltered = wallCover(map, a.x, a.z, b.x, b.z, rules.wallReach) < 1;
  if (u.cavalry && s.run >= rules.runUp && (b.y - a.y > rules.uphillCharge || sheltered)) s.run = 0;
  if (u.cavalry && s.run >= rules.runUp) {
    s.run = 0;
    if (tu.antiCavalry > 1 && bonus === 1 && tr.status !== 'routing') {
      // Braced spears: the charge breaks on them.
      hurt(world, e, tu.melee * tu.antiCavalry * rules.brace, 0, ts.regiment, rules);
      if (s.hp <= 0) return;
    } else {
      const charge = Math.max(1, u.charge * mods.charge);
      dmg *= charge;
      shake(world, tr, charge * rules.chargeShock);
    }
  }
  dmg *= bonus * (1 + clamp((a.y - b.y) * 0.08, -0.2, 0.2));
  // A man behind a wall is hard to reach over it.
  if (sheltered) dmg *= rules.wallMelee;
  dmg *= holdGuard(world, rules, tr, tu, a, b, sheltered, bonus);
  // One blow in four is heard: enough for the din of a melee without drowning everything else.
  if (u.strikeSound !== '' && world.random() < 0.25) world.emit(SoundRequested, { cue: u.strikeSound, entity: e });
  hurt(world, t, dmg, u.piercing, s.regiment, rules);
  if (u.splash > 0 && u.ranged === 0) {
    // A blow that sweeps a crowd (an elephant's trample): half its weight on everyone else within `splash`.
    world.resource(BattleCache).hashes[1 - s.team]!.near(b.x, b.z, u.splash, (o) => {
      if (o !== t) hurt(world, o, dmg * 0.5, u.piercing, s.regiment, rules);
    });
  }
}

function fire(world: World, e: Entity, s: SoldierData, u: UnitData, t: Entity, d: number, rules: RulesData): void {
  const ts = world.get(t, Soldier)!;
  const tu = unitOf(world, ts.type);
  const r = world.get(s.regiment, Regiment)!;
  const tr = world.get(ts.regiment, Regiment)!;
  const mods = modsOf(world, r);
  const a = world.get(e, Transform)!.position, b = world.get(t, Transform)!.position;
  const map = groundOf(world);
  // A flat shot needs its mark in sight: if it has gone behind a crest or a house, look for another.
  // The shot is not fired, so the reload is not spent.
  if (!u.lobbed && !seen(world, map, rules, u, a, tu, b)) { s.look = 0; s.wait = 0; return; }
  let chance = u.accuracy * (1 - 0.55 * d / Math.max(1, u.range)) + rules.heightAim * (a.y - b.y) + mods.accuracy;
  chance *= map.footing(mobilityOf(tu), b.x, b.z, footing).cover * (1 - tu.dodge);
  // Flat shots are stopped by a wall in front of the target; lobbed ones drop behind it, but fly blind when the
  // shooter cannot see where they fall.
  if (!u.lobbed) chance *= wallCover(map, a.x, a.z, b.x, b.z, rules.wallReach);
  else if (!seen(world, map, rules, u, a, tu, b)) chance *= rules.blindFire;
  const hit = world.random() < clamp(chance, 0.03, 0.95);
  let toX = b.x, toZ = b.z;
  if (!hit) {
    const miss = 1 + d * 0.05;
    toX += (world.random() - 0.5) * 2 * miss;
    toZ += (world.random() - 0.5) * 2 * miss;
  }
  const bonus = flankBonus(world, tr, a.x, a.z, b.x, b.z, rules);
  // Men who hold their ground are hard to hurt from the front; a lobbed shot comes down on them from above.
  const guard = u.lobbed ? 1 : holdGuard(world, rules, tr, tu, a, b, wallCover(map, a.x, a.z, b.x, b.z, rules.wallReach) < 1, bonus);
  const fromY = a.y + (u.vehicle ? 1.6 : 1.2);
  r.shots++;
  world.instantiate(`shot-${u.shot}`,
    Transform.with({ position: new Vector3(a.x, fromY, a.z), rotation: setYaw(new Quaternion(), sameAtan2(b.x - a.x, b.z - a.z)) }),
    Shell.with({
      team: s.team, type: s.type, regiment: s.regiment, target: t, hit, bonus: bonus * guard,
      fromX: a.x, fromY, fromZ: a.z, toX, toY: groundY(world, toX, toZ) + (hit ? 1 : 0), toZ,
      time: Math.max(0.05, d / u.shotSpeed), arc: u.lobbed ? d * 0.22 : 0,
    }));
  if (u.fireEffect !== '') world.emit(EffectRequested, { effect: u.fireEffect, entity: 0, at: new Vector3(a.x, fromY, a.z) });
  if (u.fireSound !== '') world.emit(SoundRequested, { cue: u.fireSound, entity: e });
}

/** True when a soldier of `u` standing at `a` can see one of `tu` standing at `b`. */
function seen(world: World, map: GroundMap, rules: RulesData, u: UnitData, a: Vector3, tu: UnitData, b: Vector3): boolean {
  const eye = a.y + (u.cavalry || u.vehicle ? rules.eyeMounted : rules.eye);
  const mark = b.y + (tu.cavalry || tu.vehicle ? rules.eyeMounted : rules.mark);
  return canSee(map, rules, a.x, eye, a.z, b.x, mark, b.z);
}

/**
 * The nearest enemy worth fighting within `radius`, preferring men of the regiment's own target. A shooter (`u`
 * given) wants one it can see: a flat shot takes no other, and a lobbed one takes an unseen man only when no one is
 * in sight.
 */
function findTarget(world: World, e: Entity, s: SoldierData, radius: number, x: number, z: number, prefer: Entity, u?: UnitData): Entity {
  const cache = world.resource(BattleCache);
  const map = u === undefined ? undefined : groundOf(world);
  const rules = u === undefined ? undefined : rulesOf(world);
  const me = world.get(e, Transform)!.position;
  let best = 0, bestScore = Infinity;
  const consider = (o: Entity, d2: number): void => {
    const os = world.get(o, Soldier);
    if (os === undefined || os.hp <= 0 || os.team === s.team) return;
    let score = d2;
    if (os.regiment === prefer) score *= 0.5;
    if (os.routing) score *= 2;
    if (score >= bestScore) return;
    if (u !== undefined && !seen(world, map!, rules!, u, me, unitOf(world, os.type), world.get(o, Transform)!.position)) {
      if (!u.lobbed) return;
      score *= 3;
      if (score >= bestScore) return;
    }
    bestScore = score; best = o;
  };
  // Over a long reach, searching the whole circle is slow on a grand field. Look over the target regiment's men
  // first; then only close by, for anyone nearer than the best of them.
  const members = prefer === 0 ? undefined : cache.members.get(prefer);
  if (members !== undefined && radius > NEAR_SEARCH) {
    const r2 = radius * radius;
    for (const o of members) {
      const p = world.get(o, Transform)!.position;
      const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (d2 <= r2) consider(o, d2);
    }
    if (best !== 0) {
      cache.hashes[1 - s.team]!.near(x, z, Math.min(radius, NEAR_SEARCH), consider);
      return best;
    }
  }
  // The target regiment is out of reach: anyone within a middling circle will do until it comes closer.
  cache.hashes[1 - s.team]!.near(x, z, Math.min(radius, FAR_SEARCH), consider);
  return best;
}

/** Metres around a shooter searched for anyone closer than its target regiment's men. */
const NEAR_SEARCH = 16;
/** The widest circle searched when the target regiment is out of reach. */
const FAR_SEARCH = 40;

function soldiers(world: World, dt: number, rules: RulesData): void {
  const cache = world.resource(BattleCache);
  const map = groundOf(world);
  cache.sighted.clear();
  for (const e of world.query(Soldier, Transform).entities()) {
    const s = world.get(e, Soldier)!;
    if (s.hp <= 0) continue;
    const u = unitOf(world, s.type);
    const r = world.get(s.regiment, Regiment)!;
    const at = world.get(e, Transform)!;
    const p = at.position;
    const mods = modsOf(world, r);
    let speed = u.speed * mods.speed;
    let gx = p.x, gz = p.z, face = Number.NaN, move = true;

    if (s.routing) {
      gz = p.z + (s.team === 0 ? 20 : -20);
      speed *= 1.15;
      if (Math.abs(p.z) > rules.depth + 4 || Math.abs(p.x) > rules.half + 4) {
        s.hp = -1;
        r.fled++;
        world.despawn(e);
        continue;
      }
    } else {
      s.wait -= dt;
      const engaged = (r.status === 'engaged' && !receives(world, rules, r, u)) || r.leader !== '';
      if (--s.look <= 0 || world.get(s.target, Soldier) === undefined || world.get(s.target, Soldier)!.hp <= 0) {
        s.look = 8 + (s.slot % 5);
        const radius = u.ranged > 0 ? Math.max(u.range * (1 + rules.heightRangeMost), 6) : engaged ? 16 : 4.5;
        s.target = findTarget(world, e, s, radius, p.x, p.z, r.target, u.ranged > 0 ? u : undefined);
      }
      const ts = world.get(s.target, Soldier);
      if (ts !== undefined && ts.hp > 0) {
        const tp = world.get(s.target, Transform)!.position;
        const dx = tp.x - p.x, dz = tp.z - p.z;
        const d = sameHypot(dx, dz);
        const tu = unitOf(world, ts.type);
        const reach = u.reach + u.radius + tu.radius;
        // Higher ground carries a shot further.
        const range = u.range * (1 + clamp((p.y - tp.y) * rules.heightRange, 0, rules.heightRangeMost));
        const canShoot = u.ranged > 0 && d <= range && d >= u.minRange;
        if (canShoot) cache.sighted.set(s.regiment, (cache.sighted.get(s.regiment) ?? 0) + 1);
        if (u.melee > 0 && d <= reach && r.status !== 'withdrawing') {
          move = false;
          face = sameAtan2(dx, dz);
          if (s.wait <= 0) { s.wait = u.swing * (0.85 + world.random() * 0.3); strike(world, e, s, u, s.target, rules); }
        } else if (canShoot && r.status === 'withdrawing') {
          // Skirmishers falling back keep to their places and shoot on the move.
          if (s.wait <= 0) {
            s.wait = u.reload * mods.reload * (0.85 + world.random() * 0.3);
            fire(world, e, s, u, s.target, d, rules);
          }
          slotGoal(map, u, s, r, goal);
          gx = goal.x; gz = goal.z;
        } else if (canShoot && (r.status !== 'advancing' || d <= u.range * 0.7)) {
          move = false;
          face = sameAtan2(dx, dz);
          if (s.wait <= 0) {
            s.wait = u.reload * mods.reload * (0.85 + world.random() * 0.3);
            fire(world, e, s, u, s.target, d, rules);
          }
        } else if (u.melee > 0 && (engaged || d < 5) && !(u.ranged > 0 && canShoot)
          && (engaged || !atPost(world, r) || map.clearLine(mobilityOf(u), p.x, p.z, tp.x, tp.z))) {
          gx = tp.x - (dx / Math.max(d, 0.001)) * reach * 0.8;
          gz = tp.z - (dz / Math.max(d, 0.001)) * reach * 0.8;
        } else {
          slotGoal(map, u, s, r, goal);
          gx = goal.x; gz = goal.z;
        }
      } else {
        slotGoal(map, u, s, r, goal);
        gx = goal.x; gz = goal.z;
      }
    }

    // Move: toward the goal, round any wall or building in the way, slowed by the ground and slopes. Bodies are kept
    // apart afterwards, in `separate`.
    const m = mobilityOf(u);
    if (move) {
      // A detour is walked to its point (or for its second) before the straight line is tried again: a man at the
      // corner of a building, where the line is clear one step and blocked the next, otherwise turns back and forth.
      if (s.detour > 0) {
        s.detour -= dt;
        if (sameHypot(s.wx - p.x, s.wz - p.z) < 0.5) s.detour = 0;
      }
      if (s.detour > 0) {
        gx = s.wx; gz = s.wz;
      } else if (sameHypot(gx - p.x, gz - p.z) > 1 && map.open(m, gx, gz) && !map.clearLine(m, p.x, p.z, gx, gz)) {
        // A place right against a wall is walked to straight; one beyond it, round it. A failed search is not
        // tried again for a second.
        if (!map.nextStep(m, p.x, p.z, gx, gz, way, DETOUR_SEARCH)) { way.x = gx; way.z = gz; }
        s.wx = way.x; s.wz = way.z; s.detour = 1;
        gx = way.x; gz = way.z;
      }
    }
    let vx = 0, vz = 0;
    if (move) {
      const mx = gx - p.x, mz = gz - p.z;
      const md = sameHypot(mx, mz);
      if (md > 0.05) {
        const pace = speed * Math.min(1, md / 1.5);
        vx = (mx / md) * pace;
        vz = (mz / md) * pace;
      }
    }
    // A man does not walk into a comrade of his own regiment or an enemy standing against him: he walks up to them and
    // stops, or slides by. Walking in, to be shoved back out by `separate`, set men in a press shaking every tick.
    if (move && (vx !== 0 || vz !== 0)) {
      vel.x = vx; vel.z = vz;
      giveWay(world, cache.hashes, e, s, p, u, dt, vel);
      vx = vel.x; vz = vel.z;
    }
    let pace = sameHypot(vx, vz);
    if (pace > 0.01) {
      const ground = map.footing(m, p.x, p.z, footing).slow;
      const ahead = groundY(world, p.x + (vx / pace) * rules.slopeStep, p.z + (vz / pace) * rules.slopeStep) - p.y;
      const slope = 1 - clamp(ahead / rules.slopeStep, 0, 0.6);
      const most = speed * 1.2 * ground * slope;
      if (pace > most) { vx *= most / pace; vz *= most / pace; pace = most; }
      let nx = p.x + vx * dt, nz = p.z + vz * dt;
      if (!s.routing) { nx = clamp(nx, -rules.half - 2, rules.half + 2); nz = clamp(nz, -rules.depth - 2, rules.depth + 2); }
      // Deep water and cliffs: slide along the edge if one way is open, else stay.
      if (!map.standable(m, nx, nz)) {
        if (map.standable(m, nx, p.z)) nz = p.z; else if (map.standable(m, p.x, nz)) nx = p.x; else { nx = p.x; nz = p.z; }
      }
      pushOutOfBoxes(map, nx, nz, u.radius, way);
      nx = way.x; nz = way.z;
      p.set(nx, groundY(world, nx, nz), nz);
      if (Number.isNaN(face) && pace > 0.3) face = sameAtan2(vx, vz);
    }
    s.run = pace >= u.speed * 0.6 ? s.run + dt : Math.max(0, s.run - dt * 2);
    if (!Number.isNaN(face)) setYaw(at.rotation, face);
  }
  // Shooters with too few men who can see count the seconds, and move up when it has been long enough.
  for (const e of world.query(Regiment).entities()) {
    const r = world.get(e, Regiment)!;
    if (unitOf(world, r.type).ranged <= 0) continue;
    // Halted only when a fair share of its men can see: one man at a corner is not enough.
    const seeing = (cache.sighted.get(e) ?? 0) >= Math.max(1, r.alive * rules.sightShare);
    if (seeing || (r.status !== 'holding' && r.status !== 'advancing')) r.blind = 0;
    else if (r.status === 'holding') r.blind += dt;
  }
}

const vel = { x: 0, z: 0 };

/**
 * Takes out of a soldier's velocity `v` (metres a second) the part that would carry him, this step, into a man of his
 * own regiment or an enemy already against him: he closes up to touching and no further, and keeps the part that
 * slides past.
 * Men are looked for where they stood at the start of the step (the side hashes of `tally`), and taken where they
 * stand now.
 */
function giveWay(world: World, hashes: readonly SpatialHash[], e: Entity, me: SoldierData, p: Vector3, u: UnitData, dt: number, v: { x: number; z: number }): void {
  const reach = u.radius + LARGEST + GAP + sameHypot(v.x, v.z) * dt + 0.5;
  const each = (o: Entity): void => {
    if (o === e) return;
    const os = world.get(o, Soldier);
    if (os === undefined || os.hp <= 0) return;
    // Another regiment of his own side is shoved through, as before: lines pass through each other, and a column
    // that waited for every friend in its road would jam at every farm and gap.
    if (os.team === me.team && os.regiment !== me.regiment) return;
    const q2 = world.get(o, Transform)!.position;
    const dx = q2.x - p.x, dz = q2.z - p.z;
    const d = sameHypot(dx, dz);
    if (d < 1e-4) return;
    const need = u.radius + unitOf(world, os.type).radius + GAP;
    const toward = (v.x * dx + v.z * dz) / d;
    const room = Math.max(0, d - need) / dt;
    if (toward <= room) return;
    v.x -= (toward - room) * dx / d;
    v.z -= (toward - room) * dz / d;
  };
  hashes[0]!.near(p.x, p.z, reach, each);
  hashes[1]!.near(p.x, p.z, reach, each);
}

/**
 * Where a soldier keeps its place in the formation. A place that falls in a building, deep water or on a cliff is
 * drawn in toward the anchor until it is clear: the files close up to pass a ford, a gate or a gap between houses.
 */
function slotGoal(map: GroundMap, u: UnitData, s: SoldierData, r: RegimentData, out: { x: number; z: number }): void {
  slotOffset(u, s.slot, r.facing, out);
  const m = mobilityOf(u);
  const ox = out.x, oz = out.z;
  for (const k of SQUEEZE) {
    out.x = r.ax + ox * k; out.z = r.az + oz * k;
    if (map.open(m, out.x, out.z)) return;
  }
}

/** Shares of its place's offset a soldier tries, in turn, when its place is blocked. */
const SQUEEZE = [1, 0.7, 0.45, 0.25, 0] as const;

/** Cells searched for a soldier's detour round one building or wall. */
const DETOUR_SEARCH = 600;

/** The widest body on the field (a tank), and the room each body keeps clear round it. */
const LARGEST = 1.5;
const GAP = 0.05;

/** Body weights for shoving: a horse moves a man more than he moves it, and nobody shoves a gun or a tank. */
const weightOf = (u: UnitData): number => (u.vehicle ? 8 : u.cavalry ? 3 : 1);

/**
 * Keeps bodies apart: no two soldiers, friend or foe, stand in each other. Each pair that overlaps is pushed apart
 * along the line between them, the lighter one further; nobody is pushed into a wall, deep water or a cliff.
 */
function separate(world: World): void {
  const cache = world.resource(BattleCache);
  const map = groundOf(world);
  const bodies = cache.bodies;
  bodies.clear();
  const list = world.query(Soldier, Transform).entities();
  for (const e of list) {
    if (world.get(e, Soldier)!.hp <= 0) continue;
    const p = world.get(e, Transform)!.position;
    bodies.insert(e, p.x, p.z);
  }
  const moved = new Set<Entity>();
  for (const e of list) {
    const s = world.get(e, Soldier)!;
    if (s.hp <= 0) continue;
    const u = unitOf(world, s.type);
    const p = world.get(e, Transform)!.position;
    const wa = weightOf(u), ma = mobilityOf(u);
    bodies.near(p.x, p.z, u.radius + LARGEST + GAP, (o) => {
      if (o <= e) return;
      const os = world.get(o, Soldier);
      if (os === undefined || os.hp <= 0) return;
      const ou = unitOf(world, os.type);
      const q2 = world.get(o, Transform)!.position;
      const need = u.radius + ou.radius + GAP;
      let dx = p.x - q2.x, dz = p.z - q2.z;
      let d = sameHypot(dx, dz);
      if (d >= need) return;
      if (d < 1e-4) { dx = e < o ? 1 : -1; dz = 0; d = 1; }
      const over = Math.min(need - (d < 1e-4 ? 0 : d), 0.3);
      const wb = weightOf(ou);
      const ka = over * wb / (wa + wb), kb = over * wa / (wa + wb);
      const ax = p.x + (dx / d) * ka, az = p.z + (dz / d) * ka;
      const bx = q2.x - (dx / d) * kb, bz = q2.z - (dz / d) * kb;
      if (map.standable(ma, ax, az)) { p.x = ax; p.z = az; moved.add(e); }
      if (map.standable(mobilityOf(ou), bx, bz)) { q2.x = bx; q2.z = bz; moved.add(o); }
    });
  }
  for (const e of moved) {
    const p = world.get(e, Transform)!.position;
    pushOutOfBoxes(map, p.x, p.z, unitOf(world, world.get(e, Soldier)!.type).radius, way);
    p.set(way.x, groundY(world, way.x, way.z), way.z);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Shots in flight.

function shells(world: World, dt: number, rules: RulesData): void {
  for (const e of world.query(Shell, Transform).entities()) {
    const sh = world.get(e, Shell)!;
    if (sh.time < 0) continue;
    sh.flown += dt;
    const k = Math.min(1, sh.flown / sh.time);
    const p = world.get(e, Transform)!;
    const y = sh.fromY + (sh.toY - sh.fromY) * k + sh.arc * 4 * k * (1 - k);
    // Tip the shot along its arc: up on the way out, down on the way in.
    const run = sameHypot(sh.toX - sh.fromX, sh.toZ - sh.fromZ) / sh.time;
    const climb = (sh.toY - sh.fromY) / sh.time + sh.arc * 4 * (1 - 2 * k) / sh.time;
    setEulerYXZ(p.rotation, -sameAtan2(climb, run), sameAtan2(sh.toX - sh.fromX, sh.toZ - sh.fromZ), 0);
    p.position.set(sh.fromX + (sh.toX - sh.fromX) * k, y, sh.fromZ + (sh.toZ - sh.fromZ) * k);
    if (k < 1) continue;
    land(world, sh, rules);
    sh.time = -1;
    world.despawn(e);
  }
}

function land(world: World, sh: DataOf<typeof Shell.schema>, rules: RulesData): void {
  const u = unitOf(world, sh.type);
  const r = world.get(sh.regiment, Regiment);
  const ts = world.get(sh.target, Soldier);
  if (sh.hit && ts !== undefined && ts.hp > 0) {
    if (r !== undefined) r.hits++;
    let dmg = u.ranged * sh.bonus;
    if (unitOf(world, ts.type).cavalry) dmg *= u.antiCavalry;
    hurt(world, sh.target, dmg, u.piercing, sh.regiment, rules);
  }
  if (u.splash > 0) {
    world.resource(BattleCache).hashes[1 - sh.team]!.near(sh.toX, sh.toZ, u.splash, (o, _d2, ox, oz) => {
      if (o === sh.target && sh.hit) return;
      const d = sameHypot(ox - sh.toX, oz - sh.toZ);
      const os = world.get(o, Soldier);
      // Men in loose order stand further apart, so fewer are near where a shot bursts.
      const loose = os === undefined ? 1 : 1 - unitOf(world, os.type).dodge * 0.5;
      hurt(world, o, u.ranged * 0.6 * (1 - d / u.splash) * loose, u.piercing, sh.regiment, rules);
    });
  }
  if (u.impactEffect !== '') world.emit(EffectRequested, { effect: u.impactEffect, entity: 0, at: new Vector3(sh.toX, sh.toY, sh.toZ) });
  if (u.impactSound !== '' && world.isAlive(sh.target)) world.emit(SoundRequested, { cue: u.impactSound, entity: sh.target });
}

// ---------------------------------------------------------------------------------------------------------------
// Victory.

/** What each side has left: soldiers still fighting, weighted by what a man of their type costs. */
export function strengthOf(world: World, team: number): number {
  let total = 0;
  for (const e of world.query(Soldier)) {
    const s = world.get(e, Soldier)!;
    if (s.team !== team || s.hp <= 0 || s.routing) continue;
    const u = unitOf(world, s.type);
    total += u.cost > 0 ? u.cost / u.men : RETINUE_WORTH;
  }
  return total;
}

/** What a man of a leader's retinue counts for in a side's strength: they are not bought, so they have no cost. */
const RETINUE_WORTH = 5;

function victory(world: World, rules: RulesData): void {
  const battle = world.resource(Battle);
  if (battle.phase !== 'battle') return;
  const left = [0, 0];
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.leader === '' && fighting(r) && r.alive > 0) left[r.team]!++;
  }
  let winner = -1, reason = '';
  if (left[0] === 0 || left[1] === 0) {
    winner = left[0] === 0 && left[1] === 0 ? 2 : left[0] === 0 ? 1 : 0;
    reason = 'rout';
  } else if (rules.breakAt > 0) {
    // On a grand field an army that has lost most of its strength quits, as real armies did.
    const a = strengthOf(world, 0) < rules.breakAt * battle.blueStart;
    const b = strengthOf(world, 1) < rules.breakAt * battle.redStart;
    if (a || b) {
      winner = a && b ? 2 : a ? 1 : 0;
      reason = 'break';
    }
  }
  if (winner < 0 && battle.time >= rules.timeLimit) {
    const a = strengthOf(world, 0), b = strengthOf(world, 1);
    winner = a === b ? 2 : a > b ? 0 : 1;
    reason = 'time';
  }
  if (winner < 0) return;
  battle.phase = 'over';
  battle.winner = winner;
  battle.reason = reason;
  world.emit(BattleOver, { winner, reason });
  world.emit(SoundRequested, { cue: soundscapeOf(world).victory, entity: 0 });
}

// ---------------------------------------------------------------------------------------------------------------

export const battleSystem = defineSystem({
  name: 'battle',
  stage: 'step',
  run(world) {
    const battle = world.resource(Battle);
    for (const c of world.commands(SetSpeed)) battle.speed = clamp(Math.floor(c.data.speed), 1, 4);
    if (battle.phase === 'muster' && world.commands(Begin).length > 0) {
      const sides = [0, 0];
      for (const e of world.query(Regiment)) {
        const r = world.get(e, Regiment)!;
        if (r.leader === '') sides[r.team]!++;
      }
      if (sides[0]! > 0 && sides[1]! > 0) begin(world);
      return;
    }
    if (battle.phase === 'muster') return;
    const rules = rulesOf(world);
    for (let i = 0; i < battle.speed; i++) {
      const dt = world.dt;
      if (battle.phase === 'battle') battle.time += dt;
      tally(world);
      regiments(world, dt, rules);
      soldiers(world, dt, rules);
      // Twice: in a press one pass pushes a man out of one neighbour and into the next.
      separate(world);
      separate(world);
      shells(world, dt, rules);
      victory(world, rules);
    }
  },
});
