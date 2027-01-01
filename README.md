# Emberforge

A small side-scrolling action RPG engine with a browser editor. Plain HTML and JavaScript: no build step, no libraries, no image or audio files.

## Put it on GitHub Pages
1. Create a repository and upload everything in this folder (keep the folder structure).
2. In the repository: **Settings > Pages > Deploy from a branch**, pick `main` and `/ (root)`.
3. Play at `https://<you>.github.io/<repo>/` and edit at `.../editor.html`.

It also runs locally by opening `index.html` directly.

## Saves and speedruns
**Play** opens three save slots, each kept in the player's browser. **Speedrun** starts a temporary run with a timer
that never touches the slots. The clock stops when every boss placed in your levels has been beaten; only the best time is kept.

## Extras
- **Bound tiles:** on a level, choose **Select**, click or drag over tiles, tick **Is binded**, then click an enemy. They break when it dies.
- **One-time drops:** tick it on the enemy type, or give one placed enemy its own drop in the level editor.
- **Sprites:** import PNGs or sprite files, and export them, from the Sprites tab.

## Backgrounds, animation and cooldowns
- Each level's right panel has a **Background** section: sky colour and any number of sprite layers with parallax.
- Enemies can have an **Attack animation** sprite and their own frame rate.
- Give a tool a **Cooldown** on the Tools tab. It applies to dash, double jump, ground pound and the G-key tools.

## Making your game
1. Open `editor.html`. Changes autosave as a draft in your browser.
2. Press **Playtest** (or **T** over a map to start at the cursor).
3. Press **Export game.js**, replace `data/game.js` with it, and commit. That is publishing.

The draft lives only in that browser, so export often. **Import** reloads an exported file.
Anyone can open `editor.html` on your site, but their edits stay in their own browser.

## Controls
| Action | Keys | Gamepad |
|---|---|---|
| Move / aim | Arrows, WASD | D-pad, stick |
| Fall through a platform | Down, S | Down |
| Jump | Space, Z | A |
| Strike (down in air to pogo) | X, J | X |
| Dash | Shift, C | RB / RT |
| Heal (hold) | F, V | B |
| Swap weapon | Q, E | LB / Y |
| Talk, read, rest | Up | Up |
| Pause / mute | Esc / M | Start |

Touch devices get on-screen buttons.

## Editor tabs
- **Levels**: paint main and background tiles; place enemies, NPCs, signs, pickups, shrines, exits, spawn points.
- **Sprites**: pixel editor with animation frames.
- **Tiles, Enemies, Weapons, Tools, NPCs, Text**: add or tune entries.
- **Game**: title, start point, hero physics, palette.

**Linking rooms:** put a spawn point in the destination, then place an exit and choose that level and point.
Keep the arrival spawn a tile or two clear of the return exit.

## Code map
`js/engine.js` game logic · `js/main.js` loop and input · `js/common.js` sprites and font · `js/audio.js` sound · `js/editor-*.js` editor · `data/game.js` all content.

## Collectables and tools
- **Items tab:** make a collectable, then place it (Objects > pickup), drop it from enemies, sell it in a shop, or require it at a gate.
- **Tools tab:** combine up to two abilities with any stat bonuses.
- **Gadgets** (grapple, blink, bomb, shield): **G** uses, **R** switches. Gamepad: LT and Select.
- **Brand-new abilities:** write them in `js/custom.js`; they appear in the Tools tab.

## Bosses, farming and loot boxes
- **Boss messages:** set one per boss on the Enemies tab, or per placed boss on the Levels tab.
- **Coin farming:** repeat kills of the same enemy pay less, then recover over time. Tune it on the Game tab.
- **Loot boxes:** an item with the "Loot box" effect. Set prizes and weights on the Items tab, then sell it from an NPC.

## Bosses, roaming and layers
- **Bosses:** on the Enemies tab, set behaviour to `boss`, then build its attack list (20 to choose from). Each attack has its own settings and can be limited to a phase. Add new ones with `EF.bossAttack` (see `js/bosses.js`).
- **Roaming NPCs:** tick "Wanders around" on the NPCs tab.
- **Foreground:** a third layer on the Levels tab, drawn over characters. It never blocks movement.

## Keys and gates
Opening a locked gate uses up one key; a shard gate uses up its shards. Keys stack, so place or drop as many as you need.
Touching gate tiles of the same type count as one door. A tile option on the Tiles tab keeps the key or items instead.

## Custom enemies
Set an enemy's behaviour to `custom`, choose ground, flying or stationary, switch gravity on or off, pick a movement pattern and add attacks.
The attacks (in `js/attacks.js` and `js/bosses.js`) work for both custom enemies and bosses.

## Audio
Put files in `audio/music` and `audio/sfx`; each folder has a short note on naming.

## Updating from an earlier version
Replace everything except `data/game.js` (your content) and `js/custom.js` if you have edited it.
The new blocks, items and tools are added to your project automatically without overwriting anything.

Enemy behaviours (`walker`, `hopper`, `flyer`, `turret`, `charger`, `boss`) and live in `engine.js`. Abilities are in `js/abilities.js` and `js/custom.js`.

## Enemy hitboxes

Enemies and bosses are hit, and hurt on touch, across the pixels drawn in their sprite, at any sprite size. **Body width** and **Body height** on the Enemies tab only control how they stand on floors and bump into walls. To use the body as the hitbox too, set **Where it can be hit** to "Only the body size below".
