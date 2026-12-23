// What `npm run content:check`, `npm run art:sync` and the Vite plugin need: the content folders in layer order and
// every plugin whose components, kinds and actions the content may name.
import { AUDIO_CONTENT, defineContentConfig, ENGINE_CONTENT } from 'display-engine/content/node';
import { audioContent } from 'display-engine/audio';
import { scenePlugin } from 'display-engine/scene';
import { inputContent } from 'display-engine/input';
import { uiContent } from 'display-engine/ui';
import { procgenContent } from 'display-engine/procgen/gen';
import { effectsContent } from 'display-engine/effects/sim';
import { game } from './src/sim/game.ts';

export default defineContentConfig({
  title: 'Wargame',
  layers: [ENGINE_CONTENT, AUDIO_CONTENT, 'content', 'art.gen'],
  plugins: [scenePlugin, procgenContent, inputContent, uiContent, effectsContent, audioContent, game],
  // The page where a person hears and approves every sound, at listen/ on the published site too.
  listen: true,
  art: { exportDir: 'public/assets' },
});
