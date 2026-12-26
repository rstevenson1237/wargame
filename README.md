# Wargame

A browser game on [display-engine](https://github.com/rstevenson1237/display_engine) 0.4.0.

Two armies of geometric blocks from any age, from slingers and war elephants to machine guns and tanks, meet on a
terrain map. Press Start, the blocks
break into men, and the battle plays out until one side breaks or time runs out. Then the results show each
regiment's kills, losses and accuracy.

## How to play

- **Muster.** Pick Blue or Red, choose a leader, then pick a regiment and click inside that side's zone to place it.
  Drag a block to move it; right-click to remove it. Each side has 1500 points and up to 10 regiments on the small
  fields, and 4500 points and up to 30 regiments on the grand fields.
- **Troops.** 25 regiment types in six eras. The era chips above the list filter it (Ancient to Modern, or All).
- **Grand battles.** Plain, Tours, Hastings, Waterloo and Gettysburg are 300 m fields with hills, ridges, farms, walls
  and towns that give cover. The historic fields have a **Historic armies** button that sets up both sides as they
  stood. A grand battle ends when one army falls below a fifth of its starting strength, routs, or time runs out.
- **Leaders** give their aura and a doctrine: steady, aggressive, flanking, firepower or unbreakable.
- **Captains.** Every regiment has a captain, marked by a small pennon. Click a block at the muster to give its captain
  a goal, then click the field for its point: **Hold** that ground, **Strike** the enemy nearest it, or **Go round by**
  it and then attack. Lines show each goal. If the captain falls, the goal is lost and the regiment is shaken. Inside its
  leader's aura it then fights the army's way; anywhere else it stands and fights only what comes close.
- **Defence.** A regiment that holds takes less harm from the front, much less on high ground, in woods or behind a wall,
  and helps neighbours under attack. Go round it: the side is weaker and the rear has no protection. Shooters holding on
  their commander's plan step out to find a view when they see nobody; ground you tell them to hold, they keep to.
- **Start battle.** Watch at 1x, 2x or 4x speed. WASD pans, Q/E turn, the wheel zooms.
- **Results.** Rematch with the same armies, start a new battle, or look over the field.

Both sides start with a random army: press Clear to build your own. Add `?map=ridge` to start on another map
(meadow, ridge, forest, valley, crossing, dunes, pass, fen, frost, plain, desert, tours, hastings, waterloo, gettysburg). Historic fields open with their
historic armies; add `&armies=random` for random ones.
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
| `npm run review -- <file>` | Saves the answers copied from a published review page (`npm run dev` has the page at `/review/`) |
| `npm run contract -- list` | Lists the engine's contracts and the ones this game follows; `add <name>` takes one |
| `npm run feedback -- "<title>"` | Writes a report for the engine and prints the issue link |

Add `?debug=1` to the address for the frame budget and the replay panel.

## Sound

Every sound and tune is generated from numbers in `content/audio.kdl` while a map loads; there are no audio files. The
music's layers follow the fighting. `npm run dev` serves a review page at `/review/`, where you play each sound and tune
and approve it or leave a note. The published site has it too, at `review/`: copy the lines it gives you into a file and run
`npm run review -- <file>`.

## Publishing

`.github/workflows/deploy.yml` publishes the game from `main` to GitHub Pages once Settings > Pages > Source is set to
"GitHub Actions". `.github/workflows/ci.yml` runs the checks on every push and pull request.
