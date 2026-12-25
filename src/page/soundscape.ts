// The field's music follows the battle: the track of the latest age on the field, with its layers brought in as the
// fighting spreads, and the aftermath once it is over (src/sim/soundscape.ts reads which). It only listens: the world is
// never changed here, and a track that is already playing carries on. The muster table's own sounds are here too: a button
// pressed, a block set down or moved, and an order refused.
import { type AudioPlugin } from 'display-engine/audio';
import { type ClientPlugin } from 'display-engine/render';
import { Refused, Regiment } from '../sim/components.ts';
import { fieldIntensity, fieldMusic, soundscapeOf } from '../sim/soundscape.ts';

export function soundscape(audio: AudioPlugin): ClientPlugin {
  return {
    name: 'soundscape',
    requires: ['audio'],
    client(e) {
      let intensity: string | null = null;
      let refused = false;
      /** Where every block stood last frame, so that one set down or moved is noticed. Undefined just after a map loads. */
      let stood: Map<number, string> | undefined;
      const play = (cue: string): void => { if (cue !== '') audio.play(cue); };
      const press = (ev: Event): void => {
        if (e.level !== '' && ev.target instanceof Element && ev.target.closest('button[class*="wg-"]') !== null) play(soundscapeOf(e.world).press);
      };
      document.addEventListener('click', press);
      const stop = e.sim.on(Refused, () => { refused = true; });
      const blocks = (): Map<number, string> => {
        const now = new Map<number, string>();
        for (const id of e.world.query(Regiment)) {
          const r = e.world.get(id, Regiment)!;
          if (r.status === 'block') now.set(id, `${r.deployX},${r.deployZ}`);
        }
        return now;
      };
      return {
        levelLoaded() { stood = undefined; },
        dispose() { document.removeEventListener('click', press); stop(); },
        frameEnd() {
          if (e.level === '') { audio.music(null); return; }
          const now = blocks();
          const before = stood;
          stood = now;
          if (refused) play(soundscapeOf(e.world).refuse);
          // One tap for a whole army set at once.
          else if (before !== undefined && [...now].some(([id, at]) => before.get(id) !== at)) play(soundscapeOf(e.world).place);
          refused = false;
          const next = fieldIntensity(e.world, intensity);
          if (next !== intensity) audio.intensity(intensity = next);
          audio.music(fieldMusic(e.world));
        },
      };
    },
  };
}
