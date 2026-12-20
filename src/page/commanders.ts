// Commanders as the page shows and rolls them. A listed commander's name and traits are in their `leader` record; a
// rolled one's are in the Battle resource. Rolling uses the page's own randomness: it only chooses the command to send.

import { type World } from 'display-engine/core';
import { contentOf } from 'display-engine/content';
import { Battle } from '../sim/components.ts';
import { NamePool } from '../sim/kinds.ts';
import { FEWEST_TRAITS, MOST_TRAITS, splitTraits, traitIds, traitOf } from '../sim/command.ts';
import { leaderOf, rolledLeader } from '../sim/muster.ts';

type Text = (id: string, extra?: Record<string, string | number>) => string;

/** A commander as a side's army carries them: the record, and for a rolled one the roll. */
export interface Commander { leader: string; traits?: string | undefined; name?: string | undefined; title?: string | undefined }

/** A side's commander, ready to show: name, epithet and a line about them, and their trait ids. */
export function commanderOf(world: World, team: number, text: Text): { name: string; title: string; blurb: string; traits: string[] } {
  const b = world.resource(Battle);
  const id = team === 0 ? b.blueLeader : b.redLeader;
  if (id === '') return { name: '', title: '', blurb: '', traits: [] };
  const l = leaderOf(world, id);
  const rolledName = team === 0 ? b.blueName : b.redName;
  const rolledTitle = team === 0 ? b.blueTitle : b.redTitle;
  return {
    name: l.rolled && rolledName !== '' ? rolledName : text(l.name),
    title: text(l.rolled && rolledTitle !== '' ? rolledTitle : l.title),
    blurb: text(l.blurb),
    traits: splitTraits(team === 0 ? b.blueTraits : b.redTraits),
  };
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/**
 * An imagined commander: a name from the pool, and two to four traits. Three times in four they have a plan, else a
 * style; then traits of other groups, no two of the same group where the pool allows.
 */
export function rollCommander(world: World): Commander {
  const { content } = contentOf(world);
  const leader = rolledLeader(world);
  if (leader === '') return { leader: '' };
  const all = traitIds(world);
  const plans = all.filter((id) => traitOf(world, id).group === 'plan');
  const styles = all.filter((id) => traitOf(world, id).group === 'style');
  const first = Math.random() < 0.75 || styles.length === 0 ? pick(plans) : pick(styles);
  const traits = [first];
  const want = FEWEST_TRAITS + Math.floor(Math.random() * (MOST_TRAITS - FEWEST_TRAITS + 1));
  const rest = all.filter((id) => { const g = traitOf(world, id).group; return g !== 'plan' && g !== 'style'; });
  while (traits.length < want) {
    const used = new Set(traits.map((id) => traitOf(world, id).group));
    const fresh = rest.filter((id) => !traits.includes(id) && !used.has(traitOf(world, id).group));
    const open = fresh.length > 0 ? fresh : rest.filter((id) => !traits.includes(id));
    if (open.length === 0) break;
    traits.push(pick(open));
  }
  const pools = content.ids(NamePool).map((id) => content.get(NamePool, id));
  const pool = pools.length > 0 ? pick(pools) : undefined;
  const given = pool !== undefined && pool.given.length > 0 ? pick(pool.given) : '';
  const family = pool !== undefined && pool.family.length > 0 ? pick(pool.family) : '';
  const name = `${given} ${family}`.trim();
  const title = pool !== undefined && pool.epithets.length > 0 ? pick(pool.epithets) : '';
  return { leader, traits: traits.join(' '), name, title };
}
