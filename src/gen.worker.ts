// The generation worker: the engine's own generators and the game's battlefield ground, made off the main thread.

import { serveGenerators } from 'display-engine/procgen/serve';
import { ENGINE_GENERATORS } from 'display-engine/procgen/gen';
import { BattlefieldGen } from './sim/terrain.ts';

serveGenerators([...ENGINE_GENERATORS, BattlefieldGen]);
