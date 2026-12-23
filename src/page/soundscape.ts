// The field's music follows the battle: the track of the latest age on the field, with its layers brought in as the
// fighting spreads, and the aftermath once it is over (src/sim/soundscape.ts reads which). It only listens: the world is
// never changed here, and a track that is already playing carries on.
import { type AudioPlugin } from 'display-engine/audio';
import { type ClientPlugin } from 'display-engine/render';
import { fieldIntensity, fieldMusic } from '../sim/soundscape.ts';

export function soundscape(audio: AudioPlugin): ClientPlugin {
  return {
    name: 'soundscape',
    requires: ['audio'],
    client(e) {
      let intensity: string | null = null;
      return {
        frameEnd() {
          if (e.level === '') { audio.music(null); return; }
          const next = fieldIntensity(e.world, intensity);
          if (next !== intensity) audio.intensity(intensity = next);
          audio.music(fieldMusic(e.world));
        },
      };
    },
  };
}
