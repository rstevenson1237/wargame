// Whole armies as the page handles them: read from the blocks on the map, sent back as commands (for rematches and
// map changes), or drawn at random. Randomness here is the page's own: it only chooses which commands to send.

import { Transform, type World } from 'display-engine/core';
import { type Engine } from 'display-engine/render';
import { Battle, ChooseLeader, ClearArmy, Deploy, Regiment } from '../sim/components.ts';
import { leaderIds, rulesOf, unitOf, unitTypes, zoneOf } from '../sim/muster.ts';

export interface Army {
  leader: string;
  blocks: { type: string; x: number; z: number }[];
}

/** The army a side has on the map now. */
export function readArmy(world: World, team: number): Army {
  const battle = world.resource(Battle);
  const army: Army = { leader: team === 0 ? battle.blueLeader : battle.redLeader, blocks: [] };
  for (const e of world.query(Regiment, Transform)) {
    const r = world.get(e, Regiment)!;
    if (r.team !== team) continue;
    if (r.leader !== '') { army.leader = r.leader; continue; }
    army.blocks.push({ type: r.type, x: r.deployX, z: r.deployZ });
  }
  return army;
}

/** Sends the commands that set a side's army on the map: its leader where the army had them, then its blocks. */
export function sendArmy(engine: Engine, team: number, army: Army, leaderAt?: { x: number; z: number }): void {
  engine.sim.send(ClearArmy, { team });
  if (army.leader !== '') engine.sim.send(ChooseLeader, { team, leader: army.leader, x: leaderAt?.x ?? 0, z: leaderAt?.z ?? 0 });
  for (const b of army.blocks) engine.sim.send(Deploy, { team, type: b.type, x: b.x, z: b.z });
}

/** Where the leader's block stands now, if they have one. */
export function leaderPlace(world: World, team: number): { x: number; z: number } | undefined {
  for (const e of world.query(Regiment, Transform)) {
    const r = world.get(e, Regiment)!;
    if (r.team === team && r.leader !== '') return { x: r.deployX, z: r.deployZ };
  }
  return undefined;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/**
 * A random army within the budget, laid out as a battle line: foot in front, shooters behind them, guns and tanks at
 * the back, horse on the wings. Each era is equally likely to turn up, so the match-ups are often anachronistic.
 */
export function randomArmy(world: World, team: number): Army {
  const rules = rulesOf(world);
  const zone = zoneOf(rules, team);
  const front = team === 0 ? zone.min : zone.max;
  const back = team === 0 ? 1 : -1;
  const rowZ = (row: number): number => front + back * [6, 14, 21][row]!;
  const cols = [-35, -21, -7, 7, 21, 35];
  const free: { row: number; col: number }[][] = [[], [], []];
  for (let row = 0; row < 3; row++) for (const col of cols) free[row]!.push({ row, col });
  const types = unitTypes(world);
  const army: Army = { leader: pick(leaderIds(world)), blocks: [] };
  let budget = rules.budget;
  let tries = 0;
  while (army.blocks.length < rules.regiments && tries++ < 60) {
    const affordable = types.filter((t) => unitOf(world, t).cost <= budget);
    if (affordable.length === 0) break;
    const type = pick(affordable);
    const u = unitOf(world, type);
    // Rows by role: horse take the outer places of the front row; guns and tanks go to the back.
    const role = u.cavalry ? 'wing' : u.vehicle ? 'back' : u.ranged > 0 ? 'mid' : 'front';
    let spots: { row: number; col: number }[];
    if (role === 'wing') spots = free[0]!.filter((s) => Math.abs(s.col) > 25);
    else if (role === 'back') spots = free[2]!;
    else if (role === 'mid') spots = free[1]!.length > 0 ? free[1]! : free[2]!;
    else spots = free[0]!.filter((s) => Math.abs(s.col) < 25).length > 0 ? free[0]!.filter((s) => Math.abs(s.col) < 25) : free[1]!;
    if (spots.length === 0) continue;
    // Fill from the middle out.
    spots.sort((a, b) => Math.abs(a.col) - Math.abs(b.col));
    const spot = spots[0]!;
    free[spot.row] = free[spot.row]!.filter((s) => s !== spot);
    army.blocks.push({ type, x: spot.col, z: rowZ(spot.row) });
    budget -= u.cost;
  }
  return army;
}
