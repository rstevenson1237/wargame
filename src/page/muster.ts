// The muster panel: choose the map, each side's leader and regiments, and place blocks with the mouse. Clicking inside
// a side's zone places for that side. Every change goes to the sim as a command; the panel only reads the world.

import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, Vector3,
  type Object3D,
} from 'three';
import { Transform, type Entity } from 'display-engine/core';
import { type ClientPlugin, type Engine } from 'display-engine/render';
import { heightAt } from 'display-engine/procgen/gen';
import { type UiPlugin } from 'display-engine/ui';
import { Battle, Begin, ChooseLeader, MoveBlock, Refused, Regiment, RemoveBlock, TEAMS } from '../sim/components.ts';
import {
  armyCost, deployProblem, footprint, leaderIds, leaderOf, regimentCount, rulesOf, unitOf, unitTypes, zoneOf,
} from '../sim/muster.ts';
import { Deploy } from '../sim/components.ts';
import { blockAt, groundPoint } from './picking.ts';
import { randomArmy, readArmy, sendArmy, type Army } from './armies.ts';
import { el, hexColor } from './dom.ts';

export interface MusterOptions {
  ui: UiPlugin;
  /** The maps the player may choose, as level ids. */
  maps: readonly string[];
  /** Loads a map and sets these armies on it (the page's job, between ticks). */
  loadMap(map: string, armies: [Army, Army]): void;
  /** Called with both armies as they stood, just before the battle begins. */
  begun(armies: [Army, Army]): void;
}

export interface Muster extends ClientPlugin {
  /** Fills both sides with random armies. */
  randomise(): void;
  readonly root: HTMLElement;
  /** For checks: the side the panel shows and the unit picked. */
  readonly side: number;
  readonly picked: string;
}

export function musterPanel(options: MusterOptions): Muster {
  const { ui } = options;
  let engine: Engine | undefined;
  let side = 0;
  let picked = '';
  let dragging: Entity = 0;
  let dragFrom = { x: 0, z: 0 };
  let dragMoved = false;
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
  const tabs = el('div', 'wg-tabs');
  const tabButtons = TEAMS.map((_, t) => {
    const b = el('button', `wg-tab wg-side-${t}`);
    b.addEventListener('click', () => { side = t; refresh(true); });
    tabs.append(b);
    return b;
  });
  const leaderHead = el('h2', 'wg-h2');
  const leaders = el('div', 'wg-leaders');
  const leaderInfo = el('p', 'wg-info');
  const budget = el('div', 'wg-budget');
  const budgetBar = el('div', 'wg-bar');
  const budgetFill = el('div', 'wg-bar-fill');
  budgetBar.append(budgetFill);
  const unitHead = el('h2', 'wg-h2');
  const units = el('div', 'wg-units');
  const unitInfo = el('div', 'wg-unit-info');
  const actions = el('div', 'wg-actions');
  const randomButton = el('button', 'wg-button');
  const clearButton = el('button', 'wg-button');
  actions.append(randomButton, clearButton);
  const help = el('p', 'wg-help');
  const startButton = el('button', 'wg-start');
  const toast = el('div', 'wg-toast');
  const scroll = el('div', 'wg-scroll');
  scroll.append(leaderHead, leaders, leaderInfo, budget, budgetBar, unitHead, units, help);
  root.append(head, tabs, actions, scroll, startButton);

  randomButton.addEventListener('click', () => {
    if (engine === undefined) return;
    sendArmy(engine, side, randomArmy(engine.world, side));
  });
  clearButton.addEventListener('click', () => {
    if (engine === undefined) return;
    sendArmy(engine, side, { leader: readArmy(engine.world, side).leader, blocks: [] });
  });
  startButton.addEventListener('click', () => {
    if (engine === undefined || !ready()) return;
    options.begun([readArmy(engine.world, 0), readArmy(engine.world, 1)]);
    engine.sim.send(Begin, {});
  });
  mapSelect.addEventListener('change', () => {
    if (engine === undefined) return;
    options.loadMap(mapSelect.value, [readArmy(engine.world, 0), readArmy(engine.world, 1)]);
  });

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
    const rules = rulesOf(world);
    const spent = armyCost(world, side);
    const count = regimentCount(world, side);
    const leader = side === 0 ? battle.blueLeader : battle.redLeader;
    const key = [side, picked, spent, count, leader, regimentCount(world, 1 - side), engine.level].join('|');
    if (!force && key === refreshKey) return;
    refreshKey = key;
    title.textContent = text('muster-title');
    if (mapSelect.options.length !== options.maps.length) {
      mapSelect.replaceChildren(...options.maps.map((m) => {
        const o = el('option', '', text(`map-${m}`)) as HTMLOptionElement;
        o.value = m;
        return o;
      }));
    }
    mapSelect.value = engine.level;
    TEAMS.forEach((_, t) => {
      tabButtons[t]!.textContent = `${text(`side-${t}`)} · ${armyCost(world, t)}`;
      tabButtons[t]!.classList.toggle('wg-on', t === side);
    });
    root.style.setProperty('--side', hexColor(side === 0 ? rules.blue : rules.red));
    leaderHead.textContent = text('muster-leader');
    leaders.replaceChildren(...leaderIds(world).map((id) => {
      const l = leaderOf(world, id);
      const b = el('button', `wg-leader${id === leader ? ' wg-on' : ''}`);
      b.append(el('b', '', text(l.name)), el('span', '', text(l.title)));
      b.title = text(l.blurb);
      b.addEventListener('click', () => engine!.sim.send(ChooseLeader, { team: side, leader: id, x: 0, z: 0 }));
      return b;
    }));
    leaderInfo.textContent = leader === '' ? '' : text(leaderOf(world, leader).blurb);
    budget.replaceChildren(el('span', '', text('muster-points', { spent, budget: rules.budget })),
      el('span', '', text('muster-count', { count, most: rules.regiments })));
    budgetFill.style.width = `${Math.min(100, (spent / rules.budget) * 100)}%`;
    unitHead.textContent = text('muster-units');
    units.replaceChildren(...unitTypes(world).map((type) => {
      const u = unitOf(world, type);
      const b = el('button', `wg-unit${type === picked ? ' wg-on' : ''}`);
      const affordable = spent + u.cost <= rules.budget && count < rules.regiments;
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
    help.textContent = ready() ? text('muster-help') : `${text('muster-help')} ${text('muster-need')}`;
    startButton.textContent = text('muster-start');
    startButton.toggleAttribute('disabled', !ready());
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
    const rules = rulesOf(engine.world);
    for (let team = 0; team < 2; team++) {
      const zone = zoneOf(rules, team);
      const step = 2;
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
    if (!mustering()) { ghost.visible = false; return; }
    const g = pointerGround(ev);
    const world = engine!.world;
    if (g === null) { ghost.visible = false; return; }
    let type = picked, x = round(g.x), z = round(g.z), moving: Entity = 0, team = teamAt(g.z), leader = false;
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
    if (!dragMoved || !mustering()) return;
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
    randomise() {
      if (engine === undefined) return;
      for (let t = 0; t < 2; t++) sendArmy(engine, t, randomArmy(engine.world, t));
    },
    client(e) {
      engine = e;
      document.body.append(root, toast, unitInfo);
      const canvas = e.canvas;
      canvas.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      const noMenu = (ev: Event): void => { if (mustering()) ev.preventDefault(); };
      canvas.addEventListener('contextmenu', noMenu);
      const stop = e.sim.on(Refused, (r) => say(text(r.reason)));
      return {
        levelLoaded() {
          buildZones();
          refresh(true);
        },
        frameEnd() {
          const on = ui.state === 'play' && e.level !== '' && e.world.resource(Battle).phase === 'muster';
          if (on !== shown) {
            shown = on;
            root.classList.toggle('wg-show', on);
            showScene(on);
            if (!on) { ghost.visible = false; canvas.style.cursor = 'default'; unitInfo.classList.remove('wg-show'); }
          }
          if (on) refresh();
        },
        dispose() {
          stop();
          canvas.removeEventListener('mousedown', onDown);
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          canvas.removeEventListener('contextmenu', noMenu);
          root.remove();
          toast.remove();
          unitInfo.remove();
        },
      };
    },
  };
}

/** Blocks snap to half metres, so the same click sends the same numbers everywhere. */
const round = (v: number): number => Math.round(v * 2) / 2;
