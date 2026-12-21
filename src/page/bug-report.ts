// The "Report a bug" button: a small button in the corner and, behind it, a panel that asks what went wrong and
// gives the report three ways. "Copy for chat" puts the whole report on the clipboard, with the battle's replay as a
// code that `npm run repro` plays again in Node, exactly. "Open a GitHub issue" opens a new issue with the report
// filled in; a replay too long for an address is downloaded instead, to drag into the issue. "Download replay" saves
// the replay bundle alone. It only reads the world: the game stands still while the panel is open, and goes on after.

import { ENGINE_VERSION } from 'display-engine/core';
import { type ReplayPanel } from 'display-engine/debug';
import { type ClientPlugin, type Engine } from 'display-engine/render';
import { type UiPlugin } from 'display-engine/ui';
import { Battle, Regiment } from '../sim/components.ts';
import { BugReport } from '../sim/kinds.ts';
import { commanderOf } from './commanders.ts';
import { encodeReplay, reportText, type ReportFacts } from '../report.ts';
import { clock, el } from './dom.ts';

export interface BugReportOptions {
  ui: UiPlugin;
  /** The engine's replay panel: it keeps the recording the replay comes from. */
  panel: ReplayPanel;
  /** The page's warnings so far; the last few go in the report. */
  warnings: readonly string[];
  /** The game's id, as the replay panel names its downloads. */
  game: string;
}

/** The commit the page was built from, set by vite.config.ts. */
declare const __WARGAME_BUILD__: string;
/** Characters an issue's address may run to: GitHub turns away longer ones. */
const MOST_ADDRESS = 7500;
/** Warnings a report carries, the latest. */
const WARNINGS = 5;

export function bugReport(options: BugReportOptions): ClientPlugin {
  const { ui, panel } = options;
  const text = (id: string, extra?: Record<string, string | number>): string => ui.text(id, extra);
  let engine: Engine | undefined;
  let wasPaused = false;

  const button = el('button', 'wg-bug-button', '');
  const sheet = el('div', 'wg-bug');
  const box = el('div', 'wg-bug-panel');
  const title = el('h2', 'wg-bug-title');
  const help = el('p', 'wg-help');
  const note = document.createElement('textarea');
  note.className = 'wg-bug-note';
  note.rows = 4;
  const status = el('p', 'wg-bug-status');
  const actions = el('div', 'wg-actions');
  const copy = el('button', 'wg-start');
  const issue = el('button', 'wg-button');
  const save = el('button', 'wg-button');
  const close = el('button', 'wg-button');
  actions.append(copy, issue, save, close);
  box.append(title, help, note, actions, status);
  sheet.append(box);
  // Keys typed in the box are the report's, not the game's.
  for (const type of ['keydown', 'keyup'] as const) note.addEventListener(type, (ev) => ev.stopPropagation());

  function label(): void {
    button.textContent = text('bug-button');
    title.textContent = text('bug-title');
    help.textContent = text('bug-help');
    note.placeholder = text('bug-placeholder');
    copy.textContent = text('bug-copy');
    issue.textContent = text('bug-issue');
    save.textContent = text('bug-download');
    close.textContent = text('common-back');
  }

  function open(): void {
    if (engine === undefined) return;
    label();
    issue.hidden = tracker(engine)?.issues === undefined || tracker(engine)!.issues === '';
    wasPaused = engine.paused;
    engine.paused = true;
    status.textContent = '';
    sheet.classList.add('wg-show');
    note.focus();
  }

  function shut(): void {
    if (!sheet.classList.contains('wg-show')) return;
    sheet.classList.remove('wg-show');
    if (engine !== undefined) engine.paused = wasPaused;
  }

  /** What the report says besides the replay, read from the world now. */
  function facts(e: Engine): ReportFacts {
    const world = e.world;
    const battle = world.resource(Battle);
    const sides = [0, 1].map((t) => {
      let regiments = 0, fighting = 0;
      for (const id of world.query(Regiment)) {
        const r = world.get(id, Regiment)!;
        if (r.team !== t || r.leader !== '') continue;
        regiments++;
        if (r.status !== 'routing' && r.status !== 'destroyed') fighting++;
      }
      const name = commanderOf(world, t, text).name;
      return `${text(`side-${t}`)}: ${name}, ${regiments} regiments (${fighting} still fighting)`;
    });
    return {
      note: note.value,
      level: e.level,
      phase: battle.phase,
      time: clock(battle.time),
      speed: battle.speed,
      tick: world.tick,
      sides,
      build: typeof __WARGAME_BUILD__ === 'string' ? __WARGAME_BUILD__ : 'unknown',
      engine: ENGINE_VERSION,
      content: e.sim.snapshot().content,
      seed: world.seed,
      page: `${location.pathname}${location.search}`,
      browser: navigator.userAgent,
      warnings: options.warnings.slice(-WARNINGS),
    };
  }

  /** Where issues are filed (content/report.kdl), or undefined when the content names nowhere. */
  const tracker = (e: Engine) => (e.content.has(BugReport, 'github') ? e.content.get(BugReport, 'github') : undefined);

  function issueAddress(e: Engine, body: string): string {
    const record = tracker(e)!;
    const address = new URL(record.issues);
    const first = note.value.trim().split('\n')[0]!.slice(0, 80);
    address.searchParams.set('title', `${text('bug-issue-title')}: ${first === '' ? e.level : first}`);
    if (record.labels !== '') address.searchParams.set('labels', record.labels);
    address.searchParams.set('body', body);
    return address.toString();
  }

  async function act(how: 'copy' | 'issue' | 'save'): Promise<void> {
    const e = engine;
    if (e === undefined) return;
    try {
      const bundle = panel.bundle(note.value.trim());
      if (how === 'save') {
        panel.download(note.value.trim());
        status.textContent = text('bug-saved');
        return;
      }
      const f = facts(e);
      const code = await encodeReplay(bundle);
      if (how === 'copy') {
        await navigator.clipboard.writeText(reportText(f, code, true));
        status.textContent = text('bug-copied');
        return;
      }
      let address = issueAddress(e, reportText(f, code, true));
      if (address.length > MOST_ADDRESS) {
        // Too long to send in the address: the replay goes in a file to drag into the issue.
        panel.download(note.value.trim());
        address = issueAddress(e, reportText(f, text('bug-attach', { file: `${options.game}-${bundle.end.tick}.replay.json` }), false));
      }
      window.open(address, '_blank', 'noopener');
      status.textContent = text('bug-opened');
    } catch (err) {
      status.textContent = text('bug-failed', { error: err instanceof Error ? err.message : String(err) });
    }
  }

  button.addEventListener('click', open);
  copy.addEventListener('click', () => void act('copy'));
  issue.addEventListener('click', () => void act('issue'));
  save.addEventListener('click', () => void act('save'));
  close.addEventListener('click', shut);
  sheet.addEventListener('click', (ev) => { if (ev.target === sheet) shut(); });

  return {
    name: 'bug-report',
    requires: ['ui'],
    client(e) {
      engine = e;
      document.body.append(button, sheet);
      return {
        levelLoaded() { shut(); },
        frameEnd() {
          // The ui's text is there only once the engine has started: the button is labelled on its first frame.
          if (button.textContent === '') label();
          button.classList.toggle('wg-show', ui.state !== 'menu' && e.level !== '');
        },
        dispose() { button.remove(); sheet.remove(); engine = undefined; },
      };
    },
  };
}
