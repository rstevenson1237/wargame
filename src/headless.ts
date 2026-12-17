// The game with no page: the same simulation plugins the page runs, for Node tests and for replaying a bundle the
// debug panel (`?debug=1`) downloads.

import { createSim, type HeadlessGame, type Sim } from 'display-engine/core';
import { loadLevel } from 'display-engine/content';
import { scenePlugin } from 'display-engine/scene';
import { procgenContent } from 'display-engine/procgen/gen';
import { effectsContent } from 'display-engine/effects/sim';
import { audioContent } from 'display-engine/audio';
import { content } from './content.gen.ts';
import { game } from './sim/game.ts';

/** The game seed the page uses. */
export const SEED = 1;

/** A sim with the page's simulation plugins and no level loaded. */
export function createGameSim(seed = SEED): Sim {
  return createSim({ content, plugins: [scenePlugin, procgenContent, effectsContent, audioContent, game], seed, tickRate: content.game.tickRate });
}

/** A sim with a map loaded: the start level unless `level` names another. */
export function headlessGame(level = content.game.startLevel!, seed = SEED): Sim {
  const sim = createGameSim(seed);
  loadLevel(sim.world, level);
  return sim;
}

export const HEADLESS: HeadlessGame = { id: 'wargame', seed: SEED, create: async () => createGameSim() };
