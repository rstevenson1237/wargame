# Content reference: Wargame

Generated from the registered schemas by `npm run content:build`. Do not edit it by hand.
How nodes are read is in [the data contract](https://github.com/rstevenson1237/display_engine/blob/main/docs/design/E1-E2-data-contract.md) section 5.2: one value is a property,
more than one value is a child node, and fields listed as arguments may be written as arguments in order.
Files use metres, seconds and degrees.

## Kinds

### `prefab`

Written `prefab "<id>"`.

A body of component nodes, plus `use "a" "b"`, `without "<component>"` and `child "<name>" { … }` (data contract 5.3).

### `level`

Written `level "<id>"`.

A body of settings blocks, `generate`, `spawn` and `on` rules (data contract 5.4 and 5.5).

### `language`

Written `language "<id>"`.

A body of `text "<id>" "<text>"` nodes. `{name}` in a text is filled by the caller (data contract 5.9).

### `game`

`game` has no id, and there is one. Without a `game` record every field takes its default.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `title` | text | "Untitled" | config | property |
| `start-level` | the id of a level or #null | #null | config | property |
| `tick-rate` | a whole number | 60 | config | property |
| `language` | text | "en" | config | property |
| `kits` | a list of text | (empty) | config | child node |
| `profile` | one of "smooth", "pixel" | "smooth" | config | property |
| `theme` | the id of a theme | "" | config | property |

### `theme`

Written `theme "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `background` | a colour written "#rrggbb" | "#0b0d14" | config | property |
| `panel` | a colour written "#rrggbb" | "#161a26" | config | property |
| `text` | a colour written "#rrggbb" | "#e8ecf4" | config | property |
| `muted` | a colour written "#rrggbb" | "#aab3c5" | config | property |
| `accent` | a colour written "#rrggbb" | "#f0b84a" | config | property |
| `accent-text` | a colour written "#rrggbb" | "#14110a" | config | property |
| `focus` | a colour written "#rrggbb" | "#7fd1ff" | config | property |
| `font` | text | "system-ui, sans-serif" | config | property |
| `size` | a number | 16 | config | property |
| `radius` | a number | 6 | config | property |
| `line` | a colour written "#rrggbb" | "#1a1420" | config | property |
| `colors` | a list of a child node | (empty) | config | one `color` child node per item |
| `color › name` | text | "" | config | property, or argument 1 |
| `color › value` | a colour written "#rrggbb" | "#ffffff" | config | property, or argument 2 |
| `shade` | a child node | (see fields) | config | child node |
| `shade › shadow` | a colour written "#rrggbb" | "#1a1a40" | config | property |
| `shade › highlight` | a colour written "#rrggbb" | "#fff4d0" | config | property |
| `shade › shadow-pull` | a number | 0.35 | config | property |
| `shade › highlight-pull` | a number | 0.25 | config | property |
| `shade › contrast` | a number | 1 | config | property |
| `shade › saturation` | a number | 1 | config | property |
| `light` | a child node or #null | #null | config | child node |
| `sound` | a child node or #null | #null | config | child node |

### `model`

Written `model "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `file` | text | "" | config | property |
| `rigged` | #true or #false | #false | config | property |
| `height` | a number | 1 | config | property |
| `bounds` | a child node | (see fields) | config | child node |
| `bounds › min` | 3 numbers | -0.5 0 -0.5 | config | child node |
| `bounds › max` | 3 numbers | 0.5 1 0.5 | config | child node |
| `clips` | a list of a child node | (empty) | config | one `clip` child node per item |
| `clip › state` | text | "" | config | property, or argument 1 |
| `clip › duration` | a number | 1 | config | property |
| `clip › loop` | #true or #false | #true | config | property |
| `lods` | a list of a number | (empty) | config | child node |
| `variants` | a whole number | 0 | config | property |

### `sprite`

Written `sprite "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `pack` | the id of a pack | "" | config | property |
| `kind` | text | "" | config | property |
| `states` | a list of text | (empty) | config | child node |
| `facings` | a whole number | 1 | config | property |
| `size` | 2 numbers | 32 32 | config | child node |
| `anchor` | 2 numbers | 16 32 | config | child node |

### `pack`

Written `pack "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `pixels-per-metre` | a number | 32 | config | property |
| `normals` | #true or #false | #false | config | property |

### `display`

Written `display "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `internal-height` | a whole number | 0 | config | property |
| `max-pixel-ratio` | a number | 2 | config | property |
| `antialias` | #true or #false | #false | config | property |

### `quality`

Written `quality "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `resolution-scale` | a number | 1 | config | property |
| `shadow-map-size` | a whole number | 1024 | config | property |
| `draw-distance` | a number | 80 | config | property |
| `local-shadows` | a whole number | 2 | config | property |
| `local-shadow-size` | a whole number | 256 | config | property |
| `shadow-distance` | a number | 30 | config | property |
| `local-shadow-every` | a whole number | 1 | config | property |

### `render-settings`

Written `render-settings "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `quality` | the id of a quality | "medium" | config | property |
| `snap-distance` | a number | 2 | config | property |

### `palette`

Written `palette "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `keys` | a list of a colour written "#rrggbb" | (empty) | config | one `key` child node per item |
| `rows` | a list of a child node | (empty) | config | one `row` child node per item |
| `row › name` | text | "" | config | property, or argument 1 |
| `row › colors` | a list of a colour written "#rrggbb" | (empty) | config | child node, or argument 2 |

### `budget`

Written `budget "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `calls` | a whole number | 400 | config | property |
| `triangles` | a whole number | 500000 | config | property |
| `textures` | a whole number | 64 | config | property |
| `tick-ms` | a number | 8 | config | property |
| `frame-ms` | a number | 16.7 | config | property |

### `brief`

Written `brief "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `of` | one of "model", "sprite", "picture", "sound", "tune" | "model" | config | property |
| `asset` | text | "" | config | property |
| `reads` | text | "" | config | property |
| `height` | a number | 0 | config | property |
| `pixels` | a whole number | 0 | config | property |
| `states` | a list of text | (empty) | config | child node |
| `triangles` | a whole number | 0 | config | property |
| `sockets` | a list of text | (empty) | config | child node |
| `facings` | a whole number | 0 | config | property |
| `level` | the id of a level | "" | config | property |

### `shape-form`

Written `shape-form "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `size` | 3 numbers | 1 1 1 | config | child node |
| `parts` | a list of a child node | (empty) | config | one `part` child node per item |
| `part › kind` | one of "box", "sphere", "capsule", "cylinder", "cone", "plane", "icosahedron" | "box" | config | property, or argument 1 |
| `part › at` | 3 numbers | 0 0 0 | config | child node |
| `part › turn` | 3 angles in degrees | 0 0 0 | config | child node |
| `part › size` | 3 numbers | 1 1 1 | config | child node |
| `part › color` | a colour written "#rrggbb" or #null | #null | config | property |
| `part › detail` | a whole number | 0 | config | property |

### `first-person-camera`

Written `first-person-camera "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fov` | a number | 70 | config | property |
| `near` | a number | 0.05 | config | property |
| `view-height` | a number | 0 | config | property |
| `yaw` | an angle in degrees | 0 | config | property |
| `look` | the id of a axis2 | "" | config | property |
| `move` | the id of a axis2 | "" | config | property |
| `zoom` | the id of a axis | "" | config | property |
| `turn` | the id of a axis | "" | config | property |
| `look-speed` | an angle in degrees | 0.2 | config | property |
| `turn-rate` | an angle in degrees | 120 | config | property |
| `zoom-step` | a number | 1 | config | property |
| `eye-height` | a number | 1.6 | config | property |
| `pitch-min` | an angle in degrees | -85 | config | property |
| `pitch-max` | an angle in degrees | 85 | config | property |

### `third-person-camera`

Written `third-person-camera "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fov` | a number | 70 | config | property |
| `near` | a number | 0.05 | config | property |
| `view-height` | a number | 0 | config | property |
| `yaw` | an angle in degrees | 0 | config | property |
| `look` | the id of a axis2 | "" | config | property |
| `move` | the id of a axis2 | "" | config | property |
| `zoom` | the id of a axis | "" | config | property |
| `turn` | the id of a axis | "" | config | property |
| `look-speed` | an angle in degrees | 0.2 | config | property |
| `turn-rate` | an angle in degrees | 120 | config | property |
| `zoom-step` | a number | 1 | config | property |
| `height` | a number | 1.5 | config | property |
| `distance` | a number | 4 | config | property |
| `min-distance` | a number | 1.5 | config | property |
| `max-distance` | a number | 8 | config | property |
| `shoulder` | a number | 0 | config | property |
| `pitch` | an angle in degrees | 15 | config | property |
| `pitch-min` | an angle in degrees | -30 | config | property |
| `pitch-max` | an angle in degrees | 70 | config | property |
| `lag` | a number | 0 | config | property |
| `probe-radius` | a number | 0.2 | config | property |
| `probe-return` | a number | 0.3 | config | property |
| `lock-ease` | a number | 0.12 | config | property |

### `strategy-camera`

Written `strategy-camera "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fov` | a number | 50 | config | property |
| `near` | a number | 0.05 | config | property |
| `view-height` | a number | 0 | config | property |
| `yaw` | an angle in degrees | 0 | config | property |
| `look` | the id of a axis2 | "" | config | property |
| `move` | the id of a axis2 | "" | config | property |
| `zoom` | the id of a axis | "" | config | property |
| `turn` | the id of a axis | "" | config | property |
| `look-speed` | an angle in degrees | 0.2 | config | property |
| `turn-rate` | an angle in degrees | 120 | config | property |
| `zoom-step` | a number | 1 | config | property |
| `distance` | a number | 20 | config | property |
| `min-distance` | a number | 8 | config | property |
| `max-distance` | a number | 50 | config | property |
| `pitch` | an angle in degrees | 55 | config | property |
| `pan-speed` | a number | 1 | config | property |
| `bounds-min` | 2 numbers | 0 0 | config | child node |
| `bounds-max` | 2 numbers | 0 0 | config | child node |

### `top-down-camera`

Written `top-down-camera "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fov` | a number | 70 | config | property |
| `near` | a number | 0.05 | config | property |
| `view-height` | a number | 0 | config | property |
| `yaw` | an angle in degrees | 0 | config | property |
| `look` | the id of a axis2 | "" | config | property |
| `move` | the id of a axis2 | "" | config | property |
| `zoom` | the id of a axis | "" | config | property |
| `turn` | the id of a axis | "" | config | property |
| `look-speed` | an angle in degrees | 0.2 | config | property |
| `turn-rate` | an angle in degrees | 120 | config | property |
| `zoom-step` | a number | 1 | config | property |
| `height` | a number | 15 | config | property |
| `pan-speed` | a number | 1 | config | property |

### `isometric-camera`

Written `isometric-camera "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fov` | a number | 70 | config | property |
| `near` | a number | 0.05 | config | property |
| `view-height` | a number | 0 | config | property |
| `yaw` | an angle in degrees | 45 | config | property |
| `look` | the id of a axis2 | "" | config | property |
| `move` | the id of a axis2 | "" | config | property |
| `zoom` | the id of a axis | "" | config | property |
| `turn` | the id of a axis | "" | config | property |
| `look-speed` | an angle in degrees | 0.2 | config | property |
| `turn-rate` | an angle in degrees | 120 | config | property |
| `zoom-step` | a number | 1 | config | property |
| `pitch` | an angle in degrees | 35.264 | config | property |
| `distance` | a number | 30 | config | property |
| `pan-speed` | a number | 1 | config | property |

### `free-camera`

Written `free-camera "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fov` | a number | 70 | config | property |
| `near` | a number | 0.05 | config | property |
| `view-height` | a number | 0 | config | property |
| `yaw` | an angle in degrees | 0 | config | property |
| `look` | the id of a axis2 | "" | config | property |
| `move` | the id of a axis2 | "" | config | property |
| `zoom` | the id of a axis | "" | config | property |
| `turn` | the id of a axis | "" | config | property |
| `look-speed` | an angle in degrees | 0.2 | config | property |
| `turn-rate` | an angle in degrees | 120 | config | property |
| `zoom-step` | a number | 1 | config | property |
| `speed` | a number | 6 | config | property |
| `start` | 3 numbers | 0 2 5 | config | child node |
| `pitch` | an angle in degrees | 0 | config | property |
| `pitch-min` | an angle in degrees | -89 | config | property |
| `pitch-max` | an angle in degrees | 89 | config | property |

### `camera-settings`

Written `camera-settings "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `blend` | a number | 0.5 | config | property |
| `shake-angle` | an angle in degrees | 4 | config | property |
| `shake-offset` | a number | 0.08 | config | property |
| `shake-frequency` | a number | 12 | config | property |
| `shake-decay` | a number | 1.5 | config | property |

### `camera-shake`

Written `camera-shake "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `trauma` | a number | 0.4 | config | property |

### `kit`

Written `kit "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `cell` | a number | 2 | config | property |
| `height` | a number | 3 | config | property |
| `wall` | a number | 0.4 | config | property |
| `floor` | a number | 0.2 | config | property |
| `door-width` | a number | 1 | config | property |
| `door-height` | a number | 2.1 | config | property |
| `double-width` | a number | 0 | config | property |
| `door-hinge` | a number | 0 | config | property |
| `model` | the id of a model | "" | config | property |
| `pieces` | a list of text | ["floor","wall","post","doorway","door","arch","ceiling"] | config | child node |
| `colors` | a child node | (see fields) | config | child node |
| `colors › floor` | a colour written "#rrggbb" | "#6d6a64" | config | property |
| `colors › wall` | a colour written "#rrggbb" | "#4a4640" | config | property |
| `colors › door` | a colour written "#rrggbb" | "#5a3d24" | config | property |

### `input-context`

Written `input-context "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `active` | #true or #false | #false | config | property |
| `blocks` | #true or #false | #false | config | property |
| `pointer-lock` | #true or #false | #false | config | property |

### `action`

Written `action "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `context` | the id of a input-context | "play" | config | property |
| `keys` | a list of one of "Space", "KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP", "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX", "KeyY", "KeyZ", "Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Enter", "Escape", "Tab", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock", "Backquote", "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Comma", "Period", "Slash", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9", "NumpadAdd", "NumpadSubtract", "NumpadMultiply", "NumpadDivide", "NumpadDecimal", "NumpadEnter", "Mouse0", "Mouse1", "Mouse2" | (empty) | config | child node |
| `pad` | a list of one of "A", "B", "X", "Y", "LeftBumper", "RightBumper", "LeftTrigger", "RightTrigger", "Select", "Start", "LeftStickPress", "RightStickPress", "DPadUp", "DPadDown", "DPadLeft", "DPadRight", "Home" | (empty) | config | child node |

### `axis`

Written `axis "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `context` | the id of a input-context | "play" | config | property |
| `keys` | a list of one of "Space", "KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP", "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX", "KeyY", "KeyZ", "Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Enter", "Escape", "Tab", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock", "Backquote", "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Comma", "Period", "Slash", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9", "NumpadAdd", "NumpadSubtract", "NumpadMultiply", "NumpadDivide", "NumpadDecimal", "NumpadEnter", "Mouse0", "Mouse1", "Mouse2" | (empty) | config | child node |
| `pad` | a list of one of "LeftStickX", "LeftStickY", "RightStickX", "RightStickY", "LeftTrigger", "RightTrigger" | (empty) | config | child node |
| `mouse` | one of "none", "wheel", "x", "y" | "none" | config | property |
| `scale` | a number | 1 | config | property |
| `deadzone` | a number | 0.15 | config | property |

### `axis2`

Written `axis2 "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `context` | the id of a input-context | "play" | config | property |
| `keys` | a list of one of "Space", "KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP", "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX", "KeyY", "KeyZ", "Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Enter", "Escape", "Tab", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock", "Backquote", "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Comma", "Period", "Slash", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9", "NumpadAdd", "NumpadSubtract", "NumpadMultiply", "NumpadDivide", "NumpadDecimal", "NumpadEnter", "Mouse0", "Mouse1", "Mouse2" | (empty) | config | child node |
| `pad` | a list of one of "LeftStick", "RightStick", "DPad" | (empty) | config | child node |
| `mouse` | one of "none", "move" | "none" | config | property |
| `scale` | a number | 1 | config | property |
| `deadzone` | a number | 0.15 | config | property |

### `setting`

Written `setting "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `type` | one of "toggle", "range", "choice" | "toggle" | config | property |
| `value` | a number | 0 | config | property |
| `min` | a number | 0 | config | property |
| `max` | a number | 1 | config | property |
| `step` | a number | 0.1 | config | property |
| `choice` | text | "" | config | property |
| `options` | a list of a child node | (empty) | config | one `option` child node per item |
| `option › id` | text | "" | config | property, or argument 1 |
| `option › text` | the id of a text | "" | config | property |
| `text` | the id of a text | "" | config | property |
| `effect` | one of "none", "quality", "language", "interface-scale", "reduced-motion", "hold-toggle", "volume", "captions" | "none" | config | property |
| `actions` | a list of the id of a action | (empty) | config | child node |
| `bus` | text | "" | config | property |

### `screen`

Written `screen "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `layer` | one of "menu", "dialog" | "menu" | config | property |
| `title` | the id of a text | "" | config | property |
| `items` | a list of a child node | (empty) | config | one `item` child node per item |
| `item › type` | one of "button", "setting", "binding", "heading", "label", "bar" | "button" | config | property, or argument 1 |
| `item › text` | the id of a text | "" | config | property |
| `item › target` | text | "" | config | property |
| `item › do` | one of "none", "open", "back", "resume", "play", "restart", "menu", "reset-bindings", "reset-settings", "event", "save", "load" | "none" | config | property |
| `item › value` | text | "" | config | property |
| `item › anchor` | one of "top-left", "top", "top-right", "bottom-left", "bottom", "bottom-right", "center" | "top-left" | config | property |

### `hud`

Written `hud "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `items` | a list of a child node | (empty) | config | one `item` child node per item |
| `item › type` | one of "button", "setting", "binding", "heading", "label", "bar" | "button" | config | property, or argument 1 |
| `item › text` | the id of a text | "" | config | property |
| `item › target` | text | "" | config | property |
| `item › do` | one of "none", "open", "back", "resume", "play", "restart", "menu", "reset-bindings", "reset-settings", "event", "save", "load" | "none" | config | property |
| `item › value` | text | "" | config | property |
| `item › anchor` | one of "top-left", "top", "top-right", "bottom-left", "bottom", "bottom-right", "center" | "top-left" | config | property |

### `flow`

Written `flow "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `menu` | the id of a screen | "" | config | property |
| `pause` | the id of a screen | "" | config | property |
| `loading` | the id of a screen | "" | config | property |
| `hud` | the id of a hud | "" | config | property |
| `context` | the id of a input-context | "" | config | property |
| `pause-action` | the id of a action | "" | config | property |
| `back` | the id of a action | "" | config | property |
| `up` | the id of a action | "" | config | property |
| `down` | the id of a action | "" | config | property |
| `left` | the id of a action | "" | config | property |
| `right` | the id of a action | "" | config | property |
| `accept` | the id of a action | "" | config | property |
| `waiting` | the id of a text | "" | config | property |
| `play` | the id of a level | "" | config | property |
| `sound-move` | text | "" | config | property |
| `sound-accept` | text | "" | config | property |
| `sound-back` | text | "" | config | property |

### `particles`

Written `particles "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `count` | a whole number | 16 | config | property |
| `max` | a whole number | 1024 | config | property |
| `life` | a number | 0.6 | config | property |
| `life-spread` | a number | 0.25 | config | property |
| `speed` | a number | 3 | config | property |
| `speed-spread` | a number | 0.3 | config | property |
| `direction` | 3 numbers | 0 1 0 | config | child node |
| `spread` | an angle in degrees | 45 | config | property |
| `radius` | a number | 0 | config | property |
| `gravity` | a number | -9.8 | config | property |
| `size` | a number | 0.1 | config | property |
| `size-end` | a number | 0.02 | config | property |
| `color` | a colour written "#rrggbb" | "#ffffff" | config | property |
| `color-end` | a colour written "#rrggbb" | "#ffffff" | config | property |
| `opacity` | a number | 1 | config | property |
| `blend` | one of "add", "normal" | "add" | config | property |

### `effect`

Written `effect "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `particles` | the id of a particles | "" | config | property |
| `sprite` | the id of a sprite | "" | config | property |
| `anchor` | text | "" | config | property |
| `offset` | 3 numbers | 0 0 0 | config | child node |
| `loop` | #true or #false | #false | config | property |
| `every` | a number | 0 | config | property |
| `scale` | a number | 1 | config | property |

### `cue`

Written `cue "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `bus` | one of "effects", "music", "interface" | "effects" | config | property |
| `volume` | a number | 1 | config | property |
| `spatial` | #true or #false | #false | config | property |
| `near` | a number | 1 | config | property |
| `far` | a number | 30 | config | property |
| `voices` | a whole number | 4 | config | property |
| `caption` | the id of a text | "" | config | property |
| `synth` | a list of a child node | (empty) | config | one `synth` child node per item |
| `synth › wave` | one of "sine", "square", "triangle", "saw", "noise" | "sine" | config | property |
| `synth › pitch` | a number | 440 | config | property |
| `synth › slide` | a number | 0 | config | property |
| `synth › delay` | a number | 0 | config | property |
| `synth › attack` | a number | 0.01 | config | property |
| `synth › hold` | a number | 0 | config | property |
| `synth › decay` | a number | 0.2 | config | property |
| `synth › volume` | a number | 1 | config | property |
| `synth › cutoff` | a number | 0 | config | property |
| `synth › vibrato` | a number | 0 | config | property |
| `synth › vibrato-rate` | a number | 6 | config | property |
| `synth › repeat` | a whole number | 1 | config | property |
| `synth › gap` | a number | 0 | config | property |
| `sound` | the id of a sound | "" | config | property |
| `vary` | a child node | (see fields) | config | child node |
| `vary › pitch` | a number | 0 | config | property |
| `vary › volume` | a number | 0 | config | property |

### `music`

Written `music "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `cue` | the id of a cue | "" | config | property |
| `tune` | the id of a tune | "" | config | property |
| `file` | text | "" | config | property |
| `volume` | a number | 1 | config | property |
| `loop` | #true or #false | #true | config | property |
| `fade` | a number | 1.5 | config | property |

### `echo`

Written `echo "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `seconds` | a number | 1.5 | config | property |
| `delay` | a number | 0.02 | config | property |
| `level` | a number | 0.35 | config | property |
| `cutoff` | a number | 4000 | config | property |
| `fade` | a number | 0.5 | config | property |

### `audio-settings`

Written `audio-settings "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `voices` | a whole number | 24 | config | property |
| `loops` | a whole number | 8 | config | property |
| `sample-rate` | a whole number | 44100 | config | property |
| `caption-time` | a number | 2.5 | config | property |

### `sound`

Written `sound "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `style` | the id of a sound-style | "" | config | property |
| `variants` | a whole number | 1 | config | property |
| `loop` | a number | 0 | config | property |
| `level` | a number | -14 | config | property |
| `strike` | a list of a child node | (empty) | config | one `strike` child node per item |
| `strike › delay` | a number | 0 | config | property |
| `strike › gain` | a number | 1 | config | property |
| `strike › vary` | a number | 0.3 | config | property |
| `strike › material` | one of "metal", "wood", "stone", "glass", "bone", "ice", "cloth", "flesh", "dirt" or #null | #null | config | property, or argument 1 |
| `strike › size` | a number | 1 | config | property |
| `strike › pitch` | a number | 0 | config | property |
| `strike › force` | a number | 1 | config | property |
| `strike › damp` | a number | 1 | config | property |
| `scatter` | a list of a child node | (empty) | config | one `scatter` child node per item |
| `scatter › delay` | a number | 0 | config | property |
| `scatter › gain` | a number | 1 | config | property |
| `scatter › vary` | a number | 0.3 | config | property |
| `scatter › material` | one of "metal", "wood", "stone", "glass", "bone", "ice", "cloth", "flesh", "dirt" or #null | #null | config | property, or argument 1 |
| `scatter › count` | a whole number | 30 | config | property |
| `scatter › over` | a number | 0.3 | config | property |
| `scatter › size` | a number | 0.1 | config | property |
| `scatter › spread` | a number | 0.5 | config | property |
| `scatter › force` | a number | 0.5 | config | property |
| `scatter › fall` | a number | 0.5 | config | property |
| `scrape` | a list of a child node | (empty) | config | one `scrape` child node per item |
| `scrape › delay` | a number | 0 | config | property |
| `scrape › gain` | a number | 1 | config | property |
| `scrape › vary` | a number | 0.3 | config | property |
| `scrape › material` | one of "metal", "wood", "stone", "glass", "bone", "ice", "cloth", "flesh", "dirt" or #null | #null | config | property, or argument 1 |
| `scrape › length` | a number | 1 | config | property |
| `scrape › size` | a number | 0.4 | config | property |
| `scrape › rate` | a number | 40 | config | property |
| `scrape › peak` | a number | 110 | config | property |
| `scrape › force` | a number | 0.5 | config | property |
| `flow` | a list of a child node | (empty) | config | one `flow` child node per item |
| `flow › delay` | a number | 0 | config | property |
| `flow › gain` | a number | 1 | config | property |
| `flow › vary` | a number | 0.3 | config | property |
| `flow › length` | a number | 1 | config | property |
| `flow › low` | a number | 200 | config | property |
| `flow › high` | a number | 800 | config | property |
| `flow › sway` | a number | 0.5 | config | property |
| `flow › sway-rate` | a number | 0.3 | config | property |
| `flow › attack` | a number | 0.05 | config | property |
| `flow › decay` | a number | 0.3 | config | property |
| `tone` | a list of a child node | (empty) | config | one `tone` child node per item |
| `tone › delay` | a number | 0 | config | property |
| `tone › gain` | a number | 1 | config | property |
| `tone › vary` | a number | 0.3 | config | property |
| `tone › wave` | one of "sine", "square", "triangle", "saw", "noise" | "sine" | config | property |
| `tone › pitch` | a number | 440 | config | property |
| `tone › slide` | a number | 0 | config | property |
| `tone › attack` | a number | 0.01 | config | property |
| `tone › hold` | a number | 0 | config | property |
| `tone › decay` | a number | 0.2 | config | property |
| `tone › cutoff` | a number | 0 | config | property |
| `tone › vibrato` | a number | 0 | config | property |
| `tone › vibrato-rate` | a number | 6 | config | property |
| `tone › repeat` | a whole number | 1 | config | property |
| `tone › gap` | a number | 0 | config | property |

### `sound-style`

Written `sound-style "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `brightness` | a number | 0.5 | config | property |
| `roughness` | a number | 0.3 | config | property |
| `ring` | a number | 1 | config | property |
| `key` | text | "C" | config | property |
| `scale` | one of "major", "minor", "dorian", "phrygian", "lydian", "mixolydian", "harmonic-minor", "minor-pentatonic", "major-pentatonic" | "major" | config | property |
| `echo` | a number | 0.3 | config | property |

### `tune`

Written `tune "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `style` | the id of a sound-style | "" | config | property |
| `tempo` | a number | 90 | config | property |
| `beats` | a whole number | 4 | config | property |
| `bars` | a whole number | 8 | config | property |
| `chords` | text | "I" | config | property |
| `level` | a number | -18 | config | property |
| `layers` | a list of a child node | (empty) | config | one `layer` child node per item |
| `layer › id` | text | "" | config | property, or argument 1 |
| `layer › from` | the id of a intensity | "" | config | property |
| `layer › instrument` | one of "pad", "pluck", "bass", "bell", "lead", "drone", "drum", "shaker" or #null | #null | config | property |
| `layer › pattern` | text | "x" | config | property |
| `layer › notes` | text | "chord" | config | property |
| `layer › octave` | a whole number | 4 | config | property |
| `layer › gain` | a number | 1 | config | property |
| `layer › pan` | a number | 0 | config | property |

### `intensity`

Written `intensity "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `level` | a number | 0 | config | property |
| `fade` | a number | 1 | config | property |

### `unit-type`

Written `unit-type "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `name` | text | "" | config | property |
| `blurb` | text | "" | config | property |
| `era` | text | "" | config | property |
| `order` | a whole number | 0 | config | property |
| `prefab` | the id of a prefab | "" | config | property |
| `icon` | the id of a prefab | "" | config | property |
| `figure` | the id of a figure | "foot" | config | property |
| `men` | a whole number | 16 | config | property |
| `columns` | a whole number | 8 | config | property |
| `spacing` | a number | 1.2 | config | property |
| `radius` | a number | 0.35 | config | property |
| `hp` | a number | 10 | config | property |
| `armour` | a number | 0 | config | property |
| `melee` | a number | 2 | config | property |
| `reach` | a number | 1 | config | property |
| `swing` | a number | 1 | config | property |
| `ranged` | a number | 0 | config | property |
| `range` | a number | 0 | config | property |
| `min-range` | a number | 0 | config | property |
| `reload` | a number | 2 | config | property |
| `accuracy` | a number | 0.5 | config | property |
| `splash` | a number | 0 | config | property |
| `shot` | one of "none", "arrow", "bullet", "ball", "shell", "stone" | "none" | config | property |
| `shot-speed` | a number | 40 | config | property |
| `lobbed` | #true or #false | #false | config | property |
| `piercing` | a number | 0 | config | property |
| `anti-cavalry` | a number | 1 | config | property |
| `charge` | a number | 1 | config | property |
| `speed` | a number | 2 | config | property |
| `morale` | a number | 60 | config | property |
| `discipline` | a number | 0.5 | config | property |
| `fearsome` | a number | 0 | config | property |
| `cavalry` | #true or #false | #false | config | property |
| `vehicle` | #true or #false | #false | config | property |
| `skirmish` | #true or #false | #false | config | property |
| `dodge` | a number | 0 | config | property |
| `fire-effect` | text | "" | config | property |
| `impact-effect` | text | "" | config | property |
| `fire-sound` | the id of a cue | "" | config | property |
| `impact-sound` | the id of a cue | "" | config | property |
| `strike-sound` | the id of a cue | "" | config | property |
| `cry-sound` | the id of a cue | "" | config | property |
| `tread` | the id of a prefab | "" | config | property |
| `cost` | a whole number | 100 | config | property |

### `figure`

Written `figure "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `pace` | a number | 1.5 | config | property |
| `full` | a number | 2 | config | property |
| `bob` | a number | 0 | config | property |
| `roll` | an angle in degrees | 0 | config | property |
| `pitch` | an angle in degrees | 0 | config | property |
| `lean` | an angle in degrees | 0 | config | property |
| `blow` | a number | 0.4 | config | property |
| `lunge` | a number | 0 | config | property |
| `nod` | an angle in degrees | 0 | config | property |
| `fall` | a number | 0.5 | config | property |
| `dust` | a number | 0 | config | property |
| `dust-at` | a number | 3 | config | property |

### `leader`

Written `leader "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `name` | text | "" | config | property |
| `title` | text | "" | config | property |
| `blurb` | text | "" | config | property |
| `era` | text | "" | config | property |
| `order` | a whole number | 0 | config | property |
| `prefab` | the id of a prefab | "" | config | property |
| `retinue` | the id of a unit-type | "" | config | property |
| `aura` | a number | 20 | config | property |
| `loss` | a number | 25 | config | property |
| `morale` | a number | 8 | config | property |
| `rally` | a number | 1 | config | property |
| `traits` | a list of the id of a trait | (empty) | config | child node |
| `rolled` | #true or #false | #false | config | property |

### `rules`

Written `rules "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `budget` | a whole number | 1500 | config | property |
| `regiments` | a whole number | 10 | config | property |
| `half` | a number | 50 | config | property |
| `depth` | a number | 50 | config | property |
| `zone-front` | a number | 14 | config | property |
| `zone-back` | a number | 46 | config | property |
| `blue` | a colour written "#rrggbb" | "#2f6fd6" | config | property |
| `red` | a colour written "#rrggbb" | "#c8392b" | config | property |
| `time-limit` | a number | 300 | config | property |
| `break-at` | a number | 0 | config | property |
| `loss-shock` | a number | 140 | config | property |
| `rout-shock` | a number | 12 | config | property |
| `rout-radius` | a number | 22 | config | property |
| `recover` | a number | 1.5 | config | property |
| `flank` | a number | 1.25 | config | property |
| `rear` | a number | 1.6 | config | property |
| `rear-shock` | a number | 0.6 | config | property |
| `rally-at` | a number | 35 | config | property |
| `brace` | a number | 0.6 | config | property |
| `charge-shock` | a number | 1 | config | property |
| `run-up` | a number | 1.2 | config | property |
| `height-aim` | a number | 0.015 | config | property |
| `steady-wait` | a number | 35 | config | property |
| `engage` | a number | 9 | config | property |
| `slope-step` | a number | 1.5 | config | property |
| `cell` | a number | 2 | config | property |
| `cliff` | a number | 1.1 | config | property |
| `steep` | a number | 0.7 | config | property |
| `slope-cost` | a number | 2 | config | property |
| `ford-depth` | a number | 0.9 | config | property |
| `sight-height` | a number | 2.4 | config | property |
| `wood-sight` | a number | 10 | config | property |
| `eye` | a number | 1.6 | config | property |
| `eye-mounted` | a number | 2.4 | config | property |
| `mark` | a number | 1.2 | config | property |
| `wall-reach` | a number | 2.5 | config | property |
| `wall-melee` | a number | 0.7 | config | property |
| `height-range` | a number | 0.02 | config | property |
| `height-range-most` | a number | 0.3 | config | property |
| `blind-fire` | a number | 0.5 | config | property |
| `blind-wait` | a number | 3 | config | property |
| `sight-share` | a number | 0.4 | config | property |
| `uphill-charge` | a number | 1.5 | config | property |
| `settle` | a number | 3 | config | property |
| `keep-target` | a number | 0.8 | config | property |
| `replan` | a number | 1 | config | property |
| `post-height` | a number | 1 | config | property |
| `post-cover` | a number | 12 | config | property |
| `post-walk` | a number | 0.12 | config | property |
| `repost` | a number | 4 | config | property |
| `post-sight` | a number | 12 | config | property |
| `post-reach` | a number | 8 | config | property |
| `captain-hp` | a number | 2 | config | property |
| `captain-shock` | a number | 15 | config | property |
| `aimless-reach` | a number | 12 | config | property |
| `hold-guard` | a number | 0.8 | config | property |
| `hold-height` | a number | 0.05 | config | property |
| `hold-cover` | a number | 0.5 | config | property |
| `hold-least` | a number | 0.4 | config | property |
| `hold-flank` | a number | 0.5 | config | property |
| `hold-slope` | a number | 12 | config | property |
| `hold-near` | a number | 6 | config | property |
| `hold-post` | a number | 4 | config | property |
| `hold-look` | a number | 24 | config | property |
| `support` | a number | 26 | config | property |
| `support-horse` | a number | 1.6 | config | property |
| `arrive` | a number | 4 | config | property |
| `general-advance` | a number | 0.6 | config | property |

### `battlefield`

Written `battlefield "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `name` | text | "" | config | property |
| `blurb` | text | "" | config | property |
| `order` | a whole number | 0 | config | property |
| `rules` | the id of a rules | "default" | config | property |
| `camera` | text | "field" | config | property |

### `army`

Written `army "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `field` | the id of a battlefield | "" | config | property |
| `team` | a whole number | 0 | config | property |
| `name` | text | "" | config | property |
| `leader` | the id of a leader | "" | config | property |
| `leader-x` | a number | 0 | config | property |
| `leader-z` | a number | 0 | config | property |
| `regiments` | a list of a child node | (empty) | config | one `regiment` child node per item |
| `regiment › type` | the id of a unit-type | "" | config | property, or argument 1 |
| `regiment › x` | a number | 0 | config | property, or argument 2 |
| `regiment › z` | a number | 0 | config | property, or argument 3 |
| `regiment › goal` | text | "" | config | property |
| `regiment › gx` | a number | 0 | config | property |
| `regiment › gz` | a number | 0 | config | property |

### `ground`

Written `ground "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `name` | text | "" | config | property |
| `color` | a colour written "#rrggbb" | "#5e8a3a" | config | property |
| `slow` | a number | 1 | config | property |
| `cover` | a number | 1 | config | property |
| `horse` | a number | 1 | config | property |
| `wheels` | a number | 1 | config | property |
| `hides` | #true or #false | #false | config | property |
| `dress` | a list of a child node | (empty) | config | one `dress` child node per item |
| `dress › kind` | one of "blade", "stone", "flower" | "blade" | config | property, or argument 1 |
| `dress › density` | a number | 5 | config | property |
| `dress › width` | a number | 0.3 | config | property |
| `dress › height` | a number | 0.5 | config | property |
| `dress › shade` | a number | -0.06 | config | property |
| `dress › color` | a colour written "#rrggbb" or #null | #null | config | property |
| `dress › row` | a number | 0 | config | property |

### `biome`

Written `biome "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `shallow` | a colour written "#rrggbb" | "#4f8fa8" | config | property |
| `deep` | a colour written "#rrggbb" | "#1f4f73" | config | property |
| `clarity` | a number | 0.25 | config | property |
| `lift` | a number | 0.12 | config | property |
| `speckle` | a number | 0.06 | config | property |
| `patches` | a number | 0.05 | config | property |
| `woods` | one of "crown", "fir" | "crown" | config | property |
| `woods-color` | a colour written "#rrggbb" | "#44803a" | config | property |
| `dust` | text | "dust" | config | property |
| `tints` | a list of a child node | (empty) | config | one `tint` child node per item |
| `tint › ground` | text | "" | config | property, or argument 1 |
| `tint › color` | a colour written "#rrggbb" | "#5e8a3a" | config | property, or argument 2 |

### `era`

Written `era "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `order` | a whole number | 0 | config | property |
| `music` | the id of a music | "" | config | property |
| `din` | the id of a prefab | "" | config | property |

### `goal`

Written `goal "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `name` | text | "" | config | property |
| `blurb` | text | "" | config | property |
| `order` | a whole number | 0 | config | property |
| `does` | one of "hold", "strike", "flank" | "hold" | config | property |
| `reach` | a number | 18 | config | property |

### `trait`

Written `trait "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `name` | text | "" | config | property |
| `blurb` | text | "" | config | property |
| `order` | a whole number | 0 | config | property |
| `group` | one of "plan", "style", "presence", "army", "captains" | "plan" | config | property |
| `within` | one of "aura", "army" | "aura" | config | property |
| `applies` | one of "all", "foot", "horse", "guns", "armour", "shooters", "fighters", "mobile" | "all" | config | property |
| `morale` | a number | 0 | config | property |
| `rally` | a number | 0 | config | property |
| `accuracy` | a number | 0 | config | property |
| `discipline` | a number | 0 | config | property |
| `melee` | a number | 1 | config | property |
| `reload` | a number | 1 | config | property |
| `speed` | a number | 1 | config | property |
| `charge` | a number | 1 | config | property |
| `aura` | a number | 0 | config | property |
| `loss` | a number | 0 | config | property |
| `budget` | a number | 0 | config | property |
| `fear` | a number | 0 | config | property |
| `shock` | a number | 1 | config | property |
| `plan` | one of "none", "assault", "envelop", "concentrate", "broad-front", "defend", "oblique" | "none" | config | property |
| `doctrine` | one of "none", "steady", "aggressive", "flanking" | "none" | config | property |
| `pursuit` | #true or #false | #false | config | property |
| `lieutenants` | a whole number | 0 | config | property |
| `captain-shock` | a number | 1 | config | property |
| `steady-wait` | a number | 1 | config | property |

### `name-pool`

Written `name-pool "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `given` | a list of text | (empty) | config | child node |
| `family` | a list of text | (empty) | config | child node |
| `epithets` | a list of text | (empty) | config | child node |

### `bug-report`

Written `bug-report "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `issues` | text | "" | config | property |
| `labels` | text | "" | config | property |

### `soundscape`

Written `soundscape "<id>"`.

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `air` | the id of a prefab | "" | config | property |
| `begin` | the id of a cue | "" | config | property |
| `rout` | the id of a cue | "" | config | property |
| `victory` | the id of a cue | "" | config | property |
| `rally` | the id of a cue | "" | config | property |
| `advance` | the id of a cue | "" | config | property |
| `leader-fell` | the id of a cue | "" | config | property |
| `press` | the id of a cue | "" | config | property |
| `place` | the id of a cue | "" | config | property |
| `refuse` | the id of a cue | "" | config | property |
| `after` | the id of a music | "" | config | property |
| `fight-at` | a number | 0.25 | config | property |
| `fight-until` | a number | 0.12 | config | property |
| `cues` | a list of the id of a cue | (empty) | config | child node |

## Components

### `transform` (Transform)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `position` | 3 numbers | 0 0 0 | state | child node |
| `rotation` | 3 angles in degrees | 0 0 0 | state | child node |
| `scale` | 3 numbers | 1 1 1 | state | child node |

### `parent` (Parent)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `entity` | an entity's name | (none) | state | property, or argument 1 |

### `name` (Name)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `value` | text | "" | config | property, or argument 1 |

### `origin` (Origin)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `prefab` | the id of a prefab | "" | config | property |
| `spawn` | a whole number | -1 | config | property |
| `seed` | a whole number | 0 | config | property |

### `persist` (Persist)

No fields.

### `shape` (Shape)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `kind` | one of "box", "sphere", "capsule", "cylinder", "cone", "plane", "icosahedron" | "box" | config | property, or argument 1 |
| `size` | 3 numbers | 1 1 1 | config | child node |
| `detail` | a whole number | 0 | config | property |
| `shading` | one of "auto", "flat", "smooth" | "auto" | config | property |
| `form` | the id of a shape-form | "" | config | property |
| `color` | a colour written "#rrggbb" | "#a0a0a0" | config | property |
| `cast-shadow` | #true or #false | #true | config | property |
| `receive-shadow` | #true or #false | #true | config | property |
| `batch` | #true or #false | #false | config | property |

### `art-model` (ArtModel)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `model` | the id of a model | "" | config | property, or argument 1 |
| `scale` | a number | 1 | config | property |
| `bake` | one of "build", "load" | "build" | config | property |
| `vary` | #true or #false | #false | config | property |
| `params` | a list of a child node | (empty) | config | one `param` child node per item |
| `param › name` | text | "" | config | property, or argument 1 |
| `param › value` | a number | 0 | config | property, or argument 2 |
| `batch` | #true or #false | #false | config | property |
| `stand-in` | a number | 0 | config | property |
| `stand-in-size` | a whole number | 64 | config | property |

### `art-sprite` (ArtSprite)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `sprite` | the id of a sprite | "" | config | property, or argument 1 |
| `lit` | #true or #false | #false | config | property |
| `variant` | a whole number | 0 | config | property |

### `art-surface` (ArtSurface)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `tile` | the id of a sprite | "" | config | property, or argument 1 |
| `tile-size` | a number | 1 | config | property |

### `animator` (Animator)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `state` | text | "idle" | state | property |
| `since` | a whole number | 0 | state | property |
| `rate` | a number | 1 | state | property |

### `light` (Light)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `kind` | one of "point", "spot", "directional" | "point" | config | property, or argument 1 |
| `color` | a colour written "#rrggbb" | "#ffffff" | config | property |
| `intensity` | a number | 1 | config | property |
| `range` | a number | 0 | config | property |
| `decay` | a number | 2 | config | property |
| `angle` | an angle in degrees | 30 | config | property |
| `cast-shadow` | #true or #false | #false | config | property |

### `recolor` (Recolor)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `palette` | the id of a palette | "" | config | property, or argument 1 |
| `row` | text | "" | state | property |

### `hidden` (Hidden)

No fields.

### `terrain` (Terrain)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `key` | text | "" | config | property |
| `size` | a number | 64 | config | property |
| `cells` | a whole number | 64 | config | property |
| `low` | a colour written "#rrggbb" | "#4b6b3a" | config | property |
| `high` | a colour written "#rrggbb" | "#9a8f6a" | config | property |

### `dungeon-map` (DungeonMap)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `key` | text | "" | config | property |
| `cols` | a whole number | 40 | config | property |
| `rows` | a whole number | 30 | config | property |
| `cell` | a number | 2 | config | property |
| `wall-height` | a number | 3 | config | property |
| `floor` | a colour written "#rrggbb" | "#6d6a64" | config | property |
| `wall` | a colour written "#rrggbb" | "#3b3936" | config | property |
| `kit` | the id of a kit | "" | config | property |
| `seed` | a whole number | 0 | config | property |
| `ceiling` | #true or #false | #false | config | property |
| `nav-cell` | a number | 0.4 | config | property |

### `kit-piece` (KitPiece)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `kit` | the id of a kit | "" | config | property, or argument 1 |
| `piece` | text | "door" | config | property, or argument 2 |

### `ground` (Ground)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `key` | text | "" | config | property |
| `tiles` | a list of a child node | (empty) | config | one `tile` child node per item |
| `tile › class` | text | "" | config | property, or argument 1 |
| `tile › sprite` | text | "" | config | property |
| `tile › color` | a colour written "#rrggbb" or #null | #null | config | property |
| `outside` | a colour written "#rrggbb" | "#3a5e7a" | config | property |

### `effects` (Effects)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `on` | a list of a child node | (empty) | config | one `on` child node per item |
| `on › event` | text | "" | config | property, or argument 1 |
| `on › effect` | the id of a effect | "" | config | property, or argument 2 |
| `on › field` | text | "" | config | property |
| `on › at` | text | "" | config | property |
| `always` | a list of the id of a effect | (empty) | config | one `always` child node per item |

### `sound-on` (SoundOn)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `event` | text | "" | config | property, or argument 1 |
| `cue` | the id of a cue | "" | config | property |

### `sounds` (Sounds)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `on` | a list of a child node | (empty) | config | one `on` child node per item |
| `on › event` | text | "" | config | property, or argument 1 |
| `on › cue` | the id of a cue | "" | config | property, or argument 2 |
| `on › field` | text | "" | config | property |
| `on › at` | text | "" | config | property |
| `loop` | a list of the id of a cue | (empty) | config | one `loop` child node per item |

### `echo-zone` (EchoZone)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `echo` | the id of a echo | "" | config | property, or argument 1 |
| `size` | 3 numbers | 0 0 0 | config | child node |

### `regiment` (Regiment)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | state | property |
| `type` | text | "" | state | property |
| `leader` | text | "" | state | property |
| `status` | one of "block", "advancing", "holding", "engaged", "withdrawing", "routing", "destroyed" | "block" | state | property |
| `deploy-x` | a number | 0 | state | property |
| `deploy-z` | a number | 0 | state | property |
| `ax` | a number | 0 | state | property |
| `az` | a number | 0 | state | property |
| `facing` | a number | 0 | state | property |
| `cx` | a number | 0 | state | property |
| `cz` | a number | 0 | state | property |
| `men` | a whole number | 0 | state | property |
| `alive` | a whole number | 0 | state | property |
| `morale` | a number | 0 | state | property |
| `target` | an entity's name | (none) | state | property |
| `inspired` | #true or #false | #false | state | property |
| `rallied` | #true or #false | #false | state | property |
| `quiet` | a number | 0 | state | property |
| `kills` | a whole number | 0 | state | property |
| `losses` | a whole number | 0 | state | property |
| `fled` | a whole number | 0 | state | property |
| `shots` | a whole number | 0 | state | property |
| `hits` | a whole number | 0 | state | property |
| `damage` | a number | 0 | state | property |
| `broke-at` | a number | -1 | state | property |
| `wx` | a number | 0 | state | property |
| `wz` | a number | 0 | state | property |
| `replan` | a number | 0 | state | property |
| `px` | a number | 0 | state | property |
| `pz` | a number | 0 | state | property |
| `repost` | a number | 0 | state | property |
| `cried` | #true or #false | #false | state | property |
| `blind` | a number | 0 | state | property |
| `goal` | text | "" | state | property |
| `goal-x` | a number | 0 | state | property |
| `goal-z` | a number | 0 | state | property |
| `reached` | #true or #false | #false | state | property |
| `captain` | an entity's name | (none) | state | property |
| `pennon` | an entity's name | (none) | state | property |
| `lost` | #true or #false | #false | state | property |
| `heirs` | a whole number | 0 | state | property |
| `planned` | #true or #false | #false | state | property |

### `soldier` (Soldier)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | state | property |
| `type` | text | "" | state | property |
| `slot` | a whole number | 0 | state | property |
| `hp` | a number | 1 | state | property |
| `wait` | a number | 0 | state | property |
| `target` | an entity's name | (none) | state | property |
| `look` | a whole number | 0 | state | property |
| `run` | a number | 0 | state | property |
| `routing` | #true or #false | #false | state | property |
| `wx` | a number | 0 | state | property |
| `wz` | a number | 0 | state | property |
| `detour` | a number | 0 | state | property |

### `shell` (Shell)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | state | property |
| `type` | text | "" | state | property |
| `regiment` | an entity's name | (none) | state | property |
| `target` | an entity's name | (none) | state | property |
| `hit` | #true or #false | #false | state | property |
| `from-x` | a number | 0 | state | property |
| `from-y` | a number | 0 | state | property |
| `from-z` | a number | 0 | state | property |
| `to-x` | a number | 0 | state | property |
| `to-y` | a number | 0 | state | property |
| `to-z` | a number | 0 | state | property |
| `flown` | a number | 0 | state | property |
| `time` | a number | 1 | state | property |
| `arc` | a number | 0 | state | property |
| `bonus` | a number | 1 | state | property |

### `fallen` (Fallen)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | state | property |

### `woodland` (Woodland)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `radius` | a number | 8 | config | property |
| `cover` | a number | 0.55 | config | property |
| `slow` | a number | 0.6 | config | property |
| `hides` | #true or #false | #true | config | property |

### `grounded` (Grounded)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `sink` | a number | 0.3 | config | property |

### `obstacle` (Obstacle)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `cover` | a number | 0.5 | config | property |

### `battleground` (Battleground)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `key` | text | "" | config | property |
| `size` | a number | 340 | config | property |
| `cells` | a whole number | 170 | config | property |
| `biome` | text | "temperate" | config | property |

### `din` (Din)

No fields.

### `facet` (Facet)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `kind` | one of "blob", "spike", "crown", "fir" | "blob" | config | property, or argument 1 |
| `size` | 3 numbers | 1 1 1 | config | child node |
| `color` | a colour written "#rrggbb" | "#a0a0a0" | config | property |
| `cast-shadow` | #true or #false | #true | config | property |

### `growth` (Growth)

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `size` | a number | 0 | config | property |
| `lean` | a number | 0 | config | property |

### `tread` (Tread)

No fields.

## Level blocks

### `environment`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `background` | a colour written "#rrggbb" or #null | #null | config | property |
| `fog` | a child node or #null | #null | config | child node |
| `ambient` | a child node or #null | #null | config | child node |
| `sky` | a child node or #null | #null | config | child node |
| `sun` | a child node or #null | #null | config | child node |
| `theme` | #true or #false | #true | config | property |

## Generators

Written `generate "<name>" …` in a level. Phase E7 runs them.

### `terrain`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `seed` | a whole number or #null | #null | config | property |
| `size` | a number | 64 | config | property |
| `cells` | a whole number | 64 | config | property |
| `height` | a number | 6 | config | property |
| `feature` | a number | 24 | config | property |
| `octaves` | a whole number | 4 | config | property |
| `roughness` | a number | 0.5 | config | property |
| `flat` | a number | 0 | config | property |
| `at` | 3 numbers | 0 0 0 | config | child node |
| `colors` | a child node | (see fields) | config | child node |
| `colors › low` | a colour written "#rrggbb" | "#4b6b3a" | config | property |
| `colors › high` | a colour written "#rrggbb" | "#9a8f6a" | config | property |

### `scatter`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `seed` | a whole number or #null | #null | config | property |
| `prefab` | the id of a prefab | "" | config | property |
| `density` | a number | 1 | config | property |
| `spacing` | a number | 2 | config | property |
| `radius` | a number | 20 | config | property |
| `clear` | a number | 0 | config | property |
| `max-slope` | an angle in degrees | 90 | config | property |
| `at` | 3 numbers | 0 0 0 | config | child node |
| `turn` | #true or #false | #true | config | property |

### `dungeon`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `seed` | a whole number or #null | #null | config | property |
| `cols` | a whole number | 40 | config | property |
| `rows` | a whole number | 30 | config | property |
| `rooms` | a whole number | 8 | config | property |
| `min-size` | a whole number | 3 | config | property |
| `max-size` | a whole number | 8 | config | property |
| `caves` | a number | 0.15 | config | property |
| `round` | a number | 0.1 | config | property |
| `loops` | a number | 0.25 | config | property |
| `doors` | a number | 0.6 | config | property |
| `corridor-width` | a whole number | 1 | config | property |
| `spacing` | a whole number | 2 | config | property |
| `cell` | a number | 2 | config | property |
| `wall-height` | a number | 3 | config | property |
| `at` | 3 numbers | 0 0 0 | config | child node |
| `colors` | a child node | (see fields) | config | child node |
| `colors › floor` | a colour written "#rrggbb" | "#6d6a64" | config | property |
| `colors › wall` | a colour written "#rrggbb" | "#3b3936" | config | property |
| `map` | the path of a data file | (none) | config | property |
| `kit` | the id of a kit | "" | config | property |
| `door-prefab` | the id of a prefab | "kit-door" | config | property |
| `locked-prefab` | the id of a prefab | "kit-door-locked" | config | property |
| `ceiling` | #true or #false | #false | config | property |
| `nav-cell` | a number | 0.4 | config | property |
| `symbols` | a list of a child node | (empty) | config | one `symbol` child node per item |
| `symbol › kind` | text | "" | config | property, or argument 1 |
| `symbol › prefab` | the id of a prefab | "" | config | property |

### `terrain-map`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `map` | the path of a data file | (none) | config | property |
| `cell` | a number | 2 | config | property |
| `height` | a number | 10 | config | property |
| `detail` | a whole number | 1 | config | property |
| `at` | 3 numbers | 0 0 0 | config | child node |
| `outside` | a colour written "#rrggbb" | "#3a5e7a" | config | property |
| `tiles` | a list of a child node | (empty) | config | one `tile` child node per item |
| `tile › class` | text | "" | config | property, or argument 1 |
| `tile › sprite` | text | "" | config | property |
| `tile › color` | a colour written "#rrggbb" or #null | #null | config | property |

### `battlefield`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `seed` | a whole number or #null | #null | config | property |
| `size` | a number | 340 | config | property |
| `cells` | a whole number | 170 | config | property |
| `at` | 3 numbers | 0 0 0 | config | child node |
| `biome` | text | "temperate" | config | property |
| `height` | a number | 6 | config | property |
| `noise` | a number | 0.6 | config | property |
| `moisture` | a number | 0.5 | config | property |
| `roughness` | a number | 0.35 | config | property |
| `relief` | a number | 0.3 | config | property |
| `sea` | a number | 0 | config | property |
| `rivers` | a whole number | 0 | config | property |
| `simplify` | a number | 2 | config | property |
| `feature` | a number | 70 | config | property |
| `map-cell` | a number | 4 | config | property |
| `farmland` | a number | 0 | config | property |
| `plot` | a number | 26 | config | property |
| `depth` | a number | 2.2 | config | property |
| `shelf` | a number | 0.35 | config | property |
| `valley` | a number | 14 | config | property |
| `cliff` | a number | 0.9 | config | property |
| `swaps` | a list of a child node | (empty) | config | one `swap` child node per item |
| `swap › from` | one of "grass", "meadow", "field", "scrub", "forest", "marsh", "sand", "desert", "rock", "snow", "road", "ford", "water", "deep", "ice" | "grass" | config | property, or argument 1 |
| `swap › to` | one of "grass", "meadow", "field", "scrub", "forest", "marsh", "sand", "desert", "rock", "snow", "road", "ford", "water", "deep", "ice" | "grass" | config | property, or argument 2 |
| `hills` | a list of a child node | (empty) | config | one `hill` child node per item |
| `hill › x` | a number | 0 | config | property, or argument 1 |
| `hill › z` | a number | 0 | config | property, or argument 2 |
| `hill › radius` | a number | 30 | config | property |
| `hill › height` | a number | 8 | config | property |
| `hill › flat` | a number | 0 | config | property |
| `ridges` | a list of a child node | (empty) | config | one `ridge` child node per item |
| `ridge › x1` | a number | 0 | config | property, or argument 1 |
| `ridge › z1` | a number | 0 | config | property, or argument 2 |
| `ridge › x2` | a number | 0 | config | property, or argument 3 |
| `ridge › z2` | a number | 0 | config | property, or argument 4 |
| `ridge › width` | a number | 20 | config | property |
| `ridge › height` | a number | 6 | config | property |
| `ridge › flat` | a number | 0 | config | property |
| `paints` | a list of a child node | (empty) | config | one `paint` child node per item |
| `paint › ground` | one of "grass", "meadow", "field", "scrub", "forest", "marsh", "sand", "desert", "rock", "snow", "road", "ford", "water", "deep", "ice" | "grass" | config | property, or argument 1 |
| `paint › x` | a number | 0 | config | property, or argument 2 |
| `paint › z` | a number | 0 | config | property, or argument 3 |
| `paint › radius` | a number | 20 | config | property |
| `paint › depth` | a number | 0 | config | property |
| `streams` | a list of a child node | (empty) | config | one `river` child node per item |
| `river › width` | a number | 8 | config | property |
| `river › depth` | a number | 1.8 | config | property |
| `river › points` | a list of a child node | (empty) | config | one `point` child node per item |
| `point › x` | a number | 0 | config | property, or argument 1 |
| `point › z` | a number | 0 | config | property, or argument 2 |
| `fords` | a list of a child node | (empty) | config | one `ford` child node per item |
| `ford › x` | a number | 0 | config | property, or argument 1 |
| `ford › z` | a number | 0 | config | property, or argument 2 |
| `ford › radius` | a number | 8 | config | property |
| `ford › depth` | a number | 0.4 | config | property |
| `roads` | a list of a child node | (empty) | config | one `road` child node per item |
| `road › width` | a number | 4 | config | property |
| `road › points` | a list of a child node | (empty) | config | one `point` child node per item |
| `point › x` | a number | 0 | config | property, or argument 1 |
| `point › z` | a number | 0 | config | property, or argument 2 |

## Events

A rule `on "<event>"` may filter on any single-valued field. An entity field is compared with a level name.

### `level-loaded`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `level` | text | "" | config | property |
| `from` | text | "" | config | property |

### `effect-requested`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `effect` | text | "" | config | property |
| `entity` | an entity's name | (none) | state | property |
| `at` | 3 numbers | 0 0 0 | config | child node |

### `sound-requested`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `cue` | the id of a cue | "" | config | property |
| `entity` | an entity's name | (none) | state | property |

### `music-requested`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `track` | text | "" | config | property |
| `fade` | a number | -1 | config | property |

### `intensity-requested`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `intensity` | the id of a intensity | "" | config | property |
| `fade` | a number | -1 | config | property |

### `battle-begun`

No fields.

### `routed`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | config | property |
| `type` | text | "" | config | property |

### `rallied`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | config | property |
| `type` | text | "" | config | property |

### `destroyed`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | config | property |
| `type` | text | "" | config | property |

### `leader-fell`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | config | property |
| `leader` | text | "" | config | property |

### `battle-over`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `winner` | a whole number | -1 | config | property |
| `reason` | text | "" | config | property |

### `refused`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | config | property |
| `reason` | text | "" | config | property |

### `captain-fell`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | config | property |
| `type` | text | "" | config | property |
| `goal` | text | "" | config | property |

### `goal-reached`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | config | property |
| `type` | text | "" | config | property |
| `goal` | text | "" | config | property |

### `captain-promoted`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `regiment` | an entity's name | (none) | state | property |
| `team` | a whole number | 0 | config | property |
| `type` | text | "" | config | property |

### `orders-given`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | config | property |
| `plan` | text | "" | config | property |
| `count` | a whole number | 0 | config | property |

### `general-advance`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `team` | a whole number | 0 | config | property |

## Actions

Actions go in the body of an `on` rule. An entity is a level name, or `@field` for an entity field of the event.

### `spawn`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `prefab` | the id of a prefab | "" | config | property, or argument 1 |
| `name` | text or #null | #null | config | property |
| `count` | a whole number | 1 | config | property |
| `anchor` | text or #null | #null | config | property |
| `columns` | a whole number | 0 | config | property |
| `spacing` | a number | 0 | config | property |

### `despawn`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `entity` | an entity's name | (none) | state | property, or argument 1 |

### `set`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `entity` | an entity's name | (none) | state | property, or argument 1 |

### `add`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `entity` | an entity's name | (none) | state | property, or argument 1 |

### `remove`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `entity` | an entity's name | (none) | state | property, or argument 1 |
| `component` | text | "" | config | property, or argument 2 |

### `emit`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `event` | text | "" | config | property, or argument 1 |

### `after`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `seconds` | a number | 0 | config | property, or argument 1 |

### `enable`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `rule` | text | "" | config | property, or argument 1 |

### `disable`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `rule` | text | "" | config | property, or argument 1 |

### `load-level`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `level` | the id of a level | "" | config | property, or argument 1 |
| `at` | text | "" | config | property |

### `spawn-effect`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `effect` | the id of a effect | "" | config | property, or argument 1 |
| `entity` | an entity's name | (none) | state | property |
| `at` | 3 numbers | 0 0 0 | config | child node |

### `play-sound`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `cue` | the id of a cue | "" | config | property, or argument 1 |
| `entity` | an entity's name | (none) | state | property |

### `play-music`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `track` | the id of a music | "" | config | property, or argument 1 |
| `fade` | a number | -1 | config | property |

### `stop-music`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `fade` | a number | -1 | config | property |

### `music-intensity`

| Name | Type | Default | Kind | Written as |
|---|---|---|---|---|
| `intensity` | the id of a intensity | "" | config | property, or argument 1 |
| `fade` | a number | -1 | config | property |
