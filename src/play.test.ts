// The game played in Node with the commands the page sends: no browser, the same rules. Run with `npm test`.

import { describe, expect, it } from 'vitest';
import { type Sim } from 'display-engine/core';
import { contentOf, loadLevel } from 'display-engine/content';
import { heightAt } from 'display-engine/procgen/gen';
import { headlessGame } from './headless.ts';
import { Battle, Begin, ChooseLeader, Deploy, Fallen, Refused, Regiment, Soldier } from './sim/components.ts';
import { armyCost, regimentCount, rulesOf } from './sim/muster.ts';
import { ArmyList, Battlefield, UnitType } from './sim/kinds.ts';
import { content } from './content.gen.ts';
import { groundKindOf, groundTypeAt, waterDepthAt } from './sim/terrain.ts';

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

describe('grand fields', () => {
  /** Sets a field's historic armies by command, as the muster panel does, and returns the refusals. */
  function historic(sim: Sim, field: string): string[] {
    const refused: string[] = [];
    const stop = sim.on(Refused, (r) => refused.push(`${r.team} ${r.reason}`));
    const { content } = contentOf(sim.world);
    for (const id of content.ids(ArmyList)) {
      const a = content.get(ArmyList, id);
      if (a.field !== field) continue;
      sim.send(ChooseLeader, { team: a.team, leader: a.leader, x: a.leaderX, z: a.leaderZ });
      for (const r of a.regiments) sim.send(Deploy, { team: a.team, type: r.type, x: r.x, z: r.z });
    }
    sim.tick(1);
    stop();
    return refused;
  }

  it('use the grand rules: a larger budget, more regiments and deeper zones', () => {
    const sim = headlessGame('plain');
    sim.tick(1);
    const rules = rulesOf(sim.world);
    expect(rules.budget).toBe(4500);
    expect(rules.regiments).toBe(30);
    // Twenty blocks far out on the field, where a skirmish map would refuse them.
    const blue: Army = Array.from({ length: 20 }, (_, i) => ['hoplites', -133 + (i % 10) * 29, 40 + Math.floor(i / 10) * 40]);
    muster(sim, blue, [['tanks', 120, 90]]);
    expect(regimentCount(sim.world, 0)).toBe(20);
    expect(regimentCount(sim.world, 1)).toBe(1);
  });

  it('shape the ground: the crest of Senlac Hill stands well above the valley below it', () => {
    const sim = headlessGame('hastings');
    sim.tick(1);
    expect(heightAt(sim.world, 0, -48)! - heightAt(sim.world, 0, 0)!).toBeGreaterThan(8);
  });

  it('lay water and grounds: the Clain is deep, the Roman road fords it, the field is dry', () => {
    const sim = headlessGame('tours');
    sim.tick(1);
    expect(waterDepthAt(sim.world, -80, 140)).toBeGreaterThan(1.2);
    expect(groundTypeAt(sim.world, -80, 140)).toBe('deep');
    const ford = waterDepthAt(sim.world, 4, 146);
    expect(ford).toBeGreaterThan(0.1);
    expect(ford).toBeLessThan(0.6);
    expect(groundTypeAt(sim.world, 4, 146)).toBe('ford');
    expect(groundTypeAt(sim.world, -2, 40)).toBe('road');
    expect(groundTypeAt(sim.world, -125, -62)).toBe('forest');
    expect(waterDepthAt(sim.world, 60, 30)).toBe(0);
    expect(groundTypeAt(sim.world, 999, 0)).toBe('');
    expect(groundKindOf(sim.world, 'forest').hides).toBe(true);
    expect(groundKindOf(sim.world, '').slow).toBe(1);
  });

  it('keep every deployment zone on dry ground, on every map', () => {
    for (const field of content.ids(Battlefield)) {
      const sim = headlessGame(field);
      sim.tick(1);
      const rules = rulesOf(sim.world, field);
      let wet = 0, all = 0;
      for (let x = -rules.half; x <= rules.half; x += 4) {
        for (let z = rules.zoneFront; z <= rules.zoneBack; z += 4) {
          for (const side of [z, -z]) {
            all++;
            if (waterDepthAt(sim.world, x, side) > 0.9) wet++;
          }
        }
      }
      expect({ field, wet: wet / all < 0.03 }).toEqual({ field, wet: true });
      expect(groundTypeAt(sim.world, 0, 0)).not.toBe('');
    }
  }, 60_000);

  for (const field of ['tours', 'hastings', 'waterloo', 'gettysburg']) {
    it(`set every regiment of the historic armies at ${field}`, () => {
      const sim = headlessGame(field);
      sim.tick(1);
      expect(historic(sim, field)).toEqual([]);
      expect(regimentCount(sim.world, 0)).toBeGreaterThan(15);
      expect(regimentCount(sim.world, 1)).toBeGreaterThan(15);
    });
  }

  it('fight a historic battle until one army quits the field', () => {
    const sim = headlessGame('waterloo');
    sim.tick(1);
    historic(sim, 'waterloo');
    sim.send(Begin, {});
    sim.tick(1);
    expect(sim.world.query(Soldier).size).toBeGreaterThan(700);
    fight(sim, 720);
    const battle = sim.world.resource(Battle);
    expect(battle.phase).toBe('over');
    expect(battle.winner).toBeGreaterThanOrEqual(0);
    expect(['break', 'rout']).toContain(battle.reason);
  }, 60_000);
});

describe('new troop types', () => {
  it('skirmishers fall back from foot that comes for them', () => {
    const sim = headlessGame();
    muster(sim, [['slingers', 0, 30]], [['hoplites', 0, 22]]);
    sim.send(Begin, {});
    let withdrew = false;
    for (let i = 0; i < 30 * 40 && !withdrew; i++) {
      sim.tick(1);
      for (const e of sim.world.query(Regiment)) if (sim.world.get(e, Regiment)!.status === 'withdrawing') withdrew = true;
    }
    expect(withdrew).toBe(true);
  });

  it('every buyable unit fights: none is left without kills against unarmoured foot', () => {
    const { content } = contentOf(headlessGame().world);
    const types = content.ids(UnitType).filter((id) => content.get(UnitType, id).cost > 0);
    expect(types.length).toBeGreaterThanOrEqual(25);
    for (const type of types) {
      const sim = headlessGame();
      muster(sim, [[type, 0, 30]], [['musketeers', 0, 22]]);
      fight(sim, 120);
      let kills = 0;
      for (const e of sim.world.query(Regiment)) {
        const r = sim.world.get(e, Regiment)!;
        if (r.team === 0 && r.leader === '') kills += r.kills;
      }
      expect(kills, type).toBeGreaterThan(0);
    }
  }, 120_000);
});
