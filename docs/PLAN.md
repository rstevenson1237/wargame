# Wargame: plan

A browser auto-battler in the spirit of classic tabletop wargames, on display-engine. Two players each field an army
of regiments, shown as coloured blocks on a terrain map. Pressing **Start battle** breaks each block into its
soldiers, which fight it out without orders until one side is destroyed or routs. A results screen shows the victor
and the stats.

## Goals

- **Quick to understand.** One screen to build and deploy, one button to start, one screen of results.
- **Equal parts fun and realistic.** Real mechanics: ranged fire with falloff, armour, cavalry charges, spears
  against horses, flanking, terrain (hills and woods), and above all **morale**: regiments break and run.
- **Anachronistic match-ups.** Hoplites against tanks, knights against riflemen. A points budget keeps it fair.
- **Leaders shape the army.** Each side picks one leader. The leader is a unit on the field with an aura that boosts
  nearby regiments in their own way. Losing the leader shakes the whole army.
- **Simple geometry.** Boxes, cylinders, cones and spheres. Small touches: banners, muzzle smoke, arrows in flight,
  soldiers that fall and stay down.

## How a game goes

1. **Muster.** Pick a map. Each side (Blue, Red) picks a leader and buys regiments from a points budget. Click the
   map inside your deployment zone to place a block; drag to move it; right-click to remove it. Either side can be
   filled with **Random army**, so one person can play against a random opponent.
2. **Battle.** Press **Start battle**. Blocks break into soldiers. Regiments pick targets, advance in formation,
   shoot, charge, take losses, test morale and rout. The camera pans (WASD), turns (Q/E) and zooms (wheel).
   Speed: 1x, 2x, 4x.
3. **Results.** Victor, battle length, and a table per regiment: men, survivors, kills, losses, shots, hits, outcome.
   **Rematch** keeps both armies; **New battle** goes back to Muster.

## Rules (all numbers live in KDL)

- **Unit types** (`content/units.kdl`, kind `unit-type`): men per regiment, formation, hit points, armour, melee
  damage, ranged damage, range, reload, accuracy, splash, speed, morale, cost, and tags: `cavalry`, `vehicle`,
  `anti-cavalry`, `armour-piercing`.
- **Leaders** (`content/leaders.kdl`, kind `leader`): an aura radius and bonuses to morale, melee, accuracy,
  reload and speed, and a doctrine for how their army fights (`aggressive`, `steady`, `flanking`).
- **Combat.** Ranged hit chance falls with distance and rises with height. Woods give cover. Damage minus armour,
  with a floor. Armour-piercing weapons ignore most armour. Cavalry gets a charge bonus on contact. Anti-cavalry
  units hit cavalry hard. Attacks from behind a regiment's facing do extra damage and hurt morale.
- **Morale.** Each regiment has morale. Losses, nearby routing friends, being flanked, and the leader falling lower
  it. A leader's aura and winning fights raise it. At zero the regiment routs and runs for its own edge of the map.
  A routing regiment near its leader can rally.
- **Victory.** A side loses when none of its regiments are still fighting. A time limit ends long battles on the
  strength that remains.

## Architecture

- **Engine modules used:** core, content, scene, render, input, ui, procgen (terrain and tree scatter), effects
  (smoke, dust, blasts). No physics: soldiers move on the terrain height map with simple steering.
- **Simulation** (`src/sim/`, deterministic, fixed ticks):
  - Components: `Regiment` (block and command), `Soldier`, `Shell` (projectile), `Fallen`.
  - Resource `Battle`: phase (`muster`, `battle`, `over`), leaders, winner, timer.
  - Commands: `deploy`, `move-regiment`, `remove-regiment`, `choose-leader`, `clear-army`, `begin`.
  - Systems: muster (commands to blocks) → begin (blocks to soldiers) → command (regiment targets and morale) →
    soldiers (move, fight) → shells (flight and hits) → victory.
- **Page** (`src/main.ts` and `src/ui/`): the strategy camera, a muster panel and a results screen in HTML over the
  canvas, a battle HUD (strength bars, timer, battle log), and mouse picking that turns clicks into commands.
- **Tests** (`src/play.test.ts`): a battle played in Node to a winner, rules checks (spears against cavalry, morale
  rout), and the determinism check.

## Build order

1. Plan, content kinds, unit and leader tables, one map. Blocks deploy by command. Tests.
2. Begin: blocks to soldiers. Movement, targeting, melee, ranged with projectiles, deaths. Victory. Tests.
3. Morale, rout, leaders and auras, flanking, terrain effects. Balance with headless battles.
4. Page: camera, muster panel, picking, start button, HUD, results screen.
5. Polish: banners, effects, more maps, random armies, speed control. Browser check with screenshots.

# Phase 2: grand battles

Larger fields and armies on the scale of Tours, Hastings, Waterloo or Gettysburg, and many more troop types.

Status: built. All five steps below are done and covered by `npm test`.

## Goals

- **Two scales of field.** The four skirmish maps stay as they are. Grand fields are about three times as wide and
  twice as deep, with three times the points and regiments, so a side fields 400 to 700 men.
- **Historic fields.** Tours (732), Hastings (1066), Waterloo (1815) and Gettysburg (1863), each with its ground
  shaped to the battle (ridges, hills, woods, farms and towns), plus one open grand plain. Each historic field has
  its two historic armies, loaded with one button and free to change. Any army can still fight on any field.
- **More troop types:** from about 10 to about 25, so each era has foot, shooters, horse and, later, guns:
  - Ancient: slingers, war elephants.
  - Medieval: huscarls, men-at-arms, crossbowmen, horse archers.
  - Napoleonic: grenadiers, light infantry, cuirassiers.
  - Rifle age (1860s): rifle-musket infantry, sharpshooters, cavalry troopers, rifled guns.
  - Modern: machine guns, mortars.
- **Mechanics the new troops need:**
  - Skirmishers keep their distance: they fall back from foot and horse that come close, and shoot as they go.
  - Loose order: shots at skirmishers miss more often.
  - Cover: farms and towns give strong cover and slow movement, like woods but more so.
  - Army break: on a grand field a side quits when it has lost most of its strength, so a battle need not end
    with the last regiment.

## Design

- **A `battlefield` record for each map** names the map, its blurb, its scale (the `rules` record it uses) and its
  camera. The sim learns the map from `LevelLoaded`, so every rule (budget, zones, size, time limit) is per map.
- **Field size** splits into `half` (across) and `depth` (along the line of battle) in the rules.
- **A `battlefield` terrain generator** in the game shapes the ground from ridges, hills and a gentle noise, and
  hands it to the engine's own terrain view and `heightAt`, so slopes and height bonuses work as before.
- **An `army` record** holds a historic order of battle: leader, side, and each regiment's type and place.
- **Muster panel:** era filter for the longer unit list, the field's blurb, a "Historic armies" button where the
  field has them, and a random army that fills the larger zone.
- **Camera and drawing:** a grand camera that zooms out further, a longer draw distance, and results that scroll.

## Build order

1. Per-field rules: `battlefield` kind, `half` and `depth`, rules chosen by the map loaded. Tests still green.
2. The terrain generator and cover (farms, walls, towns). The grand plain first, then the four historic fields.
3. New troop types, prefabs, skirmish and loose order, army break. Balance in headless battles.
4. Historic armies and the muster panel changes. Random armies for the larger zones.
5. Performance with 1,000+ soldiers, in Node and in the browser. Tests for a grand battle. Browser playthrough.
