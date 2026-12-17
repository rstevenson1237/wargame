# Wargame

A browser game on [display-engine](https://github.com/rstevenson1237/display_engine) 0.1.0.

Two armies of geometric blocks from any age, from hoplites to tanks, meet on a terrain map. Press Start, the blocks
break into men, and the battle plays out until one side breaks or time runs out. Then the results show each
regiment's kills, losses and accuracy.

## How to play

- **Muster.** Pick Blue or Red, choose a leader, then pick a regiment and click inside that side's zone to place it.
  Drag a block to move it; right-click to remove it. Each side has 1500 points and up to 10 regiments.
- **Leaders** give their aura and a doctrine: steady, aggressive, flanking, firepower or unbreakable.
- **Start battle.** Watch at 1x, 2x or 4x speed. WASD pans, Q/E turn, the wheel zooms.
- **Results.** Rematch with the same armies, start a new battle, or look over the field.

Both sides start with a random army: press Clear to build your own. Add `?map=ridge` to start on another map
(meadow, ridge, forest, valley).
The design is in `docs/PLAN.md`.

Needs Node 22.18 or later.

```bash
npm ci
npm run dev        # the game at http://localhost:5173 with content reload
```

| Command | What it does |
|---|---|
| `npm run dev` | Serves the game; saving a `.kdl` file updates the running game |
| `npm run build` | Builds the game into `dist/` |
| `npm run check` | Type checks under strict TypeScript |
| `npm test` | Plays the game in Node and checks it repeats |
| `npm run content:check` | Checks every KDL file and that the generated files are current |
| `npm run content:build` | Writes the generated content files |
| `npm run art:sync` | Runs artgen's export (when installed) and writes the generated art layer |
| `npm run feedback -- "<title>"` | Writes a report for the engine and prints the issue link |

Add `?debug=1` to the address for the frame budget and the replay panel.

## Publishing

`.github/workflows/deploy.yml` publishes the game from `main` to GitHub Pages once Settings > Pages > Source is set to
"GitHub Actions". `.github/workflows/ci.yml` runs the checks on every push and pull request.
