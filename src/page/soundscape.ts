// The field's music follows the battle: content/audio.kdl has a music track for each phase of a battle, named after
// the phase (`muster`, `battle`, `over`), and this plays the one for the phase the battle is in. It only listens: the
// world is never changed here, and a track that is already playing carries on.
import { type AudioPlugin } from 'display-engine/audio';
import { type ClientPlugin } from 'display-engine/render';
import { Battle } from '../sim/components.ts';

export function soundscape(audio: AudioPlugin): ClientPlugin {
  return {
    name: 'soundscape',
    requires: ['audio'],
    client(e) {
      return {
        frameEnd() {
          audio.music(e.level === '' ? '' : e.world.resource(Battle).phase);
        },
      };
    },
  };
}
