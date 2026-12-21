// The battle's HUD: each side's strength, the clock, the speed, a log of what happens, and the results at the end.
// It only reads the world and the sim's events, and sends `set-speed`.

import { type Entity } from 'display-engine/core';
import { type ClientPlugin, type Engine } from 'display-engine/render';
import { type UiPlugin } from 'display-engine/ui';
import {
  Battle, BattleBegun, BattleOver, CaptainFell, CaptainPromoted, Destroyed, GeneralAdvance, GoalReached, LeaderFell, OrdersGiven, Rallied,
  Regiment, Routed, SetSpeed,
  TEAMS,
} from '../sim/components.ts';
import { strengthOf } from '../sim/battle.ts';
import { goalOf, rulesOf, unitOf } from '../sim/muster.ts';
import { commanderOf } from './commanders.ts';
import { traitOf } from '../sim/command.ts';
import { clock, el, hexColor } from './dom.ts';

export interface HudOptions {
  ui: UiPlugin;
  rematch(): void;
  newBattle(): void;
}

export interface Hud extends ClientPlugin {
  /** For checks: the log lines shown, and whether the results are open. */
  readonly log: readonly string[];
  readonly resultsOpen: boolean;
}

export function battleHud(options: HudOptions): Hud {
  const { ui } = options;
  const text = (id: string, extra?: Record<string, string | number>): string => ui.text(id, extra);
  let engine: Engine | undefined;
  const lines: string[] = [];
  let resultsOpen = false;

  const bar = el('div', 'wg-battlebar');
  const sides = TEAMS.map((_, t) => {
    const box = el('div', `wg-strength wg-strength-${t}`);
    const name = el('div', 'wg-strength-name');
    const track = el('div', 'wg-strength-track');
    const fill = el('div', 'wg-strength-fill');
    track.append(fill);
    box.append(name, track);
    return { box, name, fill };
  });
  const middle = el('div', 'wg-clock');
  const time = el('div', 'wg-time');
  const speeds = el('div', 'wg-speeds');
  const speedButtons = [1, 2, 4].map((n) => {
    const b = el('button', 'wg-speed', `${n}x`);
    b.addEventListener('click', () => engine?.sim.send(SetSpeed, { speed: n }));
    speeds.append(b);
    return b;
  });
  middle.append(time, speeds);
  bar.append(sides[0]!.box, middle, sides[1]!.box);
  const log = el('div', 'wg-log');
  const results = el('div', 'wg-results');
  const reopen = el('button', 'wg-button wg-reopen', '');
  reopen.addEventListener('click', () => { results.classList.add('wg-show'); reopen.classList.remove('wg-show'); resultsOpen = true; });

  const sideName = (t: number): string => text(`side-${t}`);
  const regimentName = (world: Engine['world'], r: { type: string; leader: string; team: number }): string =>
    r.leader !== '' ? commanderOf(world, r.team, text).name : text(unitOf(world, r.type).name);

  function say(line: string, team = -1): void {
    lines.push(line);
    while (lines.length > 6) lines.shift();
    const row = el('div', `wg-log-line${team >= 0 ? ` wg-log-${team}` : ''}`, line);
    log.append(row);
    while (log.childElementCount > 6) log.firstElementChild!.remove();
    window.setTimeout(() => row.classList.add('wg-fade'), 6000);
  }

  function regimentEvent(id: string, ev: { regiment: Entity; team: number; type: string }): void {
    if (engine === undefined) return;
    const r = engine.world.get(ev.regiment, Regiment);
    const unit = r !== undefined ? regimentName(engine.world, r) : text(unitOf(engine.world, ev.type).name);
    say(text(id, { side: sideName(ev.team), unit }), ev.team);
  }

  /** Past this many regiments a side, the results show one row for each kind of regiment. */
  const GROUP_OVER = 12;

  function showResults(): void {
    if (engine === undefined) return;
    const world = engine.world;
    const battle = world.resource(Battle);
    const rules = rulesOf(world);
    results.replaceChildren();
    const panel = el('div', 'wg-results-panel');
    const winColor = battle.winner === 0 ? rules.blue : battle.winner === 1 ? rules.red : 0xb0a890;
    panel.style.setProperty('--win', hexColor(winColor));
    panel.append(el('h1', 'wg-results-title', text(`result-title-${battle.winner}`)),
      el('p', 'wg-results-reason', text(`result-${battle.reason}`, { time: clock(battle.time) })));
    let best: { team: number; name: string; kills: number } | undefined;
    const tables = el('div', 'wg-results-tables');
    for (let t = 0; t < 2; t++) {
      const table = el('table', `wg-table wg-table-${t}`);
      const head = el('tr');
      for (const h of ['result-regiment', 'result-men', 'result-left', 'result-kills', 'result-lost', 'result-fled', 'result-shots', 'result-hits', 'result-fate']) {
        head.append(el('th', '', text(h)));
      }
      const caption = el('caption', '', sideName(t));
      caption.style.color = hexColor(t === 0 ? rules.blue : rules.red);
      table.append(caption, head);
      const sum = { men: 0, left: 0, kills: 0, lost: 0, fled: 0, shots: 0, hits: 0 };
      // One row a regiment; on a grand field, where a side has many, one row for each kind, with how many held.
      const rows: { name: string; count: number; held: number; men: number; left: number; kills: number; lost: number; fled: number; shots: number; hits: number; fate: string }[] = [];
      for (const e of world.query(Regiment)) {
        const r = world.get(e, Regiment)!;
        if (r.team !== t) continue;
        const name = regimentName(world, r);
        const left = r.status === 'destroyed' ? 0 : r.alive;
        const broken = r.status === 'routing' || r.status === 'destroyed';
        const fate = text(`fate-${r.status}`);
        rows.push({
          name, count: 1, held: broken ? 0 : 1, men: r.men, left, kills: r.kills, lost: r.losses, fled: r.fled, shots: r.shots,
          hits: r.hits, fate: r.lost && !broken ? text('fate-aimless', { fate }) : fate,
        });
        sum.men += r.men; sum.left += left; sum.kills += r.kills; sum.lost += r.losses; sum.fled += r.fled;
        sum.shots += r.shots; sum.hits += r.hits;
        if (best === undefined || r.kills > best.kills) best = { team: t, name, kills: r.kills };
      }
      let shown = rows;
      if (rows.length > GROUP_OVER) {
        const kinds = new Map<string, (typeof rows)[number]>();
        for (const row of rows) {
          const k = kinds.get(row.name);
          if (k === undefined) { kinds.set(row.name, { ...row }); continue; }
          k.count++; k.held += row.held; k.men += row.men; k.left += row.left; k.kills += row.kills; k.lost += row.lost;
          k.fled += row.fled; k.shots += row.shots; k.hits += row.hits;
        }
        shown = [...kinds.values()];
        for (const k of shown) if (k.count > 1) k.fate = text('fate-held-of', { held: k.held, count: k.count });
      }
      for (const v of shown) {
        const row = el('tr');
        const pct = v.shots > 0 ? `${Math.round((v.hits / v.shots) * 100)}%` : '-';
        const name = v.count > 1 ? `${v.name} ×${v.count}` : v.name;
        for (const cell of [name, v.men, v.left, v.kills, v.lost, v.fled, v.shots || '-', pct, v.fate]) row.append(el('td', '', String(cell)));
        if (v.held === 0) row.classList.add('wg-broken');
        table.append(row);
      }
      const total = el('tr', 'wg-total');
      for (const v of [text('result-total'), sum.men, sum.left, sum.kills, sum.lost, sum.fled, sum.shots || '-',
        sum.shots > 0 ? `${Math.round((sum.hits / sum.shots) * 100)}%` : '-', '']) total.append(el('td', '', String(v)));
      table.append(total);
      tables.append(table);
    }
    panel.append(tables);
    if (best !== undefined && best.kills > 0) {
      panel.append(el('p', 'wg-best', text('result-best', { side: sideName(best.team), unit: best.name, kills: best.kills })));
    }
    const buttons = el('div', 'wg-actions');
    const again = el('button', 'wg-start', text('result-rematch'));
    again.addEventListener('click', () => { close(); options.rematch(); });
    const fresh = el('button', 'wg-button', text('result-new'));
    fresh.addEventListener('click', () => { close(); options.newBattle(); });
    const view = el('button', 'wg-button', text('result-view'));
    view.addEventListener('click', () => { results.classList.remove('wg-show'); reopen.classList.add('wg-show'); resultsOpen = false; });
    buttons.append(again, fresh, view);
    panel.append(buttons);
    results.append(panel);
    reopen.textContent = text(`result-title-${battle.winner}`);
    results.classList.add('wg-show');
    resultsOpen = true;
  }

  function close(): void {
    results.classList.remove('wg-show');
    reopen.classList.remove('wg-show');
    resultsOpen = false;
  }

  return {
    name: 'battle-hud',
    requires: ['ui'],
    get log() { return lines; },
    get resultsOpen() { return resultsOpen; },
    client(e) {
      engine = e;
      document.body.append(bar, log, results, reopen);
      let overAt = -1;
      const stops = [
        e.sim.on(BattleBegun, () => {
          lines.length = 0;
          log.replaceChildren();
          say(text('log-begun'));
        }),
        e.sim.on(Routed, (ev) => regimentEvent('log-routed', ev)),
        e.sim.on(Rallied, (ev) => regimentEvent('log-rallied', ev)),
        e.sim.on(Destroyed, (ev) => {
          const r = e.world.get(ev.regiment, Regiment);
          if (r !== undefined && r.brokeAt >= 0 && r.brokeAt < e.world.resource(Battle).time - 0.1) return;
          // A leader's retinue has its own line from LeaderFell.
          if (r !== undefined && r.leader !== '') return;
          regimentEvent('log-destroyed', ev);
        }),
        // A captain lost in a rout, as his men run, is no news.
        e.sim.on(CaptainFell, (ev) => {
          const r = e.world.get(ev.regiment, Regiment);
          if (r === undefined || r.status === 'routing') return;
          regimentEvent('log-captain', ev);
        }),
        e.sim.on(GoalReached, (ev) => {
          if (ev.goal !== '') regimentEvent(`log-reached-${goalOf(e.world, ev.goal).does}`, ev);
        }),
        e.sim.on(CaptainPromoted, (ev) => regimentEvent('log-promoted', ev)),
        e.sim.on(GeneralAdvance, (ev) => say(text('log-advance', { name: commanderOf(e.world, ev.team, text).name }), ev.team)),
        e.sim.on(OrdersGiven, (ev) => {
          const plan = commanderOf(e.world, ev.team, text).traits.find((id) => traitOf(e.world, id).plan === ev.plan);
          say(text('log-orders', { name: commanderOf(e.world, ev.team, text).name, count: ev.count, plan: plan === undefined ? ev.plan : text(traitOf(e.world, plan).name) }), ev.team);
        }),
        e.sim.on(LeaderFell, (ev) => say(text('log-leader', { side: sideName(ev.team), name: commanderOf(e.world, ev.team, text).name }), ev.team)),
        e.sim.on(BattleOver, (ev) => {
          say(ev.winner === 2 ? text('log-draw') : text('log-over', { side: sideName(ev.winner) }), ev.winner);
          overAt = performance.now();
        }),
      ];
      return {
        levelLoaded() { close(); overAt = -1; lines.length = 0; log.replaceChildren(); },
        restored() { close(); overAt = -1; },
        frameEnd() {
          const world = e.world;
          const battle = world.resource(Battle);
          const on = ui.state !== 'menu' && e.level !== '' && battle.phase !== 'muster';
          bar.classList.toggle('wg-show', on);
          log.classList.toggle('wg-show', on);
          if (!on) return;
          const rules = rulesOf(world);
          for (let t = 0; t < 2; t++) {
            const s = sides[t]!;
            const leader = t === 0 ? battle.blueLeader : battle.redLeader;
            const fell = t === 0 ? battle.blueLeaderFell : battle.redLeaderFell;
            s.name.textContent = `${sideName(t)}${leader !== '' ? ` · ${commanderOf(world, t, text).name}${fell ? ' †' : ''}` : ''}`;
            // Against the strength the side began with, as the sim keeps it: right after a save is loaded too.
            const start = Math.max(1, t === 0 ? battle.blueStart : battle.redStart);
            s.fill.style.width = `${Math.max(0, Math.min(100, (strengthOf(world, t) / start) * 100))}%`;
            s.fill.style.background = hexColor(t === 0 ? rules.blue : rules.red);
          }
          time.textContent = clock(battle.time);
          speedButtons.forEach((b, i) => b.classList.toggle('wg-on', [1, 2, 4][i] === battle.speed));
          // The results open two seconds after the end, so the last rout can be seen.
          if (overAt >= 0 && performance.now() - overAt > 2000 && ui.state === 'play') {
            overAt = -1;
            showResults();
          }
        },
        dispose() {
          for (const s of stops) s();
          bar.remove(); log.remove(); results.remove(); reopen.remove();
        },
      };
    },
  };
}
