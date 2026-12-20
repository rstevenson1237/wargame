// The muster panel: choose the map, each side's leader and regiments, and place blocks with the mouse. Clicking inside
// a side's zone places for that side. Every change goes to the sim as a command; the panel only reads the world.

import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, EdgesGeometry, Line, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, Vector3, type Object3D,
} from 'three';
import { Transform, type Entity } from 'display-engine/core';
import { type ClientPlugin, type Engine } from 'display-engine/render';
import { heightAt } from 'display-engine/procgen/gen';
import { type UiPlugin } from 'display-engine/ui';
import { Battle, Begin, MoveBlock, Refused, Regiment, RemoveBlock, SetGoal, TEAMS } from '../sim/components.ts';
import {
  armyCost, budgetOf, deployProblem, footprint, goalIds, goalOf, goalProblem, leaderIds, leaderOf, regimentCount, rulesIdOf,
  rulesOf, unitOf, unitTypes, zoneOf,
} from '../sim/muster.ts';
import { traitOf } from '../sim/command.ts';
import { commanderOf, rollCommander } from './commanders.ts';
import { Deploy } from '../sim/components.ts';
import { blockAt, groundPoint } from './picking.ts';
import {
  historicArmy, historicName, randomArmy, readArmy, readCommander, rescaleArmy, sendArmy, sendCommander, type Army,
} from './armies.ts';
import { el, hexColor } from './dom.ts';
import { groundReadout } from './ground-info.ts';

export interface MusterOptions {
  ui: UiPlugin;
  /** The maps the player may choose, as level ids, with the text id of each one's name. */
  maps: readonly { id: string; name: string; blurb: string }[];
  /** Loads a map and sets these armies on it (the page's job, between ticks). */
  loadMap(map: string, armies: [Army, Army]): void;
  /** Called with both armies as they stood, just before the battle begins. */
  begun(armies: [Army, Army]): void;
}

export interface Muster extends ClientPlugin {
  /** Fills both sides with random armies. */
  randomise(): void;
  /** Sets both sides' historic armies, if the map has them. Returns whether it did. */
  historic(): boolean;
  readonly root: HTMLElement;
  /** For checks: the side the panel shows, the unit picked, the block chosen for orders and the goal being aimed. */
  readonly side: number;
  readonly picked: string;
  readonly selected: Entity;
  readonly aiming: string;
}

export function musterPanel(options: MusterOptions): Muster {
  const { ui } = options;
  let engine: Engine | undefined;
  let side = 0;
  let picked = '';
  /** The era the unit list shows, and the one the commander list shows, or '' for every era. */
  let era = '';
  let commanderEra = '';
  let dragging: Entity = 0;
  let dragFrom = { x: 0, z: 0 };
  let dragMoved = false;
  /** The block whose captain's orders the panel shows, and the goal waiting for a click on the field for its point. */
  let selected: Entity = 0;
  let aiming = '';
  let shown = false;
  let refreshKey = '';
  const point = new Vector3();
  const text = (id: string, extra?: Record<string, string | number>): string => ui.text(id, extra);

  // The panel.
  const root = el('div', 'wg-muster');
  const head = el('div', 'wg-muster-head');
  const title = el('h1', 'wg-title');
  const mapSelect = el('select', 'wg-select') as HTMLSelectElement;
  head.append(title, mapSelect);
  const mapInfo = el('p', 'wg-map-info');
  const tabs = el('div', 'wg-tabs');
  const tabButtons = TEAMS.map((_, t) => {
    const b = el('button', `wg-tab wg-side-${t}`);
    b.addEventListener('click', () => { side = t; refresh(true); });
    tabs.append(b);
    return b;
  });
  const leaderHead = el('h2', 'wg-h2');
  const leaderEras = el('div', 'wg-eras');
  const leaders = el('div', 'wg-leaders');
  const rollButton = el('button', 'wg-button wg-roll');
  const leaderInfo = el('div', 'wg-commander');
  const budget = el('div', 'wg-budget');
  const budgetBar = el('div', 'wg-bar');
  const budgetFill = el('div', 'wg-bar-fill');
  budgetBar.append(budgetFill);
  const ordersHead = el('h2', 'wg-h2');
  const ordersLine = el('p', 'wg-info');
  const orders = el('div', 'wg-orders');
  const unitHead = el('h2', 'wg-h2');
  const eras = el('div', 'wg-eras');
  const units = el('div', 'wg-units');
  const unitInfo = el('div', 'wg-unit-info');
  const actions = el('div', 'wg-actions');
  const randomButton = el('button', 'wg-button');
  const clearButton = el('button', 'wg-button');
  const historicButton = el('button', 'wg-button wg-historic');
  actions.append(randomButton, clearButton, historicButton);
  const help = el('p', 'wg-help');
  const startButton = el('button', 'wg-start');
  const toast = el('div', 'wg-toast');
  /** What the ground under the mouse does to the men on it. */
  const groundLine = el('div', 'wg-ground-line');
  const scroll = el('div', 'wg-scroll');
  scroll.append(leaderHead, leaderEras, leaders, rollButton, leaderInfo, budget, budgetBar, ordersHead, ordersLine, orders, unitHead, eras, units, help);
  root.append(head, mapInfo, tabs, actions, scroll, startButton);

  randomButton.addEventListener('click', () => {
    if (engine === undefined) return;
    sendArmy(engine, side, randomArmy(engine.world, side, engine.level));
  });
  clearButton.addEventListener('click', () => {
    if (engine === undefined) return;
    sendArmy(engine, side, { ...readCommander(engine.world, side), blocks: [] });
  });
  rollButton.addEventListener('click', () => {
    if (engine === undefined) return;
    const c = rollCommander(engine.world);
    if (c.leader !== '') sendCommander(engine, side, c);
  });
  startButton.addEventListener('click', () => {
    if (engine === undefined || !ready()) return;
    options.begun([readArmy(engine.world, 0), readArmy(engine.world, 1)]);
    engine.sim.send(Begin, {});
  });
  historicButton.addEventListener('click', () => { if (!setHistoric()) say(text('muster-no-history')); });
  mapSelect.addEventListener('change', () => {
    if (engine === undefined) return;
    options.loadMap(mapSelect.value, armiesFor(mapSelect.value));
  });

  /** Both sides' historic armies on the map now loaded, if it has them. */
  function setHistoric(): boolean {
    if (engine === undefined) return false;
    const a = historicArmy(engine.world, engine.level, 0), b = historicArmy(engine.world, engine.level, 1);
    if (a === undefined || b === undefined) return false;
    sendArmy(engine, 0, a);
    sendArmy(engine, 1, b);
    return true;
  }

  /**
   * The armies to take to another map: its historic armies if it has them; the armies on the map now if the new
   * one is as large or larger (moved to fit its zones); random armies for a smaller map, where the old would not fit.
   */
  function armiesFor(map: string): [Army, Army] {
    const world = engine!.world, from = engine!.level;
    const a = historicArmy(world, map, 0), b = historicArmy(world, map, 1);
    if (a !== undefined && b !== undefined) return [a, b];
    const now: [Army, Army] = [readArmy(world, 0), readArmy(world, 1)];
    if (rulesIdOf(world, from) === rulesIdOf(world, map)) return now;
    const old = rulesOf(world, from), next = rulesOf(world, map);
    if (next.budget >= old.budget) return [rescaleArmy(world, now[0], 0, from, map), rescaleArmy(world, now[1], 1, from, map)];
    return [randomArmy(world, 0, map), randomArmy(world, 1, map)];
  }

  const ready = (): boolean => engine !== undefined && regimentCount(engine.world, 0) > 0 && regimentCount(engine.world, 1) > 0;

  let toastTimer = 0;
  function say(message: string): void {
    toast.textContent = message;
    toast.classList.add('wg-show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('wg-show'), 2200);
  }

  function statLine(label: string, value: string): HTMLElement {
    const row = el('div', 'wg-stat');
    row.append(el('span', '', label), el('b', '', value));
    return row;
  }

  function showUnit(type: string, near?: HTMLElement): void {
    if (engine === undefined) return;
    unitInfo.replaceChildren();
    unitInfo.classList.toggle('wg-show', type !== '' && shown);
    if (type === '') return;
    const anchor = near ?? units.querySelector<HTMLElement>('.wg-unit.wg-on');
    if (anchor !== null) unitInfo.style.top = `${Math.max(12, Math.min(window.innerHeight - 200, anchor.getBoundingClientRect().top))}px`;
    const u = unitOf(engine.world, type);
    unitInfo.append(el('div', 'wg-unit-name', `${text(u.name)} · ${text(u.era)}`), el('p', 'wg-info', text(u.blurb)));
    const grid = el('div', 'wg-stats');
    grid.append(
      statLine(text('stat-hp'), `${u.hp}`), statLine(text('stat-armour'), `${u.armour}`),
      statLine(text('stat-melee'), u.melee > 0 ? `${u.melee}` : '-'),
      statLine(text('stat-ranged'), u.ranged > 0 ? `${u.ranged}` : '-'),
      statLine(text('stat-range'), u.range > 0 ? `${u.range} m` : '-'),
      statLine(text('stat-speed'), `${u.speed}`), statLine(text('stat-morale'), `${u.morale}`),
      statLine('', text('muster-men', { men: u.men })),
    );
    unitInfo.append(grid);
  }

  /** Rebuilds the panel when something it shows has changed. */
  function refresh(force = false): void {
    if (engine === undefined) return;
    const world = engine.world;
    const battle = world.resource(Battle);
    const rules = rulesOf(world, engine.level);
    const spent = armyCost(world, side);
    const count = regimentCount(world, side);
    const leader = side === 0 ? battle.blueLeader : battle.redLeader;
    const roll = side === 0 ? `${battle.blueTraits}|${battle.blueName}` : `${battle.redTraits}|${battle.redName}`;
    const most = budgetOf(world, side, engine.level);
    const sel = selected === 0 ? undefined : world.get(selected, Regiment);
    if (sel === undefined && selected !== 0) { selected = 0; aiming = ''; }
    const key = [side, picked, era, commanderEra, spent, count, leader, roll, regimentCount(world, 1 - side), engine.level, selected, aiming,
      sel?.goal, sel?.goalX, sel?.goalZ].join('|');
    if (!force && key === refreshKey) return;
    refreshKey = key;
    title.textContent = text('muster-title');
    if (mapSelect.options.length !== options.maps.length) {
      mapSelect.replaceChildren(...options.maps.map((m) => {
        const o = el('option', '', text(m.name)) as HTMLOptionElement;
        o.value = m.id;
        return o;
      }));
    }
    mapSelect.value = engine.level;
    const map = options.maps.find((m) => m.id === engine!.level);
    mapInfo.textContent = map === undefined || map.blurb === '' ? '' : text(map.blurb);
    TEAMS.forEach((_, t) => {
      const army = historicName(world, engine!.level, t);
      tabButtons[t]!.textContent = `${text(`side-${t}`)} · ${armyCost(world, t)}`;
      tabButtons[t]!.title = army === '' ? '' : text(army);
      tabButtons[t]!.classList.toggle('wg-on', t === side);
    });
    root.style.setProperty('--side', hexColor(side === 0 ? rules.blue : rules.red));
    leaderHead.textContent = text('muster-leader');
    const commanders = leaderIds(world);
    const commanderEras = [...new Set(commanders.map((id) => leaderOf(world, id).era))];
    leaderEras.replaceChildren(...['', ...commanderEras].map((id) => {
      const b = el('button', `wg-era-chip${id === commanderEra ? ' wg-on' : ''}`, text(id === '' ? 'era-all' : id));
      b.addEventListener('click', () => { commanderEra = id; refresh(true); });
      return b;
    }));
    leaders.replaceChildren(...commanders.filter((id) => commanderEra === '' || leaderOf(world, id).era === commanderEra).map((id) => {
      const l = leaderOf(world, id);
      const b = el('button', `wg-leader${id === leader ? ' wg-on' : ''}`);
      b.append(el('b', '', text(l.name)), el('span', '', text(l.title)));
      b.title = text(l.blurb);
      b.addEventListener('click', () => { if (engine !== undefined) sendCommander(engine, side, { leader: id }); });
      return b;
    }));
    rollButton.textContent = text('muster-roll');
    showCommander();
    budget.replaceChildren(el('span', '', text('muster-points', { spent, budget: most })),
      el('span', '', text('muster-count', { count, most: rules.regiments })));
    budgetFill.style.width = `${Math.min(100, (spent / most) * 100)}%`;
    showOrders();
    unitHead.textContent = text('muster-units');
    const all = unitTypes(world);
    const eraIds = [...new Set(all.map((type) => unitOf(world, type).era))];
    eras.replaceChildren(...['', ...eraIds].map((id) => {
      const b = el('button', `wg-era-chip${id === era ? ' wg-on' : ''}`, text(id === '' ? 'era-all' : id));
      b.addEventListener('click', () => { era = id; refresh(true); });
      return b;
    }));
    units.replaceChildren(...all.filter((type) => era === '' || unitOf(world, type).era === era).map((type) => {
      const u = unitOf(world, type);
      const b = el('button', `wg-unit${type === picked ? ' wg-on' : ''}`);
      const affordable = spent + u.cost <= most && count < rules.regiments;
      if (!affordable) b.classList.add('wg-dim');
      b.append(el('b', '', text(u.name)), el('span', 'wg-era', text(u.era)), el('span', 'wg-cost', text('muster-cost', { cost: u.cost })));
      b.addEventListener('click', () => { picked = picked === type ? '' : type; refresh(true); });
      b.addEventListener('mouseenter', () => showUnit(type, b));
      b.addEventListener('mouseleave', () => showUnit(picked));
      return b;
    }));
    showUnit(picked);
    randomButton.textContent = text('muster-random');
    clearButton.textContent = text('muster-clear');
    historicButton.textContent = text('muster-historic');
    historicButton.classList.toggle('wg-hidden', historicArmy(world, engine.level, 0) === undefined);
    help.textContent = ready() ? text('muster-help') : `${text('muster-help')} ${text('muster-need')}`;
    startButton.textContent = text('muster-start');
    startButton.toggleAttribute('disabled', !ready());
  }

  /** The side's commander: name and epithet, a line about them, and each trait with what it does. */
  function showCommander(): void {
    const world = engine!.world;
    const c = commanderOf(world, side, text);
    if (c.name === '') { leaderInfo.replaceChildren(); return; }
    const head = el('div', 'wg-commander-name');
    head.append(el('b', '', c.name), el('span', '', c.title));
    const list = el('ul', 'wg-traits');
    list.append(...c.traits.map((id) => {
      const tr = traitOf(world, id);
      const row = el('li', `wg-trait wg-trait-${tr.group}`);
      row.append(el('span', 'wg-trait-group', text(`trait-group-${tr.group}`)), el('b', '', text(tr.name)), el('p', 'wg-info', text(tr.blurb)));
      return row;
    }));
    leaderInfo.replaceChildren(head, el('p', 'wg-info', c.blurb), list);
    const extra = budgetOf(world, side, engine!.level) - rulesOf(world, engine!.level).budget;
    if (extra > 0) leaderInfo.append(el('p', 'wg-info wg-bonus', text('muster-budget-bonus', { points: extra })));
  }

  /** The captain's orders of the chosen block: a button for each goal, and what the chosen one does. */
  function showOrders(): void {
    const world = engine!.world;
    ordersHead.textContent = text('muster-orders');
    const r = selected === 0 ? undefined : world.get(selected, Regiment);
    if (r === undefined) { ordersLine.textContent = text('muster-orders-help'); orders.replaceChildren(); return; }
    if (r.leader !== '') { ordersLine.textContent = text('muster-orders-leader'); orders.replaceChildren(); return; }
    const unit = text(unitOf(world, r.type).name);
    const goalName = (id: string): string => text(id === '' ? 'goal-none' : goalOf(world, id).name);
    if (aiming !== '') ordersLine.textContent = text('muster-aim', { goal: goalName(aiming) });
    else ordersLine.textContent = `${text('muster-orders-for', { unit, goal: goalName(r.goal) })} ${text(r.goal === '' ? 'goal-none-blurb' : goalOf(world, r.goal).blurb)}`;
    orders.replaceChildren(...['', ...goalIds(world)].map((id) => {
      const on = aiming !== '' ? id === aiming : id === r.goal;
      const b = el('button', `wg-era-chip${on ? ' wg-on' : ''}`, goalName(id));
      b.title = text(id === '' ? 'goal-none-blurb' : goalOf(world, id).blurb);
      b.addEventListener('click', () => {
        if (id === '') { aiming = ''; engine!.sim.send(SetGoal, { regiment: selected, goal: '', x: 0, z: 0 }); return; }
        // Every goal has a point: the next click on the field sets it.
        aiming = id;
        picked = '';
        refresh(true);
      });
      return b;
    }));
  }

  // The chosen block's outline, while mustering.
  const selection = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 1)), new LineBasicMaterial({ color: 0xffffff }));
  selection.visible = false;

  function showSelection(): void {
    const world = engine?.world;
    const at = world === undefined || selected === 0 ? undefined : world.get(selected, Transform);
    const r = world === undefined || selected === 0 ? undefined : world.get(selected, Regiment);
    if (!shown || at === undefined || r === undefined) { selection.visible = false; return; }
    const f = footprint(unitOf(world!, r.type));
    selection.scale.set(f.w + 0.6, 1, f.d + 0.6);
    selection.position.set(at.position.x, at.position.y + 0.4, at.position.z);
    selection.visible = true;
  }

  // Zones and the ghost block, drawn in the scene while mustering.
  const zoneMeshes: Object3D[] = [];
  const ghostMaterial = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
  const ghost = new Mesh(new BoxGeometry(1, 0.7, 1), ghostMaterial);
  ghost.visible = false;

  function buildZones(): void {
    if (engine === undefined) return;
    for (const m of zoneMeshes) { engine.scene.remove(m); (m as Mesh).geometry.dispose(); ((m as Mesh).material as MeshBasicMaterial).dispose(); }
    zoneMeshes.length = 0;
    const rules = rulesOf(engine.world, engine.level);
    for (let team = 0; team < 2; team++) {
      const zone = zoneOf(rules, team);
      const step = rules.half > 80 ? 4 : 2;
      const nx = Math.round((rules.half * 2) / step) + 1, nz = Math.round((zone.max - zone.min) / step) + 1;
      const pos = new Float32Array(nx * nz * 3);
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const x = -rules.half + i * step, z = zone.min + ((zone.max - zone.min) * j) / (nz - 1);
          const k = (j * nx + i) * 3;
          pos[k] = x; pos[k + 1] = (heightAt(engine.world, x, z) ?? 0) + 0.12; pos[k + 2] = z;
        }
      }
      const index: number[] = [];
      for (let j = 0; j < nz - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(pos, 3));
      geo.setIndex(index);
      const color = new Color(team === 0 ? rules.blue : rules.red);
      const mesh = new Mesh(geo, new MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: DoubleSide }));
      mesh.renderOrder = 1;
      engine.scene.add(mesh);
      zoneMeshes.push(mesh);
      // A bright edge round the zone, following the ground.
      const edge: number[] = [];
      const lift = (x: number, z: number): number[] => [x, (heightAt(engine!.world, x, z) ?? 0) + 0.2, z];
      for (let i = 0; i < nx; i++) edge.push(...lift(-rules.half + i * step, zone.min));
      for (let j = 1; j < nz; j++) edge.push(...lift(rules.half, zone.min + ((zone.max - zone.min) * j) / (nz - 1)));
      for (let i = nx - 2; i >= 0; i--) edge.push(...lift(-rules.half + i * step, zone.max));
      for (let j = nz - 2; j >= 0; j--) edge.push(...lift(-rules.half, zone.min + ((zone.max - zone.min) * j) / (nz - 1)));
      const lineGeo = new BufferGeometry();
      lineGeo.setAttribute('position', new BufferAttribute(new Float32Array(edge), 3));
      const line = new Line(lineGeo, new LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
      engine.scene.add(line);
      zoneMeshes.push(line);
    }
    engine.scene.add(ghost);
    engine.scene.add(selection);
  }

  function showScene(on: boolean): void {
    for (const m of zoneMeshes) m.visible = on;
    if (!on) ghost.visible = false;
  }

  // The mouse.
  const teamAt = (z: number): number => (z > 0 ? 0 : 1);

  function pointerGround(ev: MouseEvent): Vector3 | null {
    if (engine === undefined) return null;
    const box = engine.canvas.getBoundingClientRect();
    return groundPoint(engine, ev.clientX - box.left, ev.clientY - box.top, point);
  }

  function mustering(): boolean {
    return shown && engine !== undefined && engine.world.resource(Battle).phase === 'muster' && !engine.paused;
  }

  function onDown(ev: MouseEvent): void {
    if (!mustering()) return;
    const g = pointerGround(ev);
    if (g === null) return;
    const world = engine!.world;
    if (aiming !== '') {
      // The click sets the point of the goal being aimed; a right-click puts the order away.
      if (ev.button === 0) {
        const x = round(g.x), z = round(g.z);
        const why = goalProblem(world, aiming, x, z);
        if (why !== '') { say(text(why)); return; }
        engine!.sim.send(SetGoal, { regiment: selected, goal: aiming, x, z });
      }
      aiming = '';
      refresh(true);
      return;
    }
    const block = blockAt(world, g.x, g.z);
    if (ev.button === 2) {
      if (block !== 0) engine!.sim.send(RemoveBlock, { regiment: block });
      return;
    }
    if (ev.button !== 0) return;
    if (block !== 0) {
      dragging = block;
      dragMoved = false;
      const at = world.get(block, Transform)!.position;
      dragFrom = { x: g.x - at.x, z: g.z - at.z };
      side = world.get(block, Regiment)!.team;
      refresh(true);
      return;
    }
    if (picked === '') { say(text('muster-help')); return; }
    const team = teamAt(g.z);
    side = team;
    const why = deployProblem(world, team, picked, round(g.x), round(g.z));
    if (why !== '') { say(text(why)); refresh(true); return; }
    engine!.sim.send(Deploy, { team, type: picked, x: round(g.x), z: round(g.z) });
  }

  function onMove(ev: MouseEvent): void {
    if (!mustering()) { ghost.visible = false; groundLine.classList.remove('wg-show'); return; }
    const g = pointerGround(ev);
    const world = engine!.world;
    const line = g === null ? '' : groundReadout(world, g.x, g.z, text);
    groundLine.textContent = line;
    groundLine.classList.toggle('wg-show', line !== '');
    if (g === null) { ghost.visible = false; return; }
    let type = picked, x = round(g.x), z = round(g.z), moving: Entity = 0, team = teamAt(g.z), leader = false;
    if (aiming !== '') {
      ghost.visible = false;
      engine!.canvas.style.cursor = 'crosshair';
      return;
    }
    if (dragging !== 0) {
      const r = world.get(dragging, Regiment);
      if (r === undefined) { dragging = 0; return; }
      type = r.type; team = r.team; moving = dragging; leader = r.leader !== '';
      x = round(g.x - dragFrom.x); z = round(g.z - dragFrom.z);
      dragMoved = true;
    } else if (type === '' || blockAt(world, g.x, g.z) !== 0) {
      ghost.visible = false;
      engine!.canvas.style.cursor = blockAt(world, g.x, g.z) !== 0 ? 'grab' : 'default';
      return;
    }
    engine!.canvas.style.cursor = dragging !== 0 ? 'grabbing' : 'crosshair';
    const f = footprint(unitOf(world, type));
    const ok = deployProblem(world, team, type, x, z, moving, [], leader) === '';
    ghost.scale.set(f.w, 1, f.d);
    ghost.position.set(x, (heightAt(world, x, z) ?? 0) + 0.35, z);
    ghost.rotation.set(0, 0, 0);
    ghostMaterial.color.set(ok ? 0xffffff : 0xff3020);
    ghost.visible = true;
  }

  function onUp(ev: MouseEvent): void {
    if (dragging === 0 || engine === undefined) return;
    const block = dragging;
    dragging = 0;
    // A click on a block, without moving it, chooses it for orders.
    if (!dragMoved) { selected = block; aiming = ''; refresh(true); return; }
    if (!mustering()) return;
    const g = pointerGround(ev);
    if (g === null) return;
    const r = engine.world.get(block, Regiment);
    if (r === undefined) return;
    const x = round(g.x - dragFrom.x), z = round(g.z - dragFrom.z);
    const why = deployProblem(engine.world, r.team, r.type, x, z, block, [], r.leader !== '');
    if (why !== '') { say(text(why)); return; }
    engine.sim.send(MoveBlock, { regiment: block, x, z });
  }

  return {
    name: 'muster',
    requires: ['ui'],
    root,
    get side() { return side; },
    get picked() { return picked; },
    get selected() { return selected; },
    get aiming() { return aiming; },
    randomise() {
      if (engine === undefined) return;
      for (let t = 0; t < 2; t++) sendArmy(engine, t, randomArmy(engine.world, t, engine.level));
    },
    historic: () => setHistoric(),
    client(e) {
      engine = e;
      document.body.append(root, toast, unitInfo, groundLine);
      const canvas = e.canvas;
      canvas.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      const noMenu = (ev: Event): void => { if (mustering()) ev.preventDefault(); };
      canvas.addEventListener('contextmenu', noMenu);
      const stop = e.sim.on(Refused, (r) => say(text(r.reason)));
      return {
        levelLoaded() {
          selected = 0;
          aiming = '';
          buildZones();
          refresh(true);
        },
        frameEnd() {
          const on = ui.state === 'play' && e.level !== '' && e.world.resource(Battle).phase === 'muster';
          if (on !== shown) {
            shown = on;
            root.classList.toggle('wg-show', on);
            showScene(on);
            if (!on) { ghost.visible = false; canvas.style.cursor = 'default'; unitInfo.classList.remove('wg-show'); groundLine.classList.remove('wg-show'); }
          }
          if (on) refresh();
          showSelection();
        },
        dispose() {
          stop();
          canvas.removeEventListener('mousedown', onDown);
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          canvas.removeEventListener('contextmenu', noMenu);
          root.remove();
          toast.remove();
          groundLine.remove();
          unitInfo.remove();
        },
      };
    },
  };
}

/** Blocks snap to half metres, so the same click sends the same numbers everywhere. */
const round = (v: number): number => Math.round(v * 2) / 2;
