# Music cues render on the main thread at first play, with no way to prepare them

- Engine version: 0.1.0
- Game: wargame
- Date: 2026-12-18
- Node: v22.23.5

## What happened

`display-engine/audio` renders a cue's samples (`renderCue`) synchronously in `bufferOf` the first time the cue is
played, and a music track is a cue looped. A 24-second ambience loop with a dozen layers takes about 130 ms to render
at 24 kHz (about 250 ms at the default 44.1 kHz) in Chromium. The wargame switches to its battle track when the
battle begins, so the frame that spawns the armies also renders the track: that frame went from about 256 ms to
about 385 ms.

There is no way to render a cue ahead of time: `AudioPlugin` has `play` and `music`, both of which also start it.

## What was expected

A way to prepare cues before they are needed, for example `audio.prepare(ids)` or a `preload` flag on `music` and
`cue` records that renders them when the level loads (or on idle time), so a track change never stalls a frame.
Rendering in a worker or with an `OfflineAudioContext` would also take it off the main thread.

## How to see it

Open the game with `?loop=manual&map=hastings&armies=random`, wait for `__engineTest.ready`, press Begin and time the
next `__engineTest.step(1)`. Then rename `music "battle"` in `content/audio.kdl` so it is not found, and time it again.

## Where the cause is

engine (`dist/audio/plugin.js`, `bufferOf`, called from `music`).

## Work-around in this game

`content/audio.kdl` sets `audio-settings "default" sample-rate=24000`, which halves the render time; all of the
game's sounds are muffled, so nothing is lost. The stall at the start of a battle remains, but it is short.

Seen at the same time, not worked round: `AUDIO_CONTENT` from `display-engine/content/node` names a
`content-audio` folder that the 0.1.0 package does not contain. `content check` does not complain, so it may be
harmless, but the layer is empty.
