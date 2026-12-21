// Plays a bug report's replay again in Node: `npm run repro -- <file>`, where the file holds a report copied from
// the page's "Report a bug" button (or the issue made from it), or a downloaded `.replay.json`. It restores the
// battle as the page had it, plays every command the player gave at the tick they gave it, checks the state hash
// along the way, and prints how the field stands at the end. `--at <seconds>` stops earlier, at that battle time;
// `-` reads the report from standard input.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkBundle, startBundle, type ReplayBundle, type Sim } from 'display-engine/core';
import { createGameSim } from './headless.ts';
import { decodeReplay } from './report.ts';
import { Battle, Regiment } from './sim/components.ts';

export interface Reproduced {
  sim: Sim;
  bundle: ReplayBundle;
  /** True when every checkpoint and the end hash matched: the battle is exactly the one in the page. */
  matches: boolean;
  /** The first tick whose hash differed, or null. */
  firstMismatch: number | null;
  /** True when the report was made with other content than this checkout's. */
  otherContent: boolean;
}

/**
 * Plays the replay in `text` (see `decodeReplay`) to its end, or until the battle clock reaches `at` seconds. With
 * other content than the report was made with, the battle still plays, but not exactly: `matches` says so.
 */
export async function reproduce(text: string, at = Infinity): Promise<Reproduced> {
  const bundle = await decodeReplay(text);
  const sim = createGameSim(bundle.seed);
  // The page's content may differ from this checkout's (an older build, or KDL changed since): play anyway, and let
  // the hashes tell how far it holds.
  const here = sim.snapshot().content;
  const otherContent = bundle.start.content !== here;
  if (otherContent) bundle.start.content = here;
  startBundle(sim, bundle);
  const hashes = new Map(bundle.checkpoints);
  hashes.set(bundle.end.tick, bundle.end.hash);
  let firstMismatch: number | null = null;
  while (sim.world.tick < bundle.end.tick && sim.world.resource(Battle).time < at) {
    sim.tick(1);
    if (firstMismatch === null && hashes.has(sim.world.tick) && checkBundle(sim, bundle) === false) firstMismatch = sim.world.tick;
  }
  return { sim, bundle, matches: firstMismatch === null && sim.world.tick === bundle.end.tick, firstMismatch, otherContent };
}

/** How the field stands: the battle and every regiment, one line each. */
export function describeField(sim: Sim): string {
  const world = sim.world;
  const b = world.resource(Battle);
  const lines = [`${b.field}: ${b.phase} at ${b.time.toFixed(1)} s, tick ${world.tick}, speed ${b.speed}, winner ${b.winner} ${b.reason}`];
  for (const e of world.query(Regiment)) {
    const r = world.get(e, Regiment)!;
    lines.push([
      `#${e}`, r.team === 0 ? 'blue' : 'red', r.leader !== '' ? `leader:${r.leader}` : r.type, r.status,
      `${r.alive}/${r.men}`, `at ${r.cx.toFixed(1)},${r.cz.toFixed(1)}`, `facing ${r.facing.toFixed(2)}`,
      `target #${r.target}`, r.goal !== '' ? `goal ${r.goal}${r.lost ? ' (lost)' : ''} ${r.goalX},${r.goalZ}` : '',
      `morale ${r.morale.toFixed(0)}`,
    ].filter((s) => s !== '').join('  '));
  }
  return lines.join('\n');
}

async function main(args: string[]): Promise<void> {
  const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--at');
  if (file === undefined) {
    console.log('usage: npm run repro -- <report.txt | replay.json | -> [--at <seconds>]');
    process.exitCode = 2;
    return;
  }
  const atIndex = args.indexOf('--at');
  const at = atIndex >= 0 ? Number(args[atIndex + 1]) : Infinity;
  const text = readFileSync(file === '-' ? 0 : file, 'utf8');
  const { sim, bundle, matches, firstMismatch, otherContent } = await reproduce(text, at);
  console.log(`replay: ${bundle.commands.length} commands, ticks ${bundle.start.tick} to ${bundle.end.tick}, engine ${bundle.engine}`);
  if (bundle.note !== '') console.log(`note: ${bundle.note}`);
  if (otherContent) console.log('the report was made with other content than this checkout has');
  if (at === Infinity) {
    console.log(matches ? 'the hashes match: this is the battle the page played'
      : `the hashes differ from tick ${firstMismatch ?? bundle.end.tick}: other content or code than the page had, so the battle drifts from there`);
  }
  console.log(describeField(sim));
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
