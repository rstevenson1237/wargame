// Mustering: blocks placed, moved and removed by command before the battle, within each side's zone and budget.
// The checks are plain functions of the world, so the page asks them too before it sends a command.

import { Quaternion, Vector3 } from 'three';
import { defineSystem, Parent, setYaw, Transform, type Entity, type World } from 'display-engine/core';
import { contentOf, LevelLoaded } from 'display-engine/content';
import { Shape } from 'display-engine/scene';
import { heightAt } from 'display-engine/procgen/gen';
import {
  Battle, ChooseLeader, ClearArmy, Deploy, Grounded, MoveBlock, Refused, Regiment, RemoveBlock, SetGoal,
} from './components.ts';
import { Battlefield, Goal, Leader, Rules, UnitType } from './kinds.ts';
import { forgetGround, groundOf, insideBox, mobilityOf } from './ground.ts';
import { budgetWith, commandOf, rollProblem, splitTraits } from './command.ts';

export type RulesData = ReturnType<typeof rulesOf>;
export type UnitData = ReturnType<typeof unitOf>;
export type LeaderData = ReturnType<typeof leaderOf>;
export type GoalData = ReturnType<typeof goalOf>;

/**
 * The rules of a map: by default the one the sim has loaded. The page passes the level it has just loaded, which the
 * sim learns only on its next tick.
 */
export function rulesOf(world: World, field = world.resource(Battle).field) {
  return contentOf(world).content.get(Rules, rulesIdOf(world, field));
}

/** The id of the rules record a map uses: `default` for a map with no `battlefield` record. */
export function rulesIdOf(world: World, field: string): string {
  const { content } = contentOf(world);
  return field !== '' && content.has(Battlefield, field) ? content.get(Battlefield, field).rules : 'default';
}

export function unitOf(world: World, type: string) {
  return contentOf(world).content.get(UnitType, type);
}

export function leaderOf(world: World, id: string) {
  return contentOf(world).content.get(Leader, id);
}

/** Every unit type id that may be bought, in muster order (a leader's retinue is not for sale). */
export function unitTypes(world: World): string[] {
  const { content } = contentOf(world);
  return content.ids(UnitType).filter((id) => content.get(UnitType, id).cost > 0)
    .sort((a, b) => content.get(UnitType, a).order - content.get(UnitType, b).order);
}

export function goalOf(world: World, id: string) {
  return contentOf(world).content.get(Goal, id);
}

/** Every goal a captain can be given, in muster order. */
export function goalIds(world: World): string[] {
  const { content } = contentOf(world);
  return content.ids(Goal).sort((a, b) => content.get(Goal, a).order - content.get(Goal, b).order);
}

/**
 * Why a regiment may not be given `goal` with its point at (x, z), as a text id, or '' when it may. No goal ('') is
 * always allowed; otherwise the goal must exist, the point must be on the field, and a leader's retinue takes none.
 */
export function goalProblem(world: World, goal: string, x: number, z: number, leader = false): string {
  if (goal === '') return '';
  if (leader || !contentOf(world).content.has(Goal, goal)) return 'refused-goal';
  const rules = rulesOf(world);
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > rules.half || Math.abs(z) > rules.depth) return 'refused-goal';
  return '';
}

/** The place in a regiment's formation its captain takes: the middle of the file, a rank back where there is one. */
export function captainSlot(u: UnitData): number {
  const cols = Math.max(1, Math.min(u.columns, u.men));
  const rows = Math.ceil(u.men / cols);
  return Math.min(u.men - 1, Math.floor(rows / 2) * cols + Math.floor((cols - 1) / 2));
}

/** Every commander a side may choose from the list, in muster order (the base of a rolled commander is not one). */
export function leaderIds(world: World): string[] {
  const { content } = contentOf(world);
  return content.ids(Leader).filter((id) => !content.get(Leader, id).rolled)
    .sort((a, b) => content.get(Leader, a).order - content.get(Leader, b).order);
}

/** The base record of a rolled commander, or '' if the content has none. */
export function rolledLeader(world: World): string {
  const { content } = contentOf(world);
  return content.ids(Leader).find((id) => content.get(Leader, id).rolled) ?? '';
}

/** The points a side may spend: the map's budget and what its commander adds. */
export function budgetOf(world: World, team: number, field = world.resource(Battle).field): number {
  return budgetWith(rulesOf(world, field), commandOf(world, team));
}

/** The way a side faces: blue (0) north toward -z, red (1) south toward +z. */
export function facingOf(team: number): number {
  return team === 0 ? Math.PI : 0;
}

/** The block's width (across its front) and depth, in metres. */
export function footprint(u: UnitData): { w: number; d: number } {
  const cols = Math.max(1, Math.min(u.columns, u.men));
  const rows = Math.ceil(u.men / cols);
  return { w: cols * u.spacing, d: rows * u.spacing };
}

/** A side's deployment zone, as z from `min` to `max`. */
export function zoneOf(rules: RulesData, team: number): { min: number; max: number } {
  return team === 0 ? { min: rules.zoneFront, max: rules.zoneBack } : { min: -rules.zoneBack, max: -rules.zoneFront };
}

/** The ground's height at (x, z), or 0 off the terrain. */
export function groundY(world: World, x: number, z: number): number {
  return heightAt(world, x, z) ?? 0;
}

/** Points a side has spent on bought regiments (its leader's retinue is free). */
export function armyCost(world: World, team: number, skip: Entity = 0): number {
  let cost = 0;
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (e === skip || r.team !== team || r.leader !== '') continue;
    cost += unitOf(world, r.type).cost;
  }
  return cost;
}

export function regimentCount(world: World, team: number): number {
  let n = 0;
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.team === team && r.leader === '') n++;
  }
  return n;
}

interface Rect { x: number; z: number; w: number; d: number }

function blockRect(world: World, e: Entity): Rect | undefined {
  const r = world.get(e, Regiment);
  const at = world.get(e, Transform);
  if (r === undefined || at === undefined || r.status !== 'block') return undefined;
  const f = footprint(unitOf(world, r.type));
  return { x: at.position.x, z: at.position.z, w: f.w, d: f.d };
}

/**
 * Why a block of `type` may not stand at (x, z) for `team`, as a text id, or '' when it may. `moving` is a block being
 * moved, which neither counts against the budget nor blocks itself; `extra` holds blocks placed earlier this tick.
 */
export function deployProblem(
  world: World, team: number, type: string, x: number, z: number, moving: Entity = 0, extra: readonly Rect[] = [],
  leader = false, pending: readonly number[] = [0, 0, 0, 0],
): string {
  const rules = rulesOf(world);
  if (world.resource(Battle).phase !== 'muster') return 'refused-started';
  if (!contentOf(world).content.has(UnitType, type)) return 'refused-unknown';
  const u = unitOf(world, type);
  if (!leader && moving === 0) {
    if (regimentCount(world, team) + pending[team * 2 + 1]! >= rules.regiments) return 'refused-count';
    if (armyCost(world, team) + pending[team * 2]! + u.cost > budgetOf(world, team)) return 'refused-budget';
  }
  const f = footprint(u);
  const zone = zoneOf(rules, team);
  if (Math.abs(x) + f.w / 2 > rules.half || z - f.d / 2 < zone.min || z + f.d / 2 > zone.max) return 'refused-zone';
  // The middle of the block must be ground its men can stand on: not a building, a cliff or deep water.
  const ground = groundOf(world);
  if (!ground.standable(mobilityOf(u), x, z) || insideBox(ground, x, z, 0.5)) return 'refused-blocked';
  const gap = 0.6;
  const clash = (o: Rect): boolean => Math.abs(o.x - x) * 2 < o.w + f.w + gap && Math.abs(o.z - z) * 2 < o.d + f.d + gap;
  for (const e of world.query(Regiment, Transform)) {
    if (e === moving) continue;
    const o = blockRect(world, e);
    if (o !== undefined && clash(o)) return 'refused-overlap';
  }
  if (extra.some(clash)) return 'refused-overlap';
  return '';
}

/** Makes a block. Its mark (the unit's icon) stands on top of it. */
export function spawnBlock(world: World, team: number, type: string, x: number, z: number, leader = '', goal = '', gx = 0, gz = 0): Entity {
  const rules = rulesOf(world);
  const u = unitOf(world, type);
  const f = footprint(u);
  const y = groundY(world, x, z);
  const rotation = setYaw(new Quaternion(), facingOf(team));
  const block = world.instantiate('block',
    Transform.with({ position: new Vector3(x, y, z), rotation }),
    Shape.with({ size: new Vector3(f.w, 0.6, f.d), color: team === 0 ? rules.blue : rules.red }),
    Regiment.with({ team, type, leader, status: 'block', deployX: x, deployZ: z, ax: x, az: z, facing: facingOf(team), goal, goalX: gx, goalZ: gz }));
  // The mark on top is a figurine of one of its soldiers, larger than life, as on a tabletop.
  const icon = leader !== '' ? leaderOf(world, leader).prefab : u.icon !== '' ? u.icon : u.prefab;
  const big = u.vehicle ? 1.2 : 1.9;
  world.instantiate(icon, Parent.with({ entity: block }),
    Transform.with({ position: new Vector3(0, 0.6, 0), scale: new Vector3(big, big, big) }),
    Shape.with({ color: 0xece4d0 }));
  return block;
}

/** Despawns what a regiment carries: the block's mark, or the banner. */
export function dropChildren(world: World, e: Entity): void {
  for (const c of world.query(Parent)) {
    if (world.get(c, Parent)!.entity === e) world.despawn(c);
  }
}

/** Applies a block's new place: the block, its anchor and its deployment point. */
function placeBlock(world: World, e: Entity, x: number, z: number): void {
  const r = world.get(e, Regiment)!;
  const at = world.get(e, Transform)!;
  at.position.set(x, groundY(world, x, z), z);
  // A goal to hold the block's own ground moves with the block.
  if (r.goal !== '' && r.goalX === r.deployX && r.goalZ === r.deployZ) { r.goalX = x; r.goalZ = z; }
  r.deployX = r.ax = x;
  r.deployZ = r.az = z;
}

function leaderBlock(world: World, team: number): Entity {
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.team === team && r.leader !== '') return e;
  }
  return 0;
}

/**
 * Takes a block off the map. The despawn only applies when the system returns, so the block is also marked gone at
 * once: blocks placed later in the same tick (a whole army sent again) neither overlap it nor count it.
 */
function unmuster(world: World, e: Entity): void {
  const r = world.get(e, Regiment)!;
  r.status = 'destroyed';
  r.team = -1;
  world.despawn(e);
}

export const musterSystem = defineSystem({
  name: 'muster',
  stage: 'before',
  run(world) {
    const battle = world.resource(Battle);
    // A map loaded afresh starts a new muster.
    for (const ev of world.events(LevelLoaded)) {
      forgetGround(world);
      for (const e of world.query(Grounded, Transform)) {
        const p = world.get(e, Transform)!.position;
        p.y = groundY(world, p.x, p.z) - world.get(e, Grounded)!.sink;
      }
      Object.assign(battle, { field: ev.level, blueStart: 0, redStart: 0, phase: 'muster', blueLeader: '', redLeader: '', blueTraits: '', redTraits: '', blueName: '', redName: '', blueTitle: '', redTitle: '', time: 0, winner: -1, reason: '', speed: 1, blueLeaderFell: false, redLeaderFell: false, blueAdvanced: false, redAdvanced: false });
    }
    const placed: Rect[] = [];
    /** Cost and count of blocks placed this tick: blue's, then red's. */
    const pending = [0, 0, 0, 0];
    const refuse = (team: number, reason: string): void => world.emit(Refused, { team, reason });

    for (const c of world.commands(ClearArmy)) {
      if (battle.phase !== 'muster') continue;
      for (const e of world.query(Regiment)) {
        const r = world.get(e, Regiment)!;
        if (r.team === c.data.team && r.leader === '') unmuster(world, e);
      }
    }
    for (const c of world.commands(RemoveBlock)) {
      const r = world.get(c.data.regiment, Regiment);
      if (battle.phase !== 'muster' || r === undefined || r.leader !== '') continue;
      unmuster(world, c.data.regiment);
    }
    for (const c of world.commands(ChooseLeader)) {
      const { team, leader } = c.data;
      if (battle.phase !== 'muster') continue;
      if (!contentOf(world).content.has(Leader, leader)) { refuse(team, 'refused-unknown'); continue; }
      const old = leaderBlock(world, team);
      const l = leaderOf(world, leader);
      // A listed commander brings their own traits; a rolled one brings the roll, which must hold together.
      let traits = l.traits.join(' '), name = '', title = '';
      if (l.rolled) {
        const list = splitTraits(c.data.traits);
        const bad = rollProblem(world, list, c.data.name);
        if (bad !== '') { refuse(team, bad); continue; }
        traits = list.join(' ');
        name = c.data.name.trim();
        title = c.data.title;
      }
      let x = c.data.x, z = c.data.z;
      const oldAt = old === 0 ? undefined : world.get(old, Transform)!.position;
      if (x === 0 && z === 0) {
        if (oldAt !== undefined) { x = oldAt.x; z = oldAt.z; } else {
          const zone = zoneOf(rulesOf(world), team);
          x = 0;
          z = team === 0 ? zone.max - 4 : zone.min + 4;
        }
      }
      const why = deployProblem(world, team, l.retinue, x, z, old === 0 ? -1 : old, placed, true);
      if (why !== '') { refuse(team, why); continue; }
      if (old !== 0) world.despawn(old);
      spawnBlock(world, team, l.retinue, x, z, leader);
      const f = footprint(unitOf(world, l.retinue));
      placed.push({ x, z, w: f.w, d: f.d });
      if (team === 0) Object.assign(battle, { blueLeader: leader, blueTraits: traits, blueName: name, blueTitle: title });
      else Object.assign(battle, { redLeader: leader, redTraits: traits, redName: name, redTitle: title });
    }
    for (const c of world.commands(Deploy)) {
      const { team, type, x, z } = c.data;
      const why = deployProblem(world, team, type, x, z, 0, placed, false, pending);
      if (why !== '') { refuse(team, why); continue; }
      // A goal that cannot be given is refused on its own: the block still stands, with no goal.
      let goal = c.data.goal;
      const bad = goalProblem(world, goal, c.data.gx, c.data.gz);
      if (bad !== '') { refuse(team, bad); goal = ''; }
      spawnBlock(world, team, type, x, z, '', goal, goal === '' ? 0 : c.data.gx, goal === '' ? 0 : c.data.gz);
      pending[team * 2] = pending[team * 2]! + unitOf(world, type).cost;
      pending[team * 2 + 1] = pending[team * 2 + 1]! + 1;
      const f = footprint(unitOf(world, type));
      placed.push({ x, z, w: f.w, d: f.d });
    }
    for (const c of world.commands(MoveBlock)) {
      const r = world.get(c.data.regiment, Regiment);
      if (r === undefined || r.status !== 'block') continue;
      const why = deployProblem(world, r.team, r.type, c.data.x, c.data.z, c.data.regiment, placed, r.leader !== '');
      if (why !== '') { refuse(r.team, why); continue; }
      placeBlock(world, c.data.regiment, c.data.x, c.data.z);
    }
    for (const c of world.commands(SetGoal)) {
      const r = world.get(c.data.regiment, Regiment);
      if (r === undefined || r.status !== 'block') continue;
      const why = goalProblem(world, c.data.goal, c.data.x, c.data.z, r.leader !== '');
      if (why !== '') { refuse(r.team, why); continue; }
      r.goal = c.data.goal;
      r.goalX = r.goal === '' ? 0 : c.data.x;
      r.goalZ = r.goal === '' ? 0 : c.data.z;
    }
  },
});
