# procgenPlugin worker option rejects a DOM Worker

- Engine version: 0.1.0
- Game: wargame
- Date: 2026-12-18
- Node: v22.23.5

## What happened

The game adds its own generator (`battlefield`, in `src/sim/terrain.ts`), so it serves it from a worker of its own,
as `display-engine/procgen/serve` describes:

```ts
procgenPlugin({ worker: () => new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' }) });
```

Under strict TypeScript this does not compile:

```
error TS2322: Type '() => Worker' is not assignable to type '() => WorkerLike'.
  The types of 'onmessage' are incompatible between these types.
    Type '(this: Worker, ev: MessageEvent<any>) => any' is not assignable to type '(event: { data: GenReply; }) => void'.
```

`WorkerLike.onmessage` takes `{ data: GenReply }`, and a DOM `Worker`'s handler takes a full `MessageEvent`, so a
real worker is not a `WorkerLike` as far as TypeScript can tell.

## What was expected

The documented way to serve a game's own generators compiles as written: a DOM `Worker` is accepted by `worker`.

## How to see it

Pass `() => new Worker(...)` as `procgenPlugin`'s `worker` option in a game with `strict` on, and run `tsc`.

## Where the cause is

engine: the `WorkerLike` type in `display-engine/procgen` (the pool's worker interface). Typing `onmessage` as a
method taking a `MessageEvent`-compatible parameter, or widening `worker` to `() => WorkerLike | Worker`, would fix it.

## Work-around in this game

`src/main.ts` casts the worker: `new Worker(...) as unknown as WorkerLike`, with a comment that says why.
