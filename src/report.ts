// Bug reports: what the page's "Report a bug" button writes, and what `npm run repro` reads back. A report is plain
// text to paste into a chat or a GitHub issue: a few lines on what was happening, and the replay of the battle as a
// code (the engine's replay bundle, gzipped and in base64) that plays it again in Node to the same state hash. No
// DOM here, so the Node tool shares it; CompressionStream is in both browsers and Node.

import { readBundle, type ReplayBundle } from 'display-engine/core';

/** What a replay code begins with, and the version of its packing. */
export const CODE_PREFIX = 'WGR1:';
/** Characters to a line of a replay code, so a chat or an issue does not draw one endless line. */
const LINE = 100;

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A replay bundle as a replay code: the prefix, then gzipped JSON in base64, broken into lines. */
export async function encodeReplay(bundle: ReplayBundle): Promise<string> {
  const packed = toBase64(await pipe(new TextEncoder().encode(JSON.stringify(bundle)), new CompressionStream('gzip')));
  const lines: string[] = [];
  for (let i = 0; i < packed.length; i += LINE) lines.push(packed.slice(i, i + LINE));
  return `${CODE_PREFIX}\n${lines.join('\n')}`;
}

/**
 * The replay bundle in a piece of text: a replay code anywhere in it (as in a pasted report), or the JSON of a bundle
 * (a downloaded `.replay.json`). Throws when there is neither.
 */
export async function decodeReplay(text: string): Promise<ReplayBundle> {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return readBundle(JSON.parse(trimmed));
  const at = text.indexOf(CODE_PREFIX);
  if (at < 0) throw new Error(`no replay in this text: it has neither a replay code (${CODE_PREFIX}) nor a replay bundle`);
  // The code runs to the first character that is not base64 or white space, such as a code fence's backticks.
  const body = /^[A-Za-z0-9+/=\s]*/.exec(text.slice(at + CODE_PREFIX.length))![0].replace(/\s+/g, '');
  const json = new TextDecoder().decode(await pipe(fromBase64(body), new DecompressionStream('gzip')));
  return readBundle(JSON.parse(json));
}

/** What a report says about the battle, besides the replay. Written by the page, from the world. */
export interface ReportFacts {
  note: string;
  level: string;
  phase: string;
  time: string;
  speed: number;
  tick: number;
  sides: string[];
  build: string;
  engine: string;
  content: string;
  seed: number;
  page: string;
  browser: string;
  warnings: string[];
}

/** The report's text, in Markdown. `replay` is the replay code, or a line saying where the replay is instead. */
export function reportText(f: ReportFacts, replay: string, isCode: boolean): string {
  const lines = [
    '### Wargame bug report',
    '',
    `**What I saw:** ${f.note.trim() === '' ? '(nothing written)' : f.note.trim()}`,
    '',
    `- Map \`${f.level}\`, ${f.phase} at ${f.time}, speed ${f.speed}×, tick ${f.tick}`,
    ...f.sides.map((s) => `- ${s}`),
    `- Build \`${f.build}\`, engine ${f.engine}, content \`${f.content}\`, seed ${f.seed}`,
    `- Page \`${f.page}\``,
    `- Browser: ${f.browser}`,
  ];
  if (f.warnings.length > 0) lines.push(`- Warnings: ${f.warnings.map((w) => `\`${w}\``).join('; ')}`);
  lines.push('');
  if (isCode) {
    lines.push('Replay (plays the battle again with `npm run repro`):', '', '```', replay, '```');
  } else {
    lines.push(replay);
  }
  return lines.join('\n');
}
