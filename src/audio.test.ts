// The sound of the battle, checked in Node: every phase has its music, the music loops without a seam, and nothing
// clips or beeps. Run with `npm test`.

import { describe, expect, it } from 'vitest';
import { AudioSettingsKind, CueKind, MusicKind, renderCue, rms } from 'display-engine/audio';
import { content } from './content.gen.ts';

const PHASES = ['muster', 'battle', 'over'] as const;
const rate = content.has(AudioSettingsKind, 'default') ? content.get(AudioSettingsKind, 'default').sampleRate : 44100;

describe('the soundscape', () => {
  it('has a looping music track for each phase of a battle', () => {
    for (const phase of PHASES) {
      expect(content.has(MusicKind, phase), `music "${phase}"`).toBe(true);
      const track = content.get(MusicKind, phase);
      expect(track.loop).toBe(true);
      expect(content.has(CueKind, track.cue), `cue "${track.cue}"`).toBe(true);
    }
  });

  it('loops each track without a dip or a jump at the seam', () => {
    for (const track of content.ids(MusicKind)) {
      const id = content.get(MusicKind, track).cue;
      const samples = renderCue(id, content.get(CueKind, id), rate);
      // As loud just before the seam as just after it: no layer that fills the loop fades out or in at its ends.
      const span = Math.round(rate * 0.05);
      const head = rms(samples.subarray(0, span)), tail = rms(samples.subarray(samples.length - span));
      expect(tail, id).toBeGreaterThan(0.02);
      expect(head / tail, id).toBeGreaterThan(0.6);
      expect(head / tail, id).toBeLessThan(1.6);
    }
  });

  it('gives the gunpowder and modern ages battle music of their own', () => {
    for (const ambience of ['powder', 'modern']) {
      for (const phase of ['muster', 'battle']) {
        expect(content.has(MusicKind, `${phase}-${ambience}`), `${phase}-${ambience}`).toBe(true);
        expect(content.get(MusicKind, `${phase}-${ambience}`).cue).not.toBe(content.get(MusicKind, phase).cue);
      }
    }
  });

  it('never clips a single sound, and has no square-wave beeps', () => {
    for (const id of content.ids(CueKind)) {
      const cue = content.get(CueKind, id);
      const samples = renderCue(id, cue, rate);
      let peak = 0;
      for (const s of samples) peak = Math.max(peak, Math.abs(s));
      expect(peak, id).toBeLessThan(1);
      for (const layer of cue.synth) expect(layer.wave, id).not.toBe('square');
    }
  });
});
