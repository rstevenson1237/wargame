# artgen-mapgen terrain uses Math.sin/pow, so generated ground may differ between browsers

- Engine version: 0.1.0; still so in 0.2.0
- Game: wargame
- Date: 2026-12-18
- Node: v22.23.5

## What happened

The wargame's `battlefield` generator (src/sim/terrain.ts) now runs `generateMap` from artgen-mapgen 0.14.1, as the
engine's own `terrain-map` generator does, and the battle reads its heights and ground types in the sim. Inside
`artgen-mapgen/dist/map/generate.js` (and `geometry.js`, `shape.js`, `require.js`) the map is made with `Math.pow`,
`Math.hypot`, `Math.sin` and `Math.cos`, for example `generate.js` lines 57, 65, 130, 241 and 256.

The engine's rule for sim code is to use the `same*` helpers because these functions may round differently from one
JavaScript engine to another. A generated result therefore may not be the same in Firefox or Safari as in Node, and a
replay made in one could drift in the other once a soldier's height or ground type differs.

## What was expected

Generators the engine ships or depends on (`terrain-map`, and artgen-mapgen's `generateMap` under it) give the same
bytes in every browser and in Node, as the rest of the sim does, or the docs say that generated results are not
covered by the replay promise and should be carried in the replay bundle.

## How to see it

Read the lines above. Not yet seen to differ in practice: Node and Chromium share V8's math library, and this
environment has no Firefox or Safari to compare with.

## Where the cause is

artgen (maps): artgen-mapgen's terrain map generator. The engine's `terrain-map` generator has the same exposure.

## Work-around in this game

None needed in Chromium. The game's own code in src/sim/terrain.ts uses only `+ - * /` and `Math.sqrt`, which are
exact in every engine.
