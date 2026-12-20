// The game's plugin: every component, command, event, kind and system it adds. content.config.ts, the headless sim
// and the page all list it. The systems run in this order each tick: muster commands, then the battle step.

import { type Plugin } from 'display-engine/core';
import {
  Battle, BattleBegun, BattleOver, Begin, ChooseLeader, ClearArmy, Deploy, Destroyed, Fallen, LeaderFell, MoveBlock,
  Rallied, Refused, Regiment, RemoveBlock, Routed, SetSpeed, Shell, Soldier, Woodland, Grounded, Obstacle, SetGoal,
  CaptainFell, GoalReached,
} from './components.ts';
import { ArmyList, Battlefield, Biome, Era, Goal, GroundType, Leader, Rules, UnitType } from './kinds.ts';
import { musterSystem } from './muster.ts';
import { BattleCache, battleSystem } from './battle.ts';
import { Battleground, BattlefieldGen } from './terrain.ts';
import { GroundCache } from './ground.ts';

export const game: Plugin = {
  name: 'game',
  requires: ['scene', 'effects', 'audio'],
  components: [Regiment, Soldier, Shell, Fallen, Woodland, Grounded, Obstacle, Battleground],
  resources: [Battle, BattleCache, GroundCache],
  commands: [Deploy, MoveBlock, RemoveBlock, ChooseLeader, ClearArmy, Begin, SetSpeed, SetGoal],
  events: [BattleBegun, Routed, Rallied, Destroyed, LeaderFell, BattleOver, Refused, CaptainFell, GoalReached],
  kinds: [UnitType, Leader, Rules, Battlefield, ArmyList, GroundType, Biome, Era, Goal],
  generators: [BattlefieldGen],
  systems: [musterSystem, battleSystem],
};
