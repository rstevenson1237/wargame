# nav: the pure grid pathfinder can only be imported with Recast

- Engine version: 0.1.0; still so in 0.2.0
- Game: wargame
- Date: 2026-12-18
- Node: v22.23.5

## What happened

The battle needed a grid pathfinder in `src/sim/`: regiments route round buildings, deep water and cliffs, with a
different cost grid for foot, horse and guns. `display-engine/nav` has exactly that in `NavGrid` (A*, `lineOpen`,
`findPath`, `nearestOpen`) and `FlowField`, both plain arithmetic. But the only entry point is `display-engine/nav`,
whose index also exports `MeshNav` and `loadRecast`, so importing `NavGrid` pulls `@recast-navigation/core` and
`@recast-navigation/generators` (and their WebAssembly) into the page's bundle and the sim, though the game never uses
a navigation mesh.

## What was expected

A way to import the grid and flow field alone, for example a `display-engine/nav/grid` entry point (or a separate
`display-engine/nav/mesh` for the Recast half), so a game can use the pure pathfinders without Recast.

A smaller wish: `NavGrid.cost` is a `Uint8Array` of 1 to 9. A battle wants fractional costs (a marsh at 2.2, a slope
at 1.3); a `Float32Array` cost grid, or a scale, would let it use the engine's A* directly.

## How to see it

`import { NavGrid } from 'display-engine/nav'` in any sim file, then `npm run build`: the bundle contains Recast.

## Where the cause is

engine (`packages/engine/src/nav/index.ts` re-exports `mesh.ts` beside `grid.ts` and `flow.ts`).

## Work-around in this game

`src/sim/ground.ts` has its own small grid, A* with a search budget, and straight-line checks (`GroundMap`), with a
float cost grid per kind of mover. It would move to `NavGrid` if the grid could be imported alone and took float costs.
