// Whole armies as the page handles them: read from the blocks on the map, sent back as commands (for rematches and
// map changes), or drawn at random. Randomness here is the page's own: it only chooses which commands to send.

import { Transform, type World } from 'display-engine/core';
import { contentOf } from 'display-engine/content';
import { type Engine } from 'display-engine/render';
import { Battle, ChooseLeader, ClearArmy, Deploy, Regiment } from '../sim/components.ts';
import { leaderIds, leaderOf, rulesOf, unitOf, unitTypes, zoneOf } from '../sim/muster.ts';
import { budgetWith, buildCommand, splitTraits } from '../sim/command.ts';
import { rollCommander, type Commander } from './commanders.ts';
import { ArmyList } from '../sim/kinds.ts';

export interface Block { type: string; x: number; z: number; goal?: string; gx?: number; gz?: number }

export interface Army extends Commander {
  /** Each block, with its captain's goal ('' for none) and the goal's point. */
  blocks: Block[];
  /** Where the leader's block stands, if it is to stand somewhere other than the back of the zone. */
  leaderAt?: { x: number; z: number } | undefined;
}

/** The historic army of a side on a field, if the field has one (content/armies.kdl). */
export function historicArmy(world: World, field: string, team: number): Army | undefined {
  const { content } = contentOf(world);
  for (const id of content.ids(ArmyList)) {
    const a = content.get(ArmyList, id);
    if (a.field !== field || a.team !== team) continue;
    return {
      leader: a.leader,
      blocks: a.regiments.map((r) => ({ type: r.type, x: r.x, z: r.z, goal: r.goal, gx: r.gx, gz: r.gz })),
      leaderAt: a.leaderX === 0 && a.leaderZ === 0 ? undefined : { x: a.leaderX, z: a.leaderZ },
    };
  }
  return undefined;
}

/** The name (a text id) of the historic army of a side on a field, or ''. */
export function historicName(world: World, field: string, team: number): string {
  const { content } = contentOf(world);
  for (const id of content.ids(ArmyList)) {
    const a = content.get(ArmyList, id);
    if (a.field === field && a.team === team) return a.name;
  }
  return '';
}

/**
 * An army moved to a field of another size: each block keeps its place across the field and its depth in the zone,
 * measured from the zone's front. The new field's rules then refuse what does not fit.
 */
export function rescaleArmy(world: World, army: Army, team: number, from: string, to: string): Army {
  const a = rulesOf(world, from), b = rulesOf(world, to);
  const za = zoneOf(a, team), zb = zoneOf(b, team);
  const fa = team === 0 ? za.min : za.max, fb = team === 0 ? zb.min : zb.max;
  const depth = (zb.max - zb.min) / (za.max - za.min);
  const across = b.half / a.half;
  const move = (p: { x: number; z: number }): { x: number; z: number } =>
    ({ x: Math.round(p.x * across * 2) / 2, z: Math.round((fb + (p.z - fa) * depth) * 2) / 2 });
  // A goal's point may be anywhere on the field: it keeps its place across and along the field.
  const along = b.depth / a.depth;
  const moveGoal = (blk: Block): Partial<Block> => (blk.goal === undefined || blk.goal === '' ? {} :
    { goal: blk.goal, gx: Math.round((blk.gx ?? 0) * across * 2) / 2, gz: Math.round((blk.gz ?? 0) * along * 2) / 2 });
  return {
    ...commanderPart(army),
    blocks: army.blocks.map((blk) => ({ type: blk.type, ...move(blk), ...moveGoal(blk) })),
    leaderAt: army.leaderAt === undefined ? undefined : move(army.leaderAt),
  };
}

/** Only the commander of an army: its record, and the roll of a rolled one. */
export function commanderPart(army: Commander): Commander {
  return { leader: army.leader, traits: army.traits, name: army.name, title: army.title };
}

/** The commander a side has now, with their roll if they were rolled. */
export function readCommander(world: World, team: number): Commander {
  const b = world.resource(Battle);
  const leader = team === 0 ? b.blueLeader : b.redLeader;
  if (leader === '' || !leaderOf(world, leader).rolled) return { leader };
  return team === 0 ? { leader, traits: b.blueTraits, name: b.blueName, title: b.blueTitle }
    : { leader, traits: b.redTraits, name: b.redName, title: b.redTitle };
}

/** The army a side has on the map now. */
export function readArmy(world: World, team: number): Army {
  const army: Army = { ...readCommander(world, team), blocks: [] };
  for (const e of world.query(Regiment, Transform)) {
    const r = world.get(e, Regiment)!;
    if (r.team !== team) continue;
    if (r.leader !== '') { army.leaderAt = { x: r.deployX, z: r.deployZ }; continue; }
    army.blocks.push({ type: r.type, x: r.deployX, z: r.deployZ, goal: r.goal, gx: r.goalX, gz: r.goalZ });
  }
  return army;
}

/** Sends the commands that set a side's army on the map: its leader where the army had them, then its blocks. */
export function sendArmy(engine: Engine, team: number, army: Army): void {
  engine.sim.send(ClearArmy, { team });
  const at = army.leaderAt;
  if (army.leader !== '') sendCommander(engine, team, army, at?.x ?? 0, at?.z ?? 0);
  for (const b of army.blocks) engine.sim.send(Deploy, { team, type: b.type, x: b.x, z: b.z, goal: b.goal ?? '', gx: b.gx ?? 0, gz: b.gz ?? 0 });
}

/** Chooses a side's commander, with their roll; their retinue goes at (x, z), or where it stood when both are 0. */
export function sendCommander(engine: Engine, team: number, c: Commander, x = 0, z = 0): void {
  engine.sim.send(ChooseLeader, { team, leader: c.leader, x, z, traits: c.traits ?? '', name: c.name ?? '', title: c.title ?? '' });
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/**
 * A random army within the budget, laid out as a battle line: foot in front, shooters behind them, guns and tanks at
 * the back, horse on the wings. Each era is equally likely to turn up, so the match-ups are often anachronistic.
 */
export function randomArmy(world: World, team: number, field: string): Army {
  const rules = rulesOf(world, field);
  const zone = zoneOf(rules, team);
  const front = team === 0 ? zone.min : zone.max;
  const back = team === 0 ? 1 : -1;
  // Rows 8 metres apart from the front of the zone, and columns 14 metres apart across most of the field, enough
  // places for the most regiments the rules allow.
  const rows = Math.max(3, Math.min(6, Math.floor((zone.max - zone.min - 4) / 8)));
  const rowZ = (row: number): number => front + back * (6 + row * 8);
  const span = Math.floor((rules.half * 0.85) / 14);
  const cols: number[] = [];
  for (let i = -span; i <= span; i++) cols.push(i * 14);
  const wing = span * 14 * 0.7;
  const free: { row: number; col: number }[][] = [];
  for (let row = 0; row < rows; row++) free.push(cols.map((col) => ({ row, col })));
  const last = rows - 1;
  const types = unitTypes(world);
  // A commander from the list two times in three, else one rolled; the army is bought within what they allow.
  const commander: Commander = Math.random() < 2 / 3 ? { leader: pick(leaderIds(world)) } : rollCommander(world);
  const traits = commander.traits ?? (commander.leader === '' ? '' : leaderOf(world, commander.leader).traits.join(' '));
  const army: Army = { ...commander, blocks: [] };
  let budget = budgetWith(rules, buildCommand(world, commander.leader, splitTraits(traits)));
  let tries = 0;
  while (army.blocks.length < rules.regiments && tries++ < rules.regiments * 6) {
    const affordable = types.filter((t) => unitOf(world, t).cost <= budget);
    if (affordable.length === 0) break;
    const type = pick(affordable);
    const u = unitOf(world, type);
    // Rows by role: horse take the outer places of the front row; guns and tanks go to the back.
    const role = u.cavalry ? 'wing' : u.vehicle ? 'back' : u.skirmish ? 'front' : u.ranged > 0 ? 'mid' : 'front';
    let spots: { row: number; col: number }[];
    // Each role takes the first of its rows with room; skirmishers go out in front with the foot.
    const firstFree = (list: readonly number[], keep: (s: { col: number }) => boolean = () => true): { row: number; col: number }[] => {
      for (const row of list) {
        const open = free[row]!.filter(keep);
        if (open.length > 0) return open;
      }
      return [];
    };
    const all = [...Array(rows).keys()];
    if (role === 'wing') spots = firstFree(all, (s) => Math.abs(s.col) >= wing);
    else if (role === 'back') spots = firstFree([last, last - 1, ...all]);
    else if (role === 'mid') spots = firstFree([1, 2, ...all]);
    else spots = firstFree([0, ...all], (s) => Math.abs(s.col) < wing);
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
