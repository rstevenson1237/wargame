// The game played in Node with the commands the page sends: no browser, the same rules. Run with `npm test`.

import { describe, expect, it } from 'vitest';
import { type Sim } from 'display-engine/core';
import { loadLevel } from 'display-engine/content';
import { headlessGame } from './headless.ts';
import { Battle, Begin, ChooseLeader, Deploy, Fallen, Regiment, Soldier } from './sim/components.ts';
import { armyCost, regimentCount } from './sim/muster.ts';

type Army = [type: string, x: number, z: number][];

function muster(sim: Sim, blue: Army, red: Army, leaders: [string, string] = ['strategos', 'warlord']): void {
  sim.send(ChooseLeader, { team: 0, leader: leaders[0], x: 0, z: 0 });
  sim.send(ChooseLeader, { team: 1, leader: leaders[1], x: 0, z: 0 });
  for (const [type, x, z] of blue) sim.send(Deploy, { team: 0, type, x, z });
  for (const [type, x, z] of red) sim.send(Deploy, { team: 1, type, x, z: -z });
  sim.tick(1);
}

/** Runs the battle to its end, or `most` seconds. Returns the seconds it took. */
function fight(sim: Sim, most = 400): number {
  sim.send(Begin, {});
  const rate = 30;
  for (let i = 0; i < most * rate && sim.world.resource(Battle).phase !== 'over'; i++) sim.tick(1);
  return sim.world.resource(Battle).time;
}

const LINE: Army = [['hoplites', -14, 22], ['legionaries', 0, 22], ['archers', 14, 26], ['knights', -28, 26], ['musketeers', 28, 24]];

describe('mustering', () => {
  it('places blocks inside the zone and budget, and refuses the rest', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['tanks', 0, 30]]);
    expect(regimentCount(sim.world, 0)).toBe(5);
    expect(regimentCount(sim.world, 1)).toBe(1);
    expect(armyCost(sim.world, 0)).toBe(120 + 150 + 110 + 200 + 150);
    // Outside the zone, on top of another block, and over budget.
    sim.send(Deploy, { team: 0, type: 'hoplites', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'hoplites', x: 0, z: 22 });
    for (let i = 0; i < 8; i++) sim.send(Deploy, { team: 1, type: 'tanks', x: -40 + i * 10, z: -40 });
    sim.tick(1);
    expect(regimentCount(sim.world, 0)).toBe(5);
    expect(armyCost(sim.world, 1)).toBeLessThanOrEqual(1500);
  });
});

describe('the battle', () => {
  it('breaks blocks into soldiers and fights to a winner', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['pikemen', -14, 22], ['riflemen', 0, 26], ['hussars', 26, 26], ['cannon', 0, 38], ['hoplites', 14, 22]]);
    sim.send(Begin, {});
    sim.tick(1);
    expect(sim.world.query(Soldier).size).toBe(20 + 20 + 16 + 10 + 20 + 5 + 24 + 12 + 12 + 3 + 20 + 5);
    const time = fight(sim);
    const battle = sim.world.resource(Battle);
    expect(battle.phase).toBe('over');
    expect(battle.winner).toBeGreaterThanOrEqual(0);
    expect(sim.world.query(Fallen).size).toBeGreaterThan(20);
    expect(time).toBeLessThan(300);
    let kills = 0;
    for (const e of sim.world.query(Regiment)) kills += sim.world.get(e, Regiment)!.kills;
    expect(kills).toBe(sim.world.query(Fallen).size);
  });

  it('starts a new muster when the map is loaded again', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['tanks', 0, 30]]);
    fight(sim, 30);
    loadLevel(sim.world, 'meadow');
    muster(sim, LINE, [['tanks', 0, 30]]);
    expect(sim.world.resource(Battle).phase).toBe('muster');
    expect(regimentCount(sim.world, 0)).toBe(5);
  });

  it('repeats exactly: the same commands give the same state hash', () => {
    const play = (): string => {
      const sim = headlessGame();
      muster(sim, LINE, [['tanks', 0, 30], ['archers', 20, 30]]);
      fight(sim, 60);
      return sim.hash();
    };
    expect(play()).toBe(play());
  });
});
