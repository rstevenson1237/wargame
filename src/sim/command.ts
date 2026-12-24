// The commanders: what a side's commander and their traits do to the army. A commander is a `leader` record (a named
// general) and a list of `trait` records; `commandOf` folds them into one profile, which the battle reads for the aura,
// the bonuses each kind of troops gets, the army's way of fighting and the orders the captains are given.

import { defineResource, type World } from 'display-engine/core';
import { contentOf } from 'display-engine/content';
import { Battle, Regiment } from './components.ts';
import { Goal, Leader, Trait, UnitType } from './kinds.ts';
import type { RulesData, UnitData } from './muster.ts';

export type TraitData = ReturnType<typeof traitOf>;
export type Plan = TraitData['plan'];
export type Doctrine = Exclude<TraitData['doctrine'], 'none'>;

/** What the commander's traits give one kind of troops: added to morale, rally, aim and discipline; multipliers
 * of blows, reloads, pace and the charge. */
export interface Mods {
  morale: number; rally: number; accuracy: number; discipline: number;
  melee: number; reload: number; speed: number; charge: number;
}

/** A side's commander, folded from their record and traits. */
export interface Command {
  /** The `leader` id, or '' for none. */
  leader: string;
  traits: readonly string[];
  /** Metres the aura reaches; morale the army loses if they fall; share added to the points it may spend. */
  aura: number;
  loss: number;
  budget: number;
  /** Morale a second that enemies inside the aura lose. */
  fear: number;
  /** Multiplier of the morale lost to the army's own losses and to friends breaking. */
  shock: number;
  plan: Plan;
  doctrine: Doctrine;
  pursuit: boolean;
  lieutenants: number;
  captainShock: number;
  steadyWait: number;
  /** The bonuses of a unit type, out of the aura (`false`) or inside it (`true`). */
  mods(type: string, inspired: boolean): Mods;
}

export function traitOf(world: World, id: string) {
  return contentOf(world).content.get(Trait, id);
}

/** Every trait id, in muster order. */
export function traitIds(world: World): string[] {
  const { content } = contentOf(world);
  return content.ids(Trait).sort((a, b) => content.get(Trait, a).order - content.get(Trait, b).order);
}

/** Whether a trait's effects reach a unit type, by the trait's `applies`. */
export function appliesTo(u: UnitData, applies: TraitData['applies']): boolean {
  const armour = u.vehicle && !u.lobbed;
  switch (applies) {
    case 'all': return true;
    case 'foot': return !u.cavalry && !u.vehicle;
    case 'horse': return u.cavalry;
    case 'guns': return u.lobbed;
    case 'armour': return armour;
    case 'shooters': return u.ranged > 0 && !u.lobbed && !u.vehicle;
    case 'fighters': return u.ranged === 0;
    case 'mobile': return u.cavalry || armour;
  }
}

const NONE: Mods = { morale: 0, rally: 0, accuracy: 0, discipline: 0, melee: 1, reload: 1, speed: 1, charge: 1 };

/** Folds a commander record and traits into a profile. Unknown ids are left out. */
export function buildCommand(world: World, leader: string, traits: readonly string[]): Command {
  const { content } = contentOf(world);
  const l = leader !== '' && content.has(Leader, leader) ? content.get(Leader, leader) : undefined;
  const list = traits.filter((id) => content.has(Trait, id)).map((id) => content.get(Trait, id));
  const c: Command = {
    leader, traits, aura: l?.aura ?? 0, loss: l?.loss ?? 0, budget: 0, fear: 0, shock: 1, plan: 'none', doctrine: 'steady',
    pursuit: false, lieutenants: 0, captainShock: 1, steadyWait: 1, mods: () => NONE,
  };
  let style = false;
  for (const tr of list) {
    c.aura += tr.aura;
    c.loss += tr.loss;
    c.budget += tr.budget;
    c.fear += tr.fear;
    c.shock *= tr.shock;
    c.pursuit ||= tr.pursuit;
    c.lieutenants += tr.lieutenants;
    c.captainShock *= tr.captainShock;
    c.steadyWait *= tr.steadyWait;
    if (c.plan === 'none' && tr.plan !== 'none') c.plan = tr.plan;
    if (!style && tr.doctrine !== 'none') { c.doctrine = tr.doctrine; style = true; }
  }
  c.aura = Math.max(0, c.aura);
  const cache = new Map<string, [Mods, Mods]>();
  c.mods = (type, inspired) => {
    let pair = cache.get(type);
    if (pair === undefined) {
      const u = content.get(UnitType, type);
      const fold = (aura: boolean): Mods => {
        const m = { ...NONE };
        // Any commander's presence steadies the men near them.
        if (aura && l !== undefined) { m.morale += l.morale; m.rally += l.rally; }
        for (const tr of list) {
          if ((tr.within === 'aura' && !aura) || !appliesTo(u, tr.applies)) continue;
          m.morale += tr.morale; m.rally += tr.rally; m.accuracy += tr.accuracy; m.discipline += tr.discipline;
          m.melee *= tr.melee; m.reload *= tr.reload; m.speed *= tr.speed; m.charge *= tr.charge;
        }
        return m;
      };
      pair = [fold(false), fold(true)];
      cache.set(type, pair);
    }
    return pair[inspired ? 1 : 0];
  };
  return c;
}

interface Cached { content: unknown; leader: string; traits: string; command: Command }

/** Each side's folded commander, rebuilt when the commander, the traits or the content change. Never saved. */
export const CommandCache = defineResource('CommandCache', () => ({ teams: [undefined, undefined] as (Cached | undefined)[] }));

/** The commander of a side, as the battle uses them. */
export function commandOf(world: World, team: number): Command {
  const b = world.resource(Battle);
  const leader = team === 0 ? b.blueLeader : b.redLeader;
  const traits = team === 0 ? b.blueTraits : b.redTraits;
  const { content } = contentOf(world);
  const teams = world.resource(CommandCache).teams;
  const hit = teams[team];
  if (hit !== undefined && hit.content === content && hit.leader === leader && hit.traits === traits) return hit.command;
  const command = buildCommand(world, leader, splitTraits(traits));
  teams[team] = { content, leader, traits, command };
  return command;
}

export const splitTraits = (traits: string): string[] => traits.split(' ').filter((id) => id !== '');

/** The points an army may spend under a commander: the rules' budget and the commander's share more, in tens. */
export function budgetWith(rules: RulesData, command: Pick<Command, 'budget'>): number {
  return Math.round((rules.budget * (1 + command.budget)) / 10) * 10;
}

/** The most traits a rolled commander may have, and the fewest. */
export const MOST_TRAITS = 4;
export const FEWEST_TRAITS = 2;

/**
 * Why a rolled commander's traits may not stand, as a text id, or '' when they may: from two to four known traits,
 * none twice, and at most one plan or style.
 */
export function rollProblem(world: World, traits: readonly string[], name: string): string {
  const { content } = contentOf(world);
  if (name.trim() === '' || name.length > 48) return 'refused-commander';
  if (traits.length < FEWEST_TRAITS || traits.length > MOST_TRAITS) return 'refused-commander';
  if (new Set(traits).size !== traits.length || traits.some((id) => !content.has(Trait, id))) return 'refused-commander';
  const ways = traits.filter((id) => { const g = content.get(Trait, id).group; return g === 'plan' || g === 'style'; });
  return ways.length > 1 ? 'refused-commander' : '';
}

/** The first goal that is pursued as `does`, or ''. */
function goalDoing(world: World, does: string): string {
  const { content } = contentOf(world);
  for (const id of content.ids(Goal)) if (content.get(Goal, id).does === does) return id;
  return '';
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

interface Block { r: NonNullable<ReturnType<typeof regimentOf>>; u: UnitData; cost: number }
const regimentOf = (world: World, e: number) => world.get(e, Regiment);

/**
 * The commander's orders, at the start of the battle: every captain left without a goal at the muster gets one from
 * the commander's plan. A goal the player gave stands. Returns how many orders were given (the battle tells the page
 * with `OrdersGiven`).
 * - `assault`: the foot strike what stands across from them; armour drives through to the enemy's rear; the shooters and
 *   horse are left to their own judgment.
 * - `envelop`: the foot step forward and hold; the horse ride round both flanks and fall on the enemy from behind.
 * - `concentrate`: the foot and armour in the middle and on that side strike the enemy's weaker wing; the far wing and
 *   the guns hold; the shooters and horse are left to their own judgment, to support the blow.
 * - `broad-front`: foot and armour strike straight across, all along the line; the shooters follow at their own range;
 *   the horse wait in reserve.
 * - `defend`: everyone holds the ground they muster on.
 * - `oblique`: the stronger wing strikes the enemy's flank, its horse round the end; the weaker wing holds back; the
 *   shooters are left to their own judgment.
 */
export function issueOrders(world: World, team: number, rules: RulesData, unitOf: (type: string) => UnitData): number {
  const c = commandOf(world, team);
  if (c.plan === 'none') return 0;
  const own: Block[] = [], foe: Block[] = [];
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    if (r.status !== 'block') continue;
    const u = unitOf(r.type);
    // The enemy's commander counts as a target, not in the shape of their line.
    if (r.leader !== '') continue;
    (r.team === team ? own : foe).push({ r, u, cost: u.cost });
  }
  if (foe.length === 0 || own.length === 0) return 0;
  const fwd = team === 0 ? -1 : 1;
  const mean = (list: readonly Block[], f: (b: Block) => number): number => list.reduce((s, b) => s + f(b), 0) / list.length;
  const ex = mean(foe, (b) => b.r.deployX), ez = mean(foe, (b) => b.r.deployZ);
  const ox = mean(own, (b) => b.r.deployX);
  let lo = Infinity, hi = -Infinity, back = ez;
  for (const b of foe) {
    lo = Math.min(lo, b.r.deployX); hi = Math.max(hi, b.r.deployX);
    back = fwd < 0 ? Math.min(back, b.r.deployZ) : Math.max(back, b.r.deployZ);
  }
  /** Half the enemy line's width, and how far out beyond its end the horse ride. */
  const half = (hi - lo) / 2;
  const wide = half + 14;
  const cost = (list: readonly Block[], side: number, x0: number): number =>
    list.filter((b) => Math.sign(b.r.deployX - x0 || 1) === side).reduce((s, b) => s + b.cost, 0);
  // The enemy's weaker wing, and our stronger one.
  const weak = cost(foe, -1, ex) <= cost(foe, 1, ex) ? -1 : 1;
  const weakWing = foe.filter((b) => Math.sign(b.r.deployX - ex || 1) === weak);
  const wx = mean(weakWing, (b) => b.r.deployX), wz = mean(weakWing, (b) => b.r.deployZ);
  const ownHalf = own.reduce((m, b) => Math.max(m, Math.abs(b.r.deployX - ox)), 0);
  const strong = cost(own, -1, ox) > cost(own, 1, ox) ? -1 : 1;

  const ids = { hold: goalDoing(world, 'hold'), strike: goalDoing(world, 'strike'), flank: goalDoing(world, 'flank') };
  let n = 0;
  const give = (b: Block, does: 'hold' | 'strike' | 'flank', x: number, z: number): void => {
    const id = ids[does];
    if (id === '') return;
    b.r.goal = id;
    b.r.planned = true;
    b.r.goalX = Math.round(clamp(x, -rules.half + 6, rules.half - 6) * 2) / 2;
    b.r.goalZ = Math.round(clamp(z, -rules.depth + 6, rules.depth - 6) * 2) / 2;
    n++;
  };
  for (const b of own) {
    if (b.r.goal !== '') continue;
    const u = b.u, x = b.r.deployX, z = b.r.deployZ;
    const horse = u.cavalry, armour = u.vehicle && !u.lobbed, guns = u.lobbed && u.vehicle;
    const shooters = !horse && !armour && !guns && u.ranged > 0;
    const side = Math.sign(x - ox) || 1;
    /** On the far side of the line from the enemy's weaker wing. */
    const far = (x - ox) * weak < -ownHalf / 3;
    switch (c.plan) {
      case 'assault':
        // Tanks drive through to the rear. Horse sent there arrive before the foot and are broken alone, so they are free.
        if (armour) give(b, 'strike', (x + ex) / 2, back);
        else if (!horse && !shooters && !guns) give(b, 'strike', x, ez);
        break;
      case 'envelop':
        if (horse) give(b, 'flank', ex + side * wide, ez + fwd * 12);
        else if (!shooters && !guns && !armour) give(b, 'hold', x, z + fwd * 6);
        else if (armour) give(b, 'strike', x, ez);
        break;
      case 'concentrate':
        // The horse are left to pick their moment: sent ahead, they reach the enemy alone.
        if (horse) break;
        if (guns || (far && !shooters)) give(b, 'hold', x, z);
        else if (!shooters) give(b, 'strike', wx, wz);
        break;
      case 'broad-front':
        // The horse are the reserve. Shooters keep their own range: told to strike, they walk into the enemy's fire.
        if (horse) give(b, 'hold', x, z);
        else if (!shooters && !guns) give(b, 'strike', x, ez);
        break;
      case 'defend':
        give(b, 'hold', x, z);
        break;
      case 'oblique':
        // Told to strike, shooters walk into the enemy's fire; told to hold, they stand out of range.
        if (shooters) break;
        if (side !== strong) give(b, 'hold', x, z);
        else if (horse) give(b, 'flank', ex + strong * wide, ez + fwd * 6);
        else if (!guns) give(b, 'strike', ex + strong * half, ez);
        break;
    }
  }
  return n;
}
