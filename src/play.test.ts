// The game played in Node with the commands the page sends: no browser, the same rules. Run with `npm test`.

import { describe, expect, it } from 'vitest';
import { type Sim } from 'display-engine/core';
import { contentOf, loadLevel } from 'display-engine/content';
import { heightAt } from 'display-engine/procgen/gen';
import { headlessGame } from './headless.ts';
import {
  Battle, Begin, CaptainFell, CaptainPromoted, ChooseLeader, ClearArmy, Deploy, Fallen, GeneralAdvance, GoalReached, OrdersGiven, Refused,
  Regiment, SetGoal, SetSpeed, Soldier, Tread,
} from './sim/components.ts';
import { armyCost, budgetOf, regimentCount, rulesOf } from './sim/muster.ts';
import { ArmyList, Battlefield, Leader, UnitType } from './sim/kinds.ts';
import { commandOf, rollProblem } from './sim/command.ts';
import { content } from './content.gen.ts';
import { groundKindOf, groundTypeAt, waterDepthAt } from './sim/terrain.ts';
import { canSee, groundOf, insideBox, wallCover } from './sim/ground.ts';
import { fieldIntensity, fieldMusic } from './sim/soundscape.ts';
import { ENGINE_VERSION, Parent, Recorder, Transform } from 'display-engine/core';
import { EchoZone, SoundRequested, Sounds } from 'display-engine/audio';
import { decodeReplay, encodeReplay, reportText } from './report.ts';
import { reproduce } from './repro.ts';
import { deployProblem, unitOf } from './sim/muster.ts';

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

describe('mustering again', () => {
  it('takes an army sent again in one tick, as the Historic armies button does: the old blocks make way', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['tanks', 0, 30]]);
    sim.send(ClearArmy, { team: 0 });
    for (const [type, x, z] of LINE) sim.send(Deploy, { team: 0, type, x, z });
    sim.tick(1);
    expect(regimentCount(sim.world, 0)).toBe(5);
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
      for (const r of a.regiments) sim.send(Deploy, { team: a.team, type: r.type, x: r.x, z: r.z, goal: r.goal, gx: r.gx, gz: r.gz });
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
    // Napoleon throws his army at one wing; Wellington holds, then advances once the French are spent.
    expect(battle.winner).toBe(1);
  }, 150_000);
});

describe('steadiness', () => {
  it('keeps regiments to one mind and men from shaking in a press, through the first two and a half minutes of Waterloo', () => {
    const sim = headlessGame('waterloo');
    sim.tick(1);
    const { content } = contentOf(sim.world);
    for (const id of content.ids(ArmyList)) {
      const a = content.get(ArmyList, id);
      if (a.field !== 'waterloo') continue;
      sim.send(ChooseLeader, { team: a.team, leader: a.leader, x: a.leaderX, z: a.leaderZ });
      for (const r of a.regiments) sim.send(Deploy, { team: a.team, type: r.type, x: r.x, z: r.z, goal: r.goal, gx: r.gx, gz: r.gz });
    }
    sim.tick(1);
    sim.send(Begin, {});
    sim.tick(1);
    const world = sim.world;
    // A flicker: a regiment's status changes, and changes again within half a second. A shake: a man turns back
    // on the way he moved, and does it again within four ticks.
    const status = new Map<number, { status: string; at: number }>();
    const walk = new Map<number, { x: number; z: number; vx: number; vz: number; turned: number }>();
    let flickers = 0, shakes = 0;
    for (let tick = 0; tick < 30 * 150 && world.resource(Battle).phase === 'battle'; tick++) {
      sim.tick(1);
      for (const e of world.query(Regiment)) {
        const r = world.get(e, Regiment)!;
        const was = status.get(e);
        if (was === undefined) status.set(e, { status: r.status, at: tick });
        else if (was.status !== r.status) {
          if (tick - was.at < 15) flickers++;
          was.status = r.status; was.at = tick;
        }
      }
      for (const e of world.query(Soldier, Transform)) {
        if (world.get(e, Soldier)!.hp <= 0) continue;
        const p = world.get(e, Transform)!.position;
        const w = walk.get(e);
        if (w === undefined) { walk.set(e, { x: p.x, z: p.z, vx: 0, vz: 0, turned: -99 }); continue; }
        const vx = p.x - w.x, vz = p.z - w.z;
        const m = Math.hypot(vx, vz), pm = Math.hypot(w.vx, w.vz);
        if (m > 0.02 && pm > 0.02 && (vx * w.vx + vz * w.vz) / (m * pm) < -0.5) {
          if (tick - w.turned <= 4) shakes++;
          w.turned = tick;
        }
        if (m > 0.02) { w.vx = vx; w.vz = vz; }
        w.x = p.x; w.z = p.z;
      }
    }
    // Before the fixes for wavering this field gave 66 flickers and 58 shakes in this time; after, 5 and 35.
    expect(flickers).toBeLessThanOrEqual(10);
    expect(shakes).toBeLessThanOrEqual(45);
  }, 120_000);
});

describe('bug reports', () => {
  it('carry a replay that plays the battle again to the same state hash', async () => {
    const sim = headlessGame();
    // As the page does: the recording starts when the map is loaded.
    const recorder = new Recorder(sim, { every: 30 });
    recorder.mark();
    muster(sim, LINE, [['pikemen', -14, 22], ['riflemen', 0, 26], ['hussars', 26, 26]]);
    sim.send(Begin, {});
    for (let i = 0; i < 300; i++) { sim.tick(1); recorder.afterTicks(); }
    sim.send(SetSpeed, { speed: 2 });
    for (let i = 0; i < 150; i++) { sim.tick(1); recorder.afterTicks(); }
    const bundle = recorder.bundle('wargame', 'the pikemen turn back and forth');
    const code = await encodeReplay(bundle);
    const report = reportText({
      note: 'the pikemen turn back and forth', level: 'meadow', phase: 'battle', time: '0:20', speed: 2, tick: sim.world.tick,
      sides: ['Blue: Strategos'], build: 'test', engine: ENGINE_VERSION, content: bundle.content, seed: bundle.seed, page: '/',
      browser: 'node', warnings: [],
    }, code, true);
    // Small enough to paste, and read back whole from the middle of the text, code fence and all.
    expect(report.length).toBeLessThan(60_000);
    expect((await decodeReplay(report)).end).toEqual(bundle.end);
    const again = await reproduce(`Here it is:\n\n${report}\n\nthanks`);
    expect(again.matches).toBe(true);
    expect(again.otherContent).toBe(false);
    expect(again.sim.hash()).toBe(sim.hash());
    // A downloaded bundle works as well as a pasted code.
    expect((await reproduce(JSON.stringify(bundle))).matches).toBe(true);
  }, 30_000);
});

describe('the soundscape', () => {
  it('plays the latest age on the field: plain for swords and bows, drums for muskets, engines for tanks', () => {
    const sim = headlessGame();
    sim.tick(1);
    expect(fieldMusic(sim.world)).toBe('ancient');
    muster(sim, [['hoplites', -14, 22], ['archers', 14, 26]], [['knights', -14, 26]]);
    expect(fieldMusic(sim.world)).toBe('ancient');
    sim.send(Deploy, { team: 1, type: 'musketeers', x: 20, z: -24 });
    sim.tick(1);
    expect(fieldMusic(sim.world)).toBe('powder');
    sim.send(Deploy, { team: 0, type: 'tanks', x: 30, z: 30 });
    sim.tick(1);
    expect(fieldMusic(sim.world)).toBe('modern');
  });

  it('rises from the muster to the march to the fight, and falls to the aftermath, with a din for the battle alone', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['pikemen', -14, 22], ['hoplites', 0, 22], ['musketeers', 14, 24]]);
    const loops = (): string[] => [...sim.world.query(Sounds)].flatMap((e) => sim.world.get(e, Sounds)!.loop);
    expect(loops()).toEqual(['wind']);
    expect(sim.world.query(EchoZone).size).toBe(1);
    let now = fieldIntensity(sim.world, null);
    const heard = [now];
    sim.send(Begin, {});
    for (let i = 0; i < 400 * 30 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      if (i === 5) expect(loops().sort()).toEqual(['volleys', 'wind']);
      const next = fieldIntensity(sim.world, now);
      if (next !== now) heard.push(now = next);
    }
    expect(heard.slice(0, 3)).toEqual(['calm', 'explore', 'fight']);
    expect(heard.at(-1)).toBe('calm');
    // It follows the battle, not each blow: a handful of changes, never a flicker.
    expect(heard.length).toBeLessThan(14);
    expect(fieldMusic(sim.world)).toBe('after');
    sim.tick(2);
    expect(loops()).toEqual(['wind']);
  });
});

describe('the tread of the march', () => {
  it('goes with regiments while they march, by what they march on, and each raises its cry once', () => {
    const sim = headlessGame();
    muster(sim, [['hoplites', -14, 22], ['knights', 14, 26]], [['pikemen', 0, 22]]);
    const cries = new Map<number, number>();
    sim.on(SoundRequested, (ev) => { if (ev.cue === 'war-cry' || ev.cue === 'horse-cry') cries.set(ev.entity, (cries.get(ev.entity) ?? 0) + 1); });
    sim.send(Begin, {});
    const heard = new Set<string>();
    for (let i = 0; i < 60 * 30 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      const seen = new Set<number>();
      for (const e of sim.world.query(Tread)) {
        const of = sim.world.get(e, Parent)!.entity;
        expect(seen.has(of), 'one tread a regiment').toBe(false);
        seen.add(of);
        for (const cue of sim.world.get(e, Sounds)!.loop) heard.add(cue);
      }
    }
    expect([...heard].sort()).toEqual(['feet', 'hooves']);
    expect(cries.size).toBeGreaterThanOrEqual(3);
    expect([...cries.values()].every((n) => n === 1)).toBe(true);
  });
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

describe('ground and buildings', () => {
  /** Every living soldier: where it stands and how wide it is. */
  function bodies(sim: Sim): { x: number; z: number; r: number; team: number }[] {
    const out = [];
    for (const e of sim.world.query(Soldier, Transform)) {
      const s = sim.world.get(e, Soldier)!;
      if (s.hp <= 0) continue;
      const p = sim.world.get(e, Transform)!.position;
      out.push({ x: p.x, z: p.z, r: unitOf(sim.world, s.type).radius, team: s.team });
    }
    return out;
  }

  it('keeps every body apart, friend or foe, through a whole battle', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['pikemen', -14, 22], ['riflemen', 0, 26], ['hussars', 26, 26], ['cannon', 0, 38], ['hoplites', 14, 22]]);
    sim.send(Begin, {});
    let worst = Infinity, checks = 0;
    for (let i = 0; i < 30 * 200 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      if (i % 15 !== 0) continue;
      const list = bodies(sim);
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) {
          const p = list[a]!, q = list[b]!;
          const d = Math.hypot(p.x - q.x, p.z - q.z);
          if (d < 3) { worst = Math.min(worst, d / (p.r + q.r)); checks++; }
        }
      }
    }
    expect(checks).toBeGreaterThan(1000);
    // Two bodies in a press may touch, never stand in each other.
    expect(worst).toBeGreaterThan(0.85);
  }, 60_000);

  it('makes buildings solid: men march round a row of houses, never through it', () => {
    const sim = headlessGame('proving-works');
    sim.tick(1);
    muster(sim, [['hoplites', -2, 28]], [['knights', -2, 28]]);
    sim.send(Begin, {});
    const map = groundOf(sim.world);
    let inside = 0, round = false;
    for (let i = 0; i < 30 * 90 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      for (const b of bodies(sim)) {
        if (insideBox(map, b.x, b.z, 0)) inside++;
        // The houses stand from x -19 to 17 along z 0: the way round is the gap on the right.
        if (b.team === 1 && Math.abs(b.z) < 3 && b.x > 17) round = true;
      }
    }
    expect(inside).toBe(0);
    expect(round).toBe(true);
    expect(sim.world.query(Fallen).size).toBeGreaterThan(5);
  }, 60_000);

  it('crosses a river only at the ford', () => {
    const sim = headlessGame('proving-river');
    sim.tick(1);
    muster(sim, [['hoplites', -30, 28]], [['hoplites', -30, 28]], ['strategos', 'warlord']);
    sim.send(Begin, {});
    const rules = rulesOf(sim.world);
    let deepest = 0, wrongPlace = 0, crossed = false;
    for (let i = 0; i < 30 * 120 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      for (const b of bodies(sim)) {
        deepest = Math.max(deepest, waterDepthAt(sim.world, b.x, b.z));
        // The river runs along z 0; its ford is at x 30.
        if (Math.abs(b.z) < 2 && Math.abs(b.x - 30) > 10) wrongPlace++;
        if (b.team === 1 && b.z > 6) crossed = true;
      }
    }
    expect(wrongPlace).toBe(0);
    expect(deepest).toBeLessThan(rules.fordDepth + 0.1);
    expect(crossed).toBe(true);
    expect(sim.world.query(Fallen).size).toBeGreaterThan(5);
  }, 60_000);

  it('never lets a man stand deeper than he can wade, even at a steep river bank', () => {
    const sim = headlessGame('crossing');
    sim.tick(1);
    muster(sim, [['hoplites', -14, 22], ['legionaries', 0, 22], ['knights', -28, 26], ['cannon', 0, 40]],
      [['hoplites', 14, 22], ['legionaries', 0, 22], ['hussars', 28, 26], ['cannon', 0, 40]]);
    sim.send(Begin, {});
    const rules = rulesOf(sim.world);
    let deepest = 0;
    for (let i = 0; i < 30 * 150 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      if (i % 3 !== 0) continue;
      for (const b of bodies(sim)) deepest = Math.max(deepest, waterDepthAt(sim.world, b.x, b.z));
    }
    expect(deepest).toBeLessThanOrEqual(rules.fordDepth);
  }, 60_000);

  it('sends shooters to high ground to shoot from, and waiting foot to the nearest rise', () => {
    const sim = headlessGame('ridge');
    sim.tick(1);
    const map = groundOf(sim.world);
    muster(sim, [['archers', 14, 30], ['musketeers', 28, 26], ['crossbowmen', -30, 30], ['hoplites', -14, 22]],
      [['archers', 14, 30], ['musketeers', 28, 26], ['crossbowmen', -30, 30], ['hoplites', -14, 22]]);
    sim.send(Begin, {});
    let rise = 0, n = 0;
    for (let i = 0; i < 30 * 60 && sim.world.resource(Battle).phase !== 'over'; i++) {
      sim.tick(1);
      if (i % 10 !== 0) continue;
      for (const e of sim.world.query(Regiment)) {
        const r = sim.world.get(e, Regiment)!;
        const t = r.target === 0 ? undefined : sim.world.get(r.target, Regiment);
        if (t === undefined || r.status !== 'holding' || r.leader !== '') continue;
        rise += map.heightAt(r.cx, r.cz) - map.heightAt(t.cx, t.cz);
        n++;
      }
    }
    // Both armies want the high ground, so they cannot both stand above the other; on average they stand above
    // the regiments they face rather than below (the straight approach gave about a tenth of a metre below).
    expect(n).toBeGreaterThan(50);
    expect(rise / n).toBeGreaterThan(0.5);
  }, 60_000);

  it('hides men behind a crest or a house, and shelters them behind a low wall', () => {
    const sim = headlessGame('proving-works');
    sim.tick(1);
    const map = groundOf(sim.world);
    const rules = rulesOf(sim.world);
    const see = (ax: number, az: number, bx: number, bz: number): boolean =>
      canSee(map, rules, ax, map.heightAt(ax, az) + rules.eye, az, bx, map.heightAt(bx, bz) + rules.mark, bz);
    // Over the ridge on the left, through the row of houses in the middle, and across open grass on the right.
    expect(see(-60, 20, -60, -20)).toBe(false);
    expect(see(0, 10, 0, -10)).toBe(false);
    expect(see(40, 20, 40, -20)).toBe(true);
    // From the ridge's crest, both sides are in sight.
    expect(see(-60, 0, -60, 25)).toBe(true);
    // The field wall runs along z 18: a man just behind it is sheltered from in front, not from behind, and not
    // when he stands well back from it.
    expect(wallCover(map, -32, -10, -32, 19.2, rules.wallReach)).toBeLessThan(1);
    expect(wallCover(map, -32, 40, -32, 19.2, rules.wallReach)).toBe(1);
    expect(wallCover(map, -32, -10, -32, 30, rules.wallReach)).toBe(1);
  });

  it('sends shooters with no one in sight forward until they find someone', () => {
    const sim = headlessGame('proving-works');
    sim.tick(1);
    muster(sim, [['musketeers', -2, 17]], [['musketeers', -2, 17]]);
    sim.send(Begin, {});
    sim.tick(30 * 2);
    let shots = 0;
    for (const e of sim.world.query(Regiment)) shots += sim.world.get(e, Regiment)!.shots;
    expect(shots).toBe(0);
    let advanced = false;
    for (let i = 0; i < 30 * 60 && shots === 0; i++) {
      sim.tick(1);
      for (const e of sim.world.query(Regiment)) {
        const r = sim.world.get(e, Regiment)!;
        if (r.leader === '' && r.status === 'advancing') advanced = true;
        shots += r.shots;
      }
    }
    expect(advanced).toBe(true);
    expect(shots).toBeGreaterThan(0);
  }, 60_000);

  it('refuses a block set on a building', () => {
    const sim = headlessGame('waterloo');
    sim.tick(1);
    // Hougoumont's house.
    expect(deployProblem(sim.world, 1, 'cannon', -91, -40)).toBe('refused-blocked');
    expect(deployProblem(sim.world, 1, 'cannon', -86, -42)).toBe('');
  });
});

describe('captains', () => {
  /** The regiments of a side that are not the leader's retinue. */
  function regimentsOf(sim: Sim, team: number): number[] {
    return [...sim.world.query(Regiment)].filter((e) => {
      const r = sim.world.get(e, Regiment)!;
      return r.team === team && r.leader === '';
    });
  }
  const at = (sim: Sim, e: number): { x: number; z: number } => {
    const r = sim.world.get(e, Regiment)!;
    return { x: r.cx, z: r.cz };
  };

  it('gives every regiment a hardier captain under a pennon, and the leader\'s retinue none', () => {
    const sim = headlessGame();
    muster(sim, LINE, [['tanks', 0, 30]]);
    sim.send(Begin, {});
    sim.tick(1);
    const rules = rulesOf(sim.world);
    for (const e of sim.world.query(Regiment)) {
      const r = sim.world.get(e, Regiment)!;
      if (r.leader !== '') { expect(r.captain).toBe(0); continue; }
      const c = sim.world.get(r.captain, Soldier)!;
      expect(c.regiment).toBe(e);
      expect(c.hp).toBeCloseTo(unitOf(sim.world, r.type).hp * rules.captainHp);
      expect(sim.world.get(r.pennon, Parent)!.entity).toBe(r.captain);
    }
  });

  it('takes goals at the muster, and refuses one for the leader or off the field', () => {
    const sim = headlessGame();
    const refused: string[] = [];
    sim.on(Refused, (r) => refused.push(r.reason));
    sim.send(ChooseLeader, { team: 0, leader: 'strategos', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'hoplites', x: -14, z: 22, goal: 'hold', gx: 10, gz: 0 });
    sim.send(Deploy, { team: 0, type: 'archers', x: 14, z: 26, goal: 'strike', gx: 0, gz: -400 });
    sim.tick(1);
    const [a, b] = regimentsOf(sim, 0).map((e) => sim.world.get(e, Regiment)!).sort((p, q) => p.deployX - q.deployX);
    expect([a!.goal, a!.goalX, a!.goalZ]).toEqual(['hold', 10, 0]);
    // Off the field: the block stands, without the goal.
    expect(b!.goal).toBe('');
    const leader = [...sim.world.query(Regiment)].find((e) => sim.world.get(e, Regiment)!.leader !== '')!;
    sim.send(SetGoal, { regiment: leader, goal: 'hold', x: 0, z: 0 });
    sim.send(SetGoal, { regiment: regimentsOf(sim, 0)[0]!, goal: 'flank', x: 30, z: 5 });
    sim.tick(1);
    expect(refused).toEqual(['refused-goal', 'refused-goal']);
    expect(sim.world.get(leader, Regiment)!.goal).toBe('');
  });

  it('holds the ground it is sent to, and stays there while no enemy comes near it', () => {
    const sim = headlessGame();
    // Red's archers hold their own ground far off; blue's hoplites go to hold a point out on their right.
    sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 0, z: 0 });
    sim.send(ChooseLeader, { team: 1, leader: 'warlord', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'hoplites', x: -20, z: 30, goal: 'hold', gx: 30, gz: 20 });
    sim.send(Deploy, { team: 1, type: 'archers', x: -30, z: -40, goal: 'hold', gx: -30, gz: -40 });
    sim.tick(1);
    const reached: string[] = [];
    sim.on(GoalReached, (g) => reached.push(`${g.team} ${g.goal}`));
    sim.send(Begin, {});
    sim.tick(30 * 45);
    const [blue] = regimentsOf(sim, 0), [red] = regimentsOf(sim, 1);
    expect(Math.hypot(at(sim, blue!).x - 30, at(sim, blue!).z - 20)).toBeLessThan(5);
    expect(Math.hypot(at(sim, red!).x + 30, at(sim, red!).z + 40)).toBeLessThan(5);
    expect(sim.world.get(blue!, Regiment)!.status).toBe('holding');
    expect(reached).toContain('0 hold');
    expect(sim.world.query(Fallen).size).toBe(0);
  }, 60_000);

  it('steps out to find a view when shooters hold by the plan and see nobody, not when the player chose the ground', () => {
    const play = (goal: string): { strayed: number; damage: number } => {
      const sim = headlessGame();
      sim.send(ChooseLeader, { team: 0, leader: 'wellington', x: 0, z: 44 });
      sim.send(ChooseLeader, { team: 1, leader: 'warlord', x: 0, z: -44 });
      // From where the tanks muster, the ground hides the riflemen across the field.
      sim.send(Deploy, { team: 0, type: 'tanks', x: -34, z: 26, goal, gx: -34, gz: 26 });
      for (const x of [-20, 0, 20]) sim.send(Deploy, { team: 1, type: 'riflemen', x, z: -20, goal: 'hold', gx: x, gz: -20 });
      sim.tick(1);
      sim.send(Begin, {});
      const e = regimentsOf(sim, 0)[0]!;
      let strayed = 0;
      for (let i = 0; i < 25; i++) {
        sim.tick(30);
        strayed = Math.max(strayed, Math.hypot(at(sim, e).x + 34, at(sim, e).z - 26));
      }
      return { strayed, damage: sim.world.get(e, Regiment)!.damage };
    };
    const plan = play(''), player = play('hold');
    expect(plan.damage).toBeGreaterThan(0);
    expect(plan.strayed).toBeGreaterThan(6);
    expect(plan.strayed).toBeLessThan(26);
    expect(player.strayed).toBeLessThan(6);
    expect(player.damage).toBe(0);
  }, 60_000);

  it('meets a charge at its post, and loses fewer men there than a regiment with no orders', () => {
    const play = (goal: string): { losses: number; strayed: number } => {
      const sim = headlessGame();
      sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 40, z: 44 });
      sim.send(ChooseLeader, { team: 1, leader: 'warlord', x: 40, z: -44 });
      sim.send(Deploy, { team: 0, type: 'huscarls', x: 0, z: 20, goal, gx: 0, gz: 20 });
      sim.send(Deploy, { team: 1, type: 'hoplites', x: 0, z: -20, goal: 'strike', gx: 0, gz: 20 });
      sim.tick(1);
      sim.send(Begin, {});
      const e = regimentsOf(sim, 0)[0]!;
      let strayed = 0;
      for (let i = 0; i < 30 * 60 && sim.world.resource(Battle).phase !== 'over'; i++) {
        sim.tick(1);
        const r = sim.world.get(e, Regiment);
        if (r === undefined || r.lost || r.status === 'routing' || r.status === 'destroyed') break;
        strayed = Math.max(strayed, Math.hypot(r.cx, r.cz - 20));
      }
      return { losses: sim.world.get(e, Regiment)?.losses ?? 99, strayed };
    };
    const held = play('hold'), free = play('');
    expect(held.strayed).toBeLessThan(10);
    expect(free.strayed).toBeGreaterThan(10);
    expect(held.losses).toBeLessThan(free.losses);
  }, 60_000);

  it('goes to help a neighbour under attack while it holds', () => {
    const sim = headlessGame();
    sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 40, z: 44 });
    sim.send(ChooseLeader, { team: 1, leader: 'warlord', x: 40, z: -44 });
    sim.send(Deploy, { team: 0, type: 'huscarls', x: -10, z: 20, goal: 'hold', gx: -10, gz: 20 });
    // Out of the enemy's way by more than the 18 m a hold keeps, but near enough to help.
    sim.send(Deploy, { team: 0, type: 'legionaries', x: 14, z: 20, goal: 'hold', gx: 14, gz: 20 });
    sim.send(Deploy, { team: 1, type: 'men-at-arms', x: -10, z: -20, goal: 'strike', gx: -10, gz: 20 });
    sim.tick(1);
    sim.send(Begin, {});
    const helper = regimentsOf(sim, 0).find((e) => sim.world.get(e, Regiment)!.type === 'legionaries')!;
    let kills = 0;
    for (let i = 0; i < 30 * 60 && sim.world.resource(Battle).phase !== 'over'; i++) { sim.tick(1); kills = sim.world.get(helper, Regiment)?.kills ?? kills; }
    expect(kills).toBeGreaterThan(0);
  }, 60_000);

  it('aims the guns of a regiment that holds at an enemy anywhere in range', () => {
    const sim = headlessGame();
    sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 0, z: 0 });
    sim.send(ChooseLeader, { team: 1, leader: 'warlord', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'cannon', x: 0, z: 30, goal: 'hold', gx: 0, gz: 30 });
    sim.send(Deploy, { team: 1, type: 'pikemen', x: 0, z: -30, goal: 'hold', gx: 0, gz: -30 });
    sim.tick(1);
    sim.send(Begin, {});
    sim.tick(30 * 15);
    expect(sim.world.get(regimentsOf(sim, 0)[0]!, Regiment)!.shots).toBeGreaterThan(0);
  }, 60_000);

  it('strikes at the regiment nearest its point, not the nearest to itself', () => {
    const sim = headlessGame();
    sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 0, z: 0 });
    sim.send(ChooseLeader, { team: 1, leader: 'strategos', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'knights', x: -30, z: 30, goal: 'strike', gx: 35, gz: -30 });
    // Archers close by, which knights would go for by choice; legionaries far off by the point.
    sim.send(Deploy, { team: 1, type: 'archers', x: -30, z: -25 });
    sim.send(Deploy, { team: 1, type: 'legionaries', x: 35, z: -30 });
    sim.tick(1);
    sim.send(Begin, {});
    sim.tick(30 * 2);
    const knights = regimentsOf(sim, 0)[0]!;
    const target = sim.world.get(sim.world.get(knights, Regiment)!.target, Regiment)!;
    expect(target.type).toBe('legionaries');
  }, 60_000);

  it('goes round by its point before it turns on the enemy', () => {
    const sim = headlessGame();
    sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 0, z: 0 });
    sim.send(ChooseLeader, { team: 1, leader: 'strategos', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'hussars', x: 0, z: 30, goal: 'flank', gx: 42, gz: -10 });
    sim.send(Deploy, { team: 1, type: 'pikemen', x: 0, z: -30 });
    sim.tick(1);
    const reached: number[] = [];
    sim.on(GoalReached, () => reached.push(sim.world.resource(Battle).time));
    sim.send(Begin, {});
    const hussars = regimentsOf(sim, 0)[0]!;
    let mostX = 0, foughtBefore = false, foughtAfter = false;
    for (let i = 0; i < 30 * 60; i++) {
      sim.tick(1);
      const r = sim.world.get(hussars, Regiment)!;
      mostX = Math.max(mostX, r.cx);
      if (!r.reached && r.losses + r.kills > 0) foughtBefore = true;
      if (r.reached && r.status === 'engaged') foughtAfter = true;
    }
    expect(mostX).toBeGreaterThan(30);
    expect(reached.length).toBe(1);
    expect(foughtBefore).toBe(false);
    expect(foughtAfter).toBe(true);
  }, 60_000);

  it('loses its goal with its captain, and stands without purpose away from its leader', () => {
    const play = (killCaptain: boolean): { x: number; z: number; lost: boolean; fell: string[]; morale: number } => {
      const sim = headlessGame();
      sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 40, z: 44 });
      sim.send(ChooseLeader, { team: 1, leader: 'strategos', x: 0, z: 0 });
      sim.send(Deploy, { team: 0, type: 'hoplites', x: -30, z: 30, goal: 'hold', gx: -30, gz: -5 });
      sim.send(Deploy, { team: 0, type: 'hoplites', x: 30, z: 20 });
      sim.send(Deploy, { team: 1, type: 'archers', x: 35, z: -40, goal: 'hold', gx: 35, gz: -40 });
      sim.tick(1);
      const fell: string[] = [];
      sim.on(CaptainFell, (c) => fell.push(c.goal));
      sim.send(Begin, {});
      sim.tick(30 * 3);
      const blue = regimentsOf(sim, 0).find((e) => sim.world.get(e, Regiment)!.goal === 'hold')!;
      const r = sim.world.get(blue, Regiment)!;
      const morale = r.morale;
      // The captain is carried off the field.
      if (killCaptain) sim.world.despawn(r.captain);
      sim.tick(1);
      const shaken = morale - sim.world.get(blue, Regiment)!.morale;
      sim.tick(30 * 30);
      return { ...at(sim, blue), lost: sim.world.get(blue, Regiment)!.lost, fell, morale: shaken };
    };
    const kept = play(false), lost = play(true);
    // With its captain it reaches the point it was sent to hold.
    expect(kept.lost).toBe(false);
    expect(Math.hypot(kept.x + 30, kept.z + 5)).toBeLessThan(5);
    // Without him it stops where he fell, well short of the point, and is shaken.
    expect(lost.lost).toBe(true);
    expect(lost.fell).toEqual(['hold']);
    expect(lost.z).toBeGreaterThan(15);
    expect(lost.morale).toBeGreaterThan(5);
  }, 60_000);

  it('follows its leader\'s doctrine once the captain is gone, inside the leader\'s aura', () => {
    const sim = headlessGame();
    // A lone regiment: the warlord keeps close behind it, so it stays in the aura.
    sim.send(ChooseLeader, { team: 0, leader: 'warlord', x: 0, z: 40 });
    sim.send(ChooseLeader, { team: 1, leader: 'strategos', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'legionaries', x: 0, z: 28 });
    sim.send(Deploy, { team: 1, type: 'hoplites', x: 0, z: -30 });
    sim.tick(1);
    sim.send(Begin, {});
    sim.tick(1);
    const blue = regimentsOf(sim, 0)[0]!;
    sim.world.despawn(sim.world.get(blue, Regiment)!.captain);
    sim.tick(30 * 6);
    const r = sim.world.get(blue, Regiment)!;
    expect(r.lost).toBe(true);
    expect(r.inspired).toBe(true);
    // The warlord is aggressive: it goes for the enemy.
    expect(r.cz).toBeLessThan(20);
  }, 60_000);

  it('repeats exactly with goals given and captains lost', () => {
    const play = (): string => {
      const sim = headlessGame();
      sim.send(ChooseLeader, { team: 0, leader: 'khan', x: 0, z: 0 });
      sim.send(ChooseLeader, { team: 1, leader: 'iron', x: 0, z: 0 });
      sim.send(Deploy, { team: 0, type: 'knights', x: -28, z: 26, goal: 'flank', gx: -40, gz: -10 });
      sim.send(Deploy, { team: 0, type: 'archers', x: 14, z: 26, goal: 'hold', gx: 14, gz: 10 });
      sim.send(Deploy, { team: 0, type: 'legionaries', x: 0, z: 22, goal: 'strike', gx: 20, gz: -25 });
      sim.send(Deploy, { team: 1, type: 'hoplites', x: 0, z: -22, goal: 'hold', gx: 0, gz: -15 });
      sim.send(Deploy, { team: 1, type: 'musketeers', x: 20, z: -25 });
      sim.tick(1);
      fight(sim, 90);
      return sim.hash();
    };
    expect(play()).toBe(play());
  }, 60_000);
});

describe('commanders', () => {
  /** A mixed line: foot, shooters and guns in the middle, horse on both wings, tanks behind. */
  const MIXED: Army = [
    ['legionaries', -14, 22], ['hoplites', 14, 22], ['musketeers', 0, 30], ['cannon', -18, 40],
    ['knights', -36, 28], ['hussars', 36, 28], ['tanks', 22, 40],
  ];
  it('leave archers free to come into range: they are not guns, though their shots fly high too', () => {
    const sim = headlessGame();
    muster(sim, [['archers', 0, 30], ['cannon', 14, 40], ['legionaries', -14, 22]], [['pikemen', -20, 22]], ['napoleon', 'strategos']);
    sim.send(Begin, {});
    sim.tick(1);
    const goals = regiments(sim, 0).map((r) => `${r.type} ${r.goal}`);
    expect(goals).toContain('archers ');
    expect(goals).toContain('cannon hold');
  }, 60_000);

  /** The orders each of blue's regiments takes from its commander when the battle begins: type → goal. */
  function orders(leader: string): Record<string, string> {
    const sim = headlessGame();
    muster(sim, MIXED, [['pikemen', -20, 22], ['legionaries', 20, 22], ['archers', 0, 30]], [leader, 'strategos']);
    sim.send(Begin, {});
    sim.tick(1);
    const out: Record<string, string> = {};
    for (const e of sim.world.query(Regiment)) {
      const r = sim.world.get(e, Regiment)!;
      if (r.team === 0 && r.leader === '') out[r.type] = r.goal === '' ? '-' : `${r.goal}${r.planned ? '' : '!'}`;
    }
    return out;
  }

  it('give their captains orders from their plan, so different commanders fight different battles', () => {
    // Patton: the foot strike straight across, the tanks drive for the rear; shooters and horse choose for themselves.
    expect(orders('patton')).toEqual({
      legionaries: 'strike', hoplites: 'strike', musketeers: '-', cannon: '-', knights: '-', hussars: '-', tanks: 'strike',
    });
    // Hannibal: the foot step up and hold, the horse ride round both flanks.
    expect(orders('hannibal')).toMatchObject({ legionaries: 'hold', hoplites: 'hold', knights: 'flank', hussars: 'flank' });
    // Napoleon: the near wing at the enemy's weak wing, the far wing and the guns hold, shooters and horse support.
    expect(orders('napoleon')).toMatchObject({ legionaries: 'strike', hoplites: 'hold', musketeers: '-', cannon: 'hold', knights: '-', hussars: '-' });
    // Grant: the foot straight across, the horse in reserve, the shooters at their own range.
    expect(orders('grant')).toMatchObject({ legionaries: 'strike', musketeers: '-', cannon: '-', knights: 'hold', hussars: 'hold' });
    // Frederick: one wing strikes, the other holds back, and the shooters keep their own range.
    const frederick = orders('frederick');
    expect(frederick).toMatchObject({ musketeers: '-', cannon: 'hold' });
    expect(Object.values(frederick)).toEqual(expect.arrayContaining(['strike', 'flank', 'hold']));
    // A commander with only a style leaves the captains to their own judgment.
    expect(Object.values(orders('warlord')).every((g) => g === '-')).toBe(true);
  }, 60_000);

  it('aim their plan: Patton\'s armour for the rear, Napoleon\'s blow at the weak wing, Hannibal\'s horse round both ends', () => {
    const points = (leader: string): Record<string, [number, number]> => {
      const sim = headlessGame();
      muster(sim, MIXED, [['pikemen', -20, 22], ['legionaries', 20, 22], ['archers', 0, 34]], [leader, 'strategos']);
      sim.send(Begin, {});
      sim.tick(1);
      const out: Record<string, [number, number]> = {};
      for (const e of sim.world.query(Regiment)) {
        const r = sim.world.get(e, Regiment)!;
        if (r.team === 0 && r.goal !== '') out[r.type] = [r.goalX, r.goalZ];
      }
      return out;
    };
    const patton = points('patton');
    // Red's rear is its archers, 34 m back; its front is 22 m.
    expect(patton.tanks![1]).toBe(-34);
    expect(patton.legionaries![1]).toBeGreaterThan(-35);
    const napoleon = points('napoleon');
    // The enemy's weaker wing is its pikemen, on the left; the hoplites, on the right, keep their own ground.
    expect(napoleon.legionaries).toEqual([-20, -22]);
    expect(napoleon.hoplites).toEqual([14, 22]);
    const hannibal = points('hannibal');
    expect(Math.sign(hannibal.knights![0])).toBe(-1);
    expect(Math.sign(hannibal.hussars![0])).toBe(1);
    expect(Math.abs(hannibal.knights![0])).toBeGreaterThan(30);
  });

  it('keep a goal the player gave, and lift their own holds in a general advance', () => {
    const sim = headlessGame();
    sim.send(ChooseLeader, { team: 0, leader: 'wellington', x: 0, z: 0 });
    sim.send(ChooseLeader, { team: 1, leader: 'warlord', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'legionaries', x: -20, z: 22 });
    sim.send(Deploy, { team: 0, type: 'legionaries', x: 0, z: 22 });
    sim.send(Deploy, { team: 0, type: 'hoplites', x: 20, z: 22, goal: 'strike', gx: 0, gz: -30 });
    sim.send(Deploy, { team: 1, type: 'slingers', x: 20, z: -30 });
    sim.tick(1);
    const advanced: number[] = [], ordered: number[] = [];
    sim.on(GeneralAdvance, (a) => advanced.push(a.team));
    sim.on(OrdersGiven, (o) => ordered.push(o.count));
    sim.send(Begin, {});
    sim.tick(30);
    // Wellington holds: the two legions without orders are told to hold; the phalanx keeps the player's strike.
    expect(ordered).toEqual([2]);
    // Two legions and a phalanx against a band of slingers: the enemy is beaten down from the start, so the holds
    // lapse at once, and the player's order stands.
    expect(advanced).toEqual([0]);
    expect(regiments(sim, 0).map((r) => `${r.goal}${r.planned ? '' : '!'}`).sort()).toEqual(['!', '!', 'strike!']);
  });

  it('change the army\'s numbers: Grant has more points, Patton pursues, Hannibal\'s officers step up', () => {
    const sim = headlessGame();
    muster(sim, [], [], ['grant', 'patton']);
    const rules = rulesOf(sim.world);
    expect(budgetOf(sim.world, 0)).toBeGreaterThan(rules.budget);
    expect(budgetOf(sim.world, 1)).toBe(rules.budget);
    expect(commandOf(sim.world, 1).pursuit).toBe(true);
    expect(commandOf(sim.world, 0).shock).toBeLessThan(1);
    // Patton's tanks go faster than Grant's anywhere on the field.
    expect(commandOf(sim.world, 1).mods('tanks', false).speed).toBeGreaterThan(commandOf(sim.world, 0).mods('tanks', false).speed);
    // A Grant army can buy more than the rules' budget: three tanks and a regiment of knights.
    for (let i = 0; i < 3; i++) sim.send(Deploy, { team: 0, type: 'tanks', x: -36 + i * 24, z: 30 });
    sim.send(Deploy, { team: 0, type: 'knights', x: 36, z: 22 });
    sim.tick(1);
    expect(armyCost(sim.world, 0)).toBeGreaterThan(rules.budget);
  });

  it('send a lieutenant to take up a fallen captain\'s pennon, and the goal with it', () => {
    const sim = headlessGame();
    sim.send(ChooseLeader, { team: 0, leader: 'hannibal', x: 0, z: 0 });
    sim.send(ChooseLeader, { team: 1, leader: 'strategos', x: 0, z: 0 });
    sim.send(Deploy, { team: 0, type: 'hoplites', x: -30, z: 30, goal: 'hold', gx: -30, gz: -5 });
    sim.send(Deploy, { team: 1, type: 'archers', x: 35, z: -40 });
    sim.tick(1);
    const promoted: number[] = [], fell: string[] = [];
    sim.on(CaptainPromoted, (c) => promoted.push(c.team));
    sim.on(CaptainFell, (c) => fell.push(c.goal));
    sim.send(Begin, {});
    sim.tick(30 * 3);
    const blue = regimentsOf0(sim)[0]!;
    const first = sim.world.get(blue, Regiment)!.captain;
    sim.world.despawn(first);
    sim.tick(1);
    const r = sim.world.get(blue, Regiment)!;
    expect(promoted).toEqual([0]);
    expect(r.lost).toBe(false);
    expect(r.goal).toBe('hold');
    expect(r.captain).not.toBe(first);
    expect(sim.world.get(r.pennon, Parent)!.entity).toBe(r.captain);
    // Hannibal's trusted officers step up once; the next captain's fall loses the goal.
    sim.world.despawn(r.captain);
    sim.tick(1);
    expect(fell).toEqual(['hold']);
    expect(sim.world.get(blue, Regiment)!.lost).toBe(true);
  }, 60_000);

  it('can be rolled from the pool of traits, within the rules for a roll', () => {
    const sim = headlessGame();
    const refused: string[] = [];
    sim.on(Refused, (r) => refused.push(r.reason));
    sim.send(ChooseLeader, { team: 0, leader: 'imagined', x: 0, z: 0, traits: 'plan-envelop dread staff', name: 'Kestrel Thorne', title: 'epithet-fox' });
    sim.tick(1);
    const b = sim.world.resource(Battle);
    expect([b.blueLeader, b.blueTraits, b.blueName, b.blueTitle]).toEqual(['imagined', 'plan-envelop dread staff', 'Kestrel Thorne', 'epithet-fox']);
    expect(commandOf(sim.world, 0).plan).toBe('envelop');
    expect(commandOf(sim.world, 0).lieutenants).toBe(2);
    // Two plans, one trait, an unknown trait, no name: all refused, and the commander stays as rolled.
    for (const [traits, name] of [['plan-envelop plan-assault', 'A B'], ['staff', 'A B'], ['staff nonsense', 'A B'], ['staff dread', '']]) {
      sim.send(ChooseLeader, { team: 0, leader: 'imagined', x: 0, z: 0, traits: traits!, name: name!, title: '' });
    }
    sim.tick(1);
    expect(refused).toEqual(['refused-commander', 'refused-commander', 'refused-commander', 'refused-commander']);
    expect(sim.world.resource(Battle).blueTraits).toBe('plan-envelop dread staff');
    // A listed commander brings their own traits, whatever the command says.
    sim.send(ChooseLeader, { team: 0, leader: 'patton', x: 0, z: 0, traits: 'staff', name: 'X', title: '' });
    sim.tick(1);
    expect(sim.world.resource(Battle).blueTraits).toBe('plan-assault tanker swift pursuit');
    expect(sim.world.resource(Battle).blueName).toBe('');
  });

  it('every commander\'s traits hold together: known, no two alike, at most one plan or style', () => {
    const sim = headlessGame();
    sim.tick(1);
    const { content } = contentOf(sim.world);
    for (const id of content.ids(Leader)) {
      const l = content.get(Leader, id);
      if (l.rolled) continue;
      expect({ id, problem: rollProblem(sim.world, l.traits, 'name') }).toEqual({ id, problem: '' });
    }
  });

  it('repeats exactly with plans, pursuit and lieutenants', () => {
    const play = (): string => {
      const sim = headlessGame();
      muster(sim, MIXED, [['pikemen', -20, 22], ['legionaries', 20, 22], ['archers', 0, 30], ['hussars', 36, 26]], ['patton', 'hannibal']);
      fight(sim, 90);
      return sim.hash();
    };
    expect(play()).toBe(play());
  }, 60_000);
});

function regiments(sim: Sim, team: number) {
  return [...sim.world.query(Regiment)].map((e) => sim.world.get(e, Regiment)!).filter((r) => r.team === team && r.leader === '');
}

function regimentsOf0(sim: Sim): number[] {
  return [...sim.world.query(Regiment)].filter((e) => { const r = sim.world.get(e, Regiment)!; return r.team === 0 && r.leader === ''; });
}
