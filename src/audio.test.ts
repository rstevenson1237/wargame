// The sound of the battle, checked in Node: every sound a battle needs is made before it starts, every age has its
// music, and nothing clips, clicks or beeps. Whether it sounds good is for a person to say, at /listen/. Run with
// `npm test`.

import { describe, expect, it } from 'vitest';
import {
  AudioSettingsKind, checkRequest, CueKind, IntensityKind, levelSounds, MusicKind, renderSound, rms, SoundKind, soundRequests,
  SoundStyleKind, TuneKind, tuneRequest, type SoundRequest,
} from 'display-engine/audio';
import { content } from './content.gen.ts';
import { createGameSim } from './headless.ts';
import { Battlefield, Era, Soundscape, UnitType } from './sim/kinds.ts';

const rate = content.get(AudioSettingsKind, 'default').sampleRate;
const style = (id: unknown): object => content.get(SoundStyleKind, id === '' ? 'default' : id as string);
const requests: SoundRequest[] = [
  ...content.ids(SoundKind).flatMap((id) => {
    const sound = content.get(SoundKind, id);
    return soundRequests(id, sound, style(sound['style']), rate).slice(0, 1);
  }),
  ...content.ids(TuneKind).map((id) => {
    const tune = content.get(TuneKind, id);
    return tuneRequest(id, tune, style(tune['style']), rate);
  }),
];

/** About how high a sound lies, in Hz: the pitch of the one tone that moves as fast from sample to sample. */
function height(samples: Float32Array): number {
  const steps = samples.slice(1).map((s, i) => s - samples[i]!);
  return (Math.asin(Math.min(1, rms(steps) / rms(samples) / 2)) * rate) / Math.PI;
}

describe('the soundscape', () => {
  it('has every sound of every battle ready before the map starts', () => {
    const { registry } = createGameSim();
    const used = new Set<string>();
    for (const id of content.ids(UnitType)) {
      const u = content.get(UnitType, id);
      for (const cue of [u.fireSound, u.impactSound, u.strikeSound]) if (cue !== '') used.add(cue);
    }
    const s = content.get(Soundscape, 'default');
    for (const cue of [s.begin, s.rout, s.victory]) used.add(cue);
    expect(s.cues.length).toBeGreaterThan(0);
    for (const map of content.ids(Battlefield)) {
      const ready = levelSounds(content, registry, map);
      for (const cue of used) expect(ready.cues.has(cue), `${map}: cue "${cue}"`).toBe(true);
      for (const tune of content.ids(TuneKind)) expect(ready.tunes.has(tune), `${map}: tune "${tune}"`).toBe(true);
      expect(ready.echoes.has('field'), map).toBe(true);
    }
  });

  it('gives every age a tune that grows with the fighting, and a din', () => {
    const levels = ['calm', 'explore', 'fight'].map((id) => content.get(IntensityKind, id).level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    for (const id of content.ids(Era)) {
      const era = content.get(Era, id);
      expect(era.din, id).not.toBe('');
      const tune = content.get(TuneKind, content.get(MusicKind, era.music).tune);
      const froms = (tune['layers'] as unknown as { from: string }[]).map((l) => l.from);
      for (const from of ['', 'explore', 'fight']) expect(froms, `${id}: a layer from "${from}"`).toContain(from);
    }
    const music = (id: string): string => content.get(Era, id).music;
    expect(new Set([music('era-ancient'), music('era-napoleonic'), music('era-modern')]).size).toBe(3);
  });

  it('passes the library\'s own checks: no silence, clipping, clicks at the ends or seams, or variants that are all alike', () => {
    for (const r of requests) {
      for (const c of checkRequest(r)) expect(c.status, `${r.type} "${r.id}": ${c.id}: ${c.detail}`).not.toBe('fail');
    }
  }, 30_000);

  it('stays dark: nothing beeps, and nothing lies high', () => {
    // The engine's starter cues come with its content and do beep: a battle uses none of them.
    const s = content.get(Soundscape, 'default');
    for (const id of [...s.cues, s.begin, s.rout, s.victory]) expect(content.get(CueKind, id).sound, `cue "${id}"`).not.toBe('');
    for (const r of requests) {
      if (r.type === 'tune') for (const l of r.data.layers) expect(['pluck', 'bell', 'shaker'], `${r.id}: ${l.id}`).not.toContain(l.instrument);
      expect(height(renderSound(r)), r.id).toBeLessThan(1000);
    }
  });
});
