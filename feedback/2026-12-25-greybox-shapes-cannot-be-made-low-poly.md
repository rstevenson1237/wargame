# Greybox shapes cannot be made low-poly

- Engine version: 0.3.0
- Game: wargame
- Date: 2026-12-25
- Node: v22.24.0
- Issue: https://github.com/rstevenson1237/display_engine/issues/52

## What happened

The game keeps the engine's greybox `shape` look on purpose, as its art style. Two limits get in the way of polishing it:

1. A `shape`'s round kinds have a fixed number of segments, so a tree crown, a stone or a face can only be a smooth
   ball. There is no field for a coarser, flat-shaded form.
2. A game cannot add its own form. Registering another loader for the engine's `geometry` asset kind throws, so new forms
   cannot reach the `shape` component.

A richer form then has to be built from several `shape` children. Each child is an entity with its own scene root, which
costs time every tick and frame. With 700 soldiers and a few hundred trees that is the main cost of the scene.

## What was expected

Either would do:

- a `detail` (segments) field and a flat-shading switch on `shape`, with an `icosahedron` kind; or
- a way for a game to register named geometry that `shape` can use, batched as the built-in kinds are. That would also let
  a game merge a whole crown into one form.

## How to see it

In a prefab, give a child `shape "sphere"` and look for a way to make it an eight-sided stone.

## Where the cause is

engine, the greybox `shape` component and its geometry loader.

## Work-around in this game

`src/page/facets.ts` has its own `facet` component, asset loader (`facet:`) and view, with `blob`, `spike`, `crown` and `fir`
forms, merged and batched.
