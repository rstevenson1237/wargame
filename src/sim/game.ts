// The game's plugin: every component, command, event, kind and system it adds. content.config.ts, the headless sim
// and the page all list it. The systems run in this order each tick: muster commands, the battle step, then the
// field's sounds.

import { type Plugin } from 'display-engine/core';
import {
  Battle, BattleBegun, BattleOver, Begin, ChooseLeader, ClearArmy, Deploy, Destroyed, Fallen, LeaderFell, MoveBlock,
  Rallied, Refused, Regiment, RemoveBlock, Routed, SetSpeed, Shell, Soldier, Woodland, Grounded, Obstacle, SetGoal, Din, Facet, Growth, Tread,
  CaptainFell, CaptainPromoted, GeneralAdvance, GoalReached, OrdersGiven,
} from './components.ts';
import { ArmyList, Battlefield, Biome, BugReport, Era, Figure, Goal, GroundType, Leader, NamePool, Rules, Soundscape, Trait, UnitType } from './kinds.ts';
import { CommandCache } from './command.ts';
import { musterSystem } from './muster.ts';
import { BattleCache, battleSystem } from './battle.ts';
import { Battleground, BattlefieldGen } from './terrain.ts';
import { GroundCache } from './ground.ts';
import { soundscapeSystem } from './soundscape.ts';

export const game: Plugin = {
  name: 'game',
  requires: ['scene', 'effects', 'audio'],
  components: [Regiment, Soldier, Shell, Fallen, Woodland, Grounded, Obstacle, Battleground, Din, Facet, Growth, Tread],
  resources: [Battle, BattleCache, GroundCache, CommandCache],
  commands: [Deploy, MoveBlock, RemoveBlock, ChooseLeader, ClearArmy, Begin, SetSpeed, SetGoal],
  events: [BattleBegun, Routed, Rallied, Destroyed, LeaderFell, BattleOver, Refused, CaptainFell, GoalReached,
    CaptainPromoted, OrdersGiven, GeneralAdvance],
  kinds: [UnitType, Figure, Leader, Rules, Battlefield, ArmyList, GroundType, Biome, Era, Goal, Trait, NamePool, BugReport, Soundscape],
  generators: [BattlefieldGen],
  systems: [musterSystem, battleSystem, soundscapeSystem],
};
