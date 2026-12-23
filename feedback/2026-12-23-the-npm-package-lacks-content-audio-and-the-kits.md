# The npm package lacks content-audio and the kits content folders

- Engine version: 0.2.0 (0.1.0 too)
- Game: wargame
- Date: 2026-12-23
- Node: v22.24.0

## What happened

`display-engine-0.2.0.tgz` holds `content/` but none of `content-audio`, `content-kit-common`, `content-kit-fps`,
`content-kit-rts` and `content-kit-tps`. `AUDIO_CONTENT` and the `KIT_*_CONTENT` paths from `display-engine/content/node` then
name folders that do not exist. A missing layer is read as an empty one, so `content check` says nothing.

A game that lists `AUDIO_CONTENT` therefore gets no `calm`, `explore` and `fight` intensities, no starter echoes and no starter
cues, though the 0.2.0 changelog and the starter skill say that it does.

## What was expected

The released package holds the layers, and a listed layer whose folder is missing is a warning at least.

## How to see it

`tar tzf display-engine-0.2.0.tgz | grep content-` lists only two reference pages and `docs/content-reference.md`.

## Where the cause is

engine, `tools/release/pack.ts`: `files: ['dist', 'content', 'content-*', …]`. The folders are copied to the staging folder, but
npm 10.9.9 packs nothing from a folder matched by the pattern `content-*`. Tried in a small package: `content-*/**` packs them.

## Work-around in this game

`content/audio.kdl` has its own `intensity` records and its own `echo`. The game uses no kit and no starter cue.
