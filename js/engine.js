/* Emberforge engine: physics, player, combat, rooms, saving. Everything is data-driven. */
(function (EF) {
  'use strict';
  const T = EF.TILE, W = 320, H = 180;
  EF.VIEW_W = W; EF.VIEW_H = H;

  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));

  const GHOST_HZ = 20;

  class Game {
    constructor(data, canvas, options) {
      this.data = data;
      this.g = canvas.getContext('2d');
      this.g.imageSmoothingEnabled = false;
      this.opt = options || {};
      this.saveKey = 'emberforge.save.' + data.meta.title;
      this.tileByChar = {};
      for (const t of data.tiles) this.tileByChar[t.char] = t;
      this.input = { held: {}, pressed: {} };
      this.time = 0;
      this.shake = 0;
      this.freeze = 0;
      this.cam = { x: 0, y: 0 };
      this.particles = [];
      this.state = 'title';
      this.menu = 0;
      this.darkCanvas = document.createElement('canvas');
      this.darkCanvas.width = W; this.darkCanvas.height = H;
      this.slot = 0;
      this.run = null; // set while a speedrun is going
      if (this.opt.playtest) this.newGame();
      else {
        this.adoptOldSave();
        // closing the tab keeps coins and items picked up since the last fire
        addEventListener('pagehide', () => { if (this.state === 'play' || this.state === 'pause') this.writeSave(); });
      }
    }

    /* ---------- save data ---------- */
    freshSave() {
      const p = this.data.player;
      return { tools: (p.tools || []).slice(), weapons: this.data.weapons[p.weapon] ? [p.weapon] : [], weapon: 0,
        coins: p.coins || 0, hearts: p.hearts, items: {}, answered: {}, keys: {}, kills: {}, playTime: 0, gadget: 0, damage: 0, speedUp: 0, jumpUp: 0, taken: {}, broken: {}, bosses: {}, once: {}, bought: {}, bench: null, shade: null };
    }
    slotKey(n) { return this.saveKey + '.slot' + (n + 1); }
    readSave(n) {
      if (this.opt.playtest) return null;
      try {
        const s = JSON.parse(localStorage.getItem(this.slotKey(n === undefined ? this.slot : n)));
        return s && s.hearts ? s : null;
      } catch (e) { return null; }
    }
    writeSave() {
      if (this.opt.playtest || this.run) return; // speedruns are never stored
      try { localStorage.setItem(this.slotKey(this.slot), JSON.stringify(this.save)); } catch (e) { /* storage unavailable */ }
    }
    eraseSave(n) { try { localStorage.removeItem(this.slotKey(n)); } catch (e) { /* storage unavailable */ } }
    /* A save made before there were slots moves into slot 1. */
    adoptOldSave() {
      try {
        const old = localStorage.getItem(this.saveKey);
        if (old && !localStorage.getItem(this.slotKey(0))) { localStorage.setItem(this.slotKey(0), old); localStorage.removeItem(this.saveKey); }
      } catch (e) { /* storage unavailable */ }
    }
    newGame() {
      this.save = this.freshSave();
      if (this.opt.allTools) {
        this.save.tools = Object.keys(this.data.tools);
        this.save.weapons = Object.keys(this.data.weapons);
      }
      const level = this.opt.level || this.data.meta.startLevel;
      this.spawnPlayer();
      this.load(level, this.opt.spawn || this.data.meta.startSpawn, this.opt.at);
      this.state = 'play';
    }
    continueGame() {
      const s = this.readSave();
      if (!s) return this.newGame();
      this.save = Object.assign(this.freshSave(), s);
      this.spawnPlayer();
      if (s.bench && this.data.levels[s.bench.level]) this.load(s.bench.level, null, s.bench);
      else this.load(this.data.meta.startLevel, this.data.meta.startSpawn); // never rested at a fire yet
      this.state = 'play';
    }

    spawnPlayer() {
      this.player = { x: 0, y: 0, w: 8, h: 14, vx: 0, vy: 0, face: 1, ground: false, wall: 0,
        hp: this.maxHp, ember: 0, grapple: null, shield: false, pound: false, climbing: false, gadgetCd: 0, inv: 0, coyote: 0, buffer: 0, airJump: true, airDash: true,
        status: {}, dash: 0, dashCd: 0, attack: 0, cooldown: 0, swing: null, healing: 0, lock: 0, drop: 0, anim: 0, safe: null };
    }

    /* ---------- level loading ---------- */
    load(id, spawnName, at) {
      let level = this.data.levels[id];
      if (!level) { id = Object.keys(this.data.levels)[0]; level = this.data.levels[id]; }
      this.levelId = id;
      this.level = level;
      this.W = level.width; this.H = level.height;
      this.tiles = level.tiles.map((r) => r.split(''));
      const broken = this.save.broken[id] || [];
      for (const k of broken) { const [x, y, layer] = k.split(','); if (!layer && this.tiles[+y]) this.tiles[+y][+x] = '.'; }
      this.bombs = []; this.crumbling = {}; this.zones = []; this.mines = []; this.temp = []; this.fx = [];
      this.enemies = []; this.shots = []; this.pickups = []; this.props = []; this.exits = []; this.particles = [];
      let spawn = null, anySpawn = null;
      level.entities.forEach((e, i) => {
        const x = e.x * T + T / 2, y = (e.y + 1) * T, key = id + ':' + i;
        if (e.type === 'spawn') { anySpawn = anySpawn || e; if (e.name === spawnName) spawn = e; }
        else if (e.type === 'enemy') this.addEnemy(e.ref, x, y, key, e);
        else if (e.type === 'pickup') { if (!this.save.taken[key]) this.pickups.push({ x: x - 7, y: y - 15, w: 14, h: 14, give: e.give, key, fixed: true }); }
        else if (e.type === 'exit') this.exits.push({ x: e.x * T + 4, y: e.y * T, w: 8, h: (e.h || 2) * T, to: e.to, spawn: e.spawn, armed: false });
        else {
          const prop = { type: e.type, ref: e.ref, x: x - 8, y: y - 16, w: 16, h: 16, cx: x, by: y };
          const npc = e.type === 'npc' && this.data.npcs[e.ref];
          if (npc && npc.roam) prop.walk = { npc, home: x, dir: Math.random() < 0.5 ? -1 : 1, wait: 1, x: x - 5, y: y - 15, w: 10, h: 15, vx: 0, vy: 0, ground: false };
          this.props.push(prop);
        }
      });
      this.loadBinds(id, level);
      const s = this.save.shade;
      if (s && s.level === id) this.enemies.push({ shade: true, def: { sprite: 'shade', damage: 0, behavior: 'shade', coins: 0 }, x: s.x, y: s.y, w: 12, h: 14, vx: 0, vy: 0, hp: 5, face: 1, t: 0, flash: 0 });
      this.dialogQueue = []; this.lootQueue = [];
      const p = this.player;
      p.status = {};
      const sp = spawn || anySpawn || { x: 2, y: 2 };
      const px = at ? at.x : sp.x, py = at ? at.y : sp.y;
      p.x = px * T + (T - p.w) / 2; p.y = (py + 1) * T - p.h;
      p.vx = p.vy = 0; p.dash = 0; p.swing = null; p.grapple = null; p.pound = false; p.climbing = false; p.shield = false; p.safe = { x: p.x, y: p.y };
      this.boss = this.enemies.find((e) => e.def.behavior === 'boss') || null;
      this.banner = 2.5;
      this.fade = 0.35;
      this.centerCamera(true);
    }

    /* Tiles bound to an enemy break for good when it dies. */
    loadBinds(id, level) {
      const copy = (rows) => rows && rows.map((r) => r.split(''));
      this.backRows = copy(level.back); this.frontRows = copy(level.front);
      this.binds = [];
      const broken = this.save.broken[id] || [];
      for (const b of level.binds || []) {
        const i = level.entities.findIndex((e) => e.type === 'enemy' && e.uid === b.enemy);
        if (i < 0) continue;
        const bind = { x: b.x, y: b.y, layer: b.layer || 'tiles' };
        if (broken.includes(this.bindKey(bind))) { this.clearCell(bind); continue; }
        bind.e = this.enemies.find((e) => e.key === id + ':' + i);
        if (bind.e) this.binds.push(bind);
        else if (this.save.bosses[id + ':' + i]) this.clearCell(bind); // that boss is already beaten
      }
    }
    bindKey(b) { return b.x + ',' + b.y + (b.layer === 'tiles' ? '' : ',' + b.layer); }
    clearCell(b) {
      const rows = b.layer === 'back' ? this.backRows : b.layer === 'front' ? this.frontRows : this.tiles;
      if (!rows || !rows[b.y] || !rows[b.y][b.x] || rows[b.y][b.x] === '.') return false;
      rows[b.y][b.x] = '.';
      return true;
    }
    checkBinds() {
      if (!this.binds || !this.binds.some((b) => b.e.dead)) return;
      for (const b of this.binds) {
        if (!b.e.dead || !this.clearCell(b)) continue;
        (this.save.broken[this.levelId] = this.save.broken[this.levelId] || []).push(this.bindKey(b));
        this.spark(b.x * T + 8, b.y * T + 8, '#716b8f', 14, 110); this.shake = 5; EF.sfx('break');
      }
      this.binds = this.binds.filter((b) => !b.e.dead);
    }

    addEnemy(ref, x, y, key, placed) {
      const def = this.data.enemies[ref];
      if (!def) return;
      if (def.behavior === 'boss' && this.save.bosses[key]) return;
      this.enemies.push({ def, key, defeatText: (placed || {}).defeatText, onceGive: (placed || {}).onceGive, x: x - def.w / 2, y: y - def.h, w: def.w, h: def.h, vx: 0, vy: 0,
        hp: def.hp, face: -1, t: Math.random() * 2, flash: 0, ground: false, mode: 'idle', home: { x, y } });
    }

    /* ---------- tiles & physics ---------- */
    tileAt(tx, ty) {
      if (tx < 0 || tx >= this.W) return { solid: true };
      if (ty < 0) return { solid: true };
      if (ty >= this.H) return null;
      return this.tileByChar[this.tiles[ty][tx]] || null;
    }
    solidAt(tx, ty) {
      const t = this.tileAt(tx, ty);
      return !!t && t.solid;
    }
    isEdge(b, dir) {
      const tx = Math.floor((dir > 0 ? b.x + b.w + 0.5 : b.x - 0.5) / T);
      return tx <= 0 || tx >= this.W - 1;
    }
    boxHitsSolid(x, y, w, h) {
      for (let ty = Math.floor(y / T); ty <= Math.floor((y + h - 0.01) / T); ty++)
        for (let tx = Math.floor(x / T); tx <= Math.floor((x + w - 0.01) / T); tx++)
          if (this.solidAt(tx, ty)) return true;
      return false;
    }
    move(b, dt, dropThrough) {
      const res = { x: 0, y: 0 };
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt / 4));
      const sdt = dt / steps;
      b.ground = false;
      for (let i = 0; i < steps; i++) {
        let nx = b.x + b.vx * sdt;
        if (b.vx && this.boxHitsSolid(nx, b.y, b.w, b.h)) {
          const dir = Math.sign(b.vx);
          nx = dir > 0 ? Math.floor((nx + b.w) / T) * T - b.w : (Math.floor(nx / T) + 1) * T;
          res.x = dir; b.vx = 0;
        }
        b.x = nx;
        const oldBottom = b.y + b.h;
        let ny = b.y + b.vy * sdt;
        if (b.vy >= 0) {
          const ty = Math.floor((ny + b.h) / T);
          if (oldBottom <= ty * T + 0.01) {
            for (let tx = Math.floor(b.x / T); tx <= Math.floor((b.x + b.w - 0.01) / T); tx++) {
              const t = this.tileAt(tx, ty);
              const ladderTop = t && t.climb && !(this.tileAt(tx, ty - 1) || {}).climb;
              if (t && (t.solid || ((t.oneway || ladderTop) && !dropThrough))) { ny = ty * T - b.h; b.vy = 0; b.ground = true; res.y = 1; break; }
            }
          }
        } else if (this.boxHitsSolid(b.x, ny, b.w, b.h)) {
          ny = (Math.floor(ny / T) + 1) * T; b.vy = 0; res.y = -1;
        }
        b.y = ny;
      }
      return res;
    }
    tileCrumbles(p) {
      const t = this.tileAt(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h + 2) / T));
      return !!(t && t.crumble);
    }
    hazardTouch(b) {
      for (let ty = Math.floor(b.y / T); ty <= Math.floor((b.y + b.h - 0.01) / T); ty++)
        for (let tx = Math.floor(b.x / T); tx <= Math.floor((b.x + b.w - 0.01) / T); tx++) {
          const t = this.tileAt(tx, ty);
          if (t && t.hazard && b.y + b.h > ty * T + 8) return true;
        }
      return false;
    }

    /* ---------- abilities & items ---------- */
    has(ability) { return this.owned().some((t) => t.ability === ability || t.ability2 === ability); }
    owned() { return this.save.tools.map((id) => this.data.tools[id]).filter(Boolean); }
    bonus(key) { return this.owned().reduce((sum, t) => sum + (Number(t[key]) || 0), 0); }
    get maxHp() { return Math.max(1, this.save.hearts + this.bonus('extraHearts')); }
    gadgets() {
      const out = [];
      for (const t of this.owned()) for (const a of [t.ability, t.ability2]) if ((EF.abilityInfo[a] || {}).gadget) out.push({ id: a, tool: t });
      return out;
    }
    /* Tool cooldowns. A tool's own number wins; otherwise the ability keeps its built-in timing. */
    cooldownFor(ability) {
      const t = this.owned().find((o) => o.ability === ability || o.ability2 === ability);
      return (t && Number(t.cooldown) > 0) ? Number(t.cooldown) : 0;
    }
    ready(ability) { return !((this.player.cd || {})[ability] > 0); }
    startCooldown(ability) {
      const secs = this.cooldownFor(ability), p = this.player;
      if (secs) { (p.cd = p.cd || {})[ability] = secs; }
    }
    updateCooldowns(dt) {
      const cd = this.player.cd || {};
      for (const k of Object.keys(cd)) cd[k] = Math.max(0, cd[k] - dt);
    }
    get gadget() { const g = this.gadgets(); return g.length ? g[this.save.gadget % g.length] : null; }
    count(id) { return this.save.items[id] || 0; }
    /* Keys are counted: each locked door uses one up. */
    isKey(id) { const t = this.data.tools[id]; return !!t && (t.ability === 'key' || t.ability2 === 'key'); }
    keyCount(id) {
      if (!this.save.tools.includes(id)) return 0;
      return this.save.keys[id] === undefined ? 1 : this.save.keys[id];
    }
    useKey(id) {
      const left = this.keyCount(id) - 1;
      this.save.keys[id] = Math.max(0, left);
      if (left <= 0) this.save.tools = this.save.tools.filter((t) => t !== id);
    }
    /* Hand over what a gate or character asked for. Items and keys are spent; other tools are kept. */
    spend(need) {
      const [kind, id, n] = String(need || '').split(':');
      if (kind === 'item') this.save.items[id] = Math.max(0, this.count(id) - (Number(n) || 1));
      else if (kind === 'tool' && this.isKey(id)) this.useKey(id);
    }
    meets(need) {
      const [kind, id, n] = String(need).split(':');
      return kind === 'tool' ? this.save.tools.includes(id) : this.count(id) >= (Number(n) || 1);
    }
    needText(need) {
      const [kind, id, n] = String(need).split(':');
      return 'Needs ' + (kind === 'tool' ? '' : (Number(n) || 1) + ' x ') + this.itemName(kind + ':' + id);
    }
    get weapon() { return this.data.weapons[this.save.weapons[this.save.weapon]] || null; }

    give(spec, silent) {
      const [kind, id] = String(spec || '').split(':');
      const say = (title, body) => { if (!silent) this.openDialog(title, [body]); };
      if (kind === 'coins') { this.save.coins += Number(id) || 1; EF.sfx('coin'); this.toast('+' + (Number(id) || 1) + ' coins'); }
      else if (kind === 'item' && this.data.items[id] && this.data.items[id].effect === 'lootbox') { this.openLoot(id); }
      else if (kind === 'item' && this.data.items[id]) {
        const it = this.data.items[id], amount = Number(it.amount) || 0, p = this.player;
        this.save.items[id] = this.count(id) + 1;
        if (it.effect === 'heal') p.hp = Math.min(this.maxHp, p.hp + amount);
        else if (it.effect === 'ember') p.ember = Math.min(99, p.ember + amount);
        else if (it.effect === 'coins') this.save.coins += amount;
        else if (it.effect === 'maxheart') { this.save.hearts += amount; p.hp = this.maxHp; }
        else if (it.effect === 'damage') this.save.damage += amount;
        else if (it.effect === 'speed') this.save.speedUp += amount;
        else if (it.effect === 'jump') this.save.jumpUp += amount;
        EF.sfx(it.popup ? 'get' : 'coin', it.sound);
        if (it.popup) say(it.name, it.description || ''); else this.toast(it.name);
      }
      else if (kind === 'heart') { this.save.hearts++; this.player.hp = this.maxHp; EF.sfx('get'); say('Heart vessel', 'Your health grows by one.'); }
      else if (kind === 'tool' && this.data.tools[id]) {
        const had = this.keyCount(id);
        if (this.isKey(id)) this.save.keys[id] = had + 1;
        if (!this.save.tools.includes(id)) this.save.tools.push(id);
        this.player.hp = Math.min(this.maxHp, this.player.hp + (Number(this.data.tools[id].extraHearts) || 0));
        EF.sfx('get');
        if (had && this.isKey(id)) this.toast(this.data.tools[id].name + ' x' + (had + 1));
        else say(this.data.tools[id].name, this.data.tools[id].description);
      } else if (kind === 'weapon' && this.data.weapons[id]) {
        if (!this.save.weapons.includes(id)) this.save.weapons.push(id);
        this.save.weapon = this.save.weapons.indexOf(id);
        EF.sfx('get'); say(this.data.weapons[id].name, this.save.weapons.length > 1 ? 'Press Q or E to change weapons.' : 'Press X or J to strike.');
      }
    }
    toast(msg) { this.toastMsg = msg; this.toastT = 1.6; }

    openDialog(speaker, pages, after) {
      if (this.state === 'dialog' || this.state === 'loot') { this.dialogQueue.push([speaker, pages, after]); return; }
      pages = [].concat(...pages.map((text) => {
        const lines = EF.wrap(text, 70), out = [];
        for (let i = 0; i < lines.length; i += 5) out.push(lines.slice(i, i + 5).join('\n'));
        return out;
      }));
      this.dialog = { speaker, pages: pages.length ? pages : ['...'], page: 0, chars: 0, after };
      this.state = 'dialog';
    }
    nextDialog() {
      if (this.state === 'play' && this.dialogQueue.length) this.openDialog(...this.dialogQueue.shift());
    }
    openText(id, after) {
      const t = this.data.texts[id];
      this.openDialog(t ? t.speaker : '', t ? t.pages.slice() : ['(missing text: ' + id + ')'], after);
    }

    /* ---------- update ---------- */
    update(dt) {
      const inp = this.input, pr = inp.pressed;
      this.time += dt;
      this.updateMusic();
      if (this.run && !this.run.done && !['title', 'pause', 'finished'].includes(this.state)) this.run.time += dt;
      if (this.run && this.run.done && this.state === 'play') this.finishRun();
      if (this.state === 'title') this.updateTitle();
      else if (this.state === 'slots') this.updateSlots();
      else if (this.state === 'finished') {
        const ready = this.time - this.doneAt > 1;
        if (ready && (pr.jump || pr.start)) this.startSpeedrun();
        else if (ready && (pr.pause || pr.attack || pr.dash)) this.toTitle();
            } else if (this.state === 'dialog') this.updateDialog(dt);
      else if (this.state === 'shop') this.updateShop();
      else if (this.state === 'ask') this.updateAsk();
      else if (this.state === 'loot') this.updateLoot(dt);
      else if (this.state === 'pause') {
        if (pr.pause || pr.start || pr.jump) this.state = 'play';
        if (pr.attack && !this.opt.playtest) { this.writeSave(); this.toTitle(); }
      } else if (this.state === 'dead') {
        this.deadT -= dt; this.updateParticles(dt);
        if (this.deadT <= 0) this.respawn();
      } else this.updatePlay(dt);
      if (!['title', 'slots', 'finished'].includes(this.state)) this.checkBinds();
      this.recordGhost();
      inp.pressed = {};
    }

    /* ---------- title, save slots, speedrun ---------- */
    toTitle() { this.state = 'title'; this.menu = this.run ? 1 : 0; this.run = null; this.boss = null; }
    updateTitle() {
      const pr = this.input.pressed;
      if (pr.up || pr.down) { this.menu = 1 - this.menu; EF.sfx('talk'); }
      if (pr.jump || pr.attack || pr.start) this.pickTitle(this.menu);
    }
    pickTitle(i) {
      this.menu = i; EF.sfx('get');
      if (i === 1) return this.startSpeedrun();
      this.state = 'slots'; this.erasing = false;
    }
    updateSlots() {
      const pr = this.input.pressed;
      if (pr.left || pr.right) { this.slot = (this.slot + (pr.left ? 2 : 1)) % 3; this.erasing = false; EF.sfx('talk'); }
      if (pr.pause || pr.dash) {
        if (this.erasing) this.erasing = false; else this.state = 'title';
      } else if (pr.attack) { // press twice to erase
        if (!this.readSave()) return;
        if (this.erasing) { this.eraseSave(this.slot); this.erasing = false; EF.sfx('break'); }
        else { this.erasing = true; EF.sfx('hit'); }
      } else if (pr.jump || pr.start) this.pickSlot(this.slot);
    }
    pickSlot(i) {
      this.slot = i; this.erasing = false; this.run = null; EF.sfx('get');
      if (this.readSave()) return this.continueGame();
      this.newGame();
      this.writeSave(); // claim the slot straight away
    }
    startSpeedrun() {
      this.run = { time: 0, done: false, ghost: this.readGhost(), track: { levels: [], sprites: [], s: [] } };
      this.newGame();
    }
    readGhost() {
      try { const g = JSON.parse(localStorage.getItem(this.saveKey + '.ghost')); return g && g.s ? g : null; } catch (e) { return null; }
    }
    /* Which sprite and frame the hero is showing right now. */
    heroPose() {
      const p = this.player, spr = this.data.player.sprites;
      let id = spr.idle, frame = this.time * 2;
      if (p.healing > 0) id = spr.heal;
      else if (p.dash > 0) id = spr.dash;
      else if (p.attack > 0) id = spr.attack;
      else if (p.wall && p.vy > 0) id = spr.wall;
      else if (!p.ground) id = p.vy < 0 ? spr.jump : spr.fall;
      else if (Math.abs(p.vx) > 10) { id = spr.run; frame = p.anim; }
      return { id, frame };
    }
    /* 20 samples per second of clock time: level, x, y, sprite, frame, facing. */
    recordGhost() {
      const r = this.run;
      if (!r || this.state === 'title' || this.state === 'finished') return;
      const t = r.track, p = this.player, have = t.s.length / 6;
      const want = Math.floor(r.time * GHOST_HZ) + 1;
      if (have >= want) return;
      const index = (list, v) => { const i = list.indexOf(v); return i < 0 ? list.push(v) - 1 : i; };
      const pose = this.heroPose();
      const row = [index(t.levels, this.levelId), Math.round(p.x + p.w / 2), Math.round(p.y + p.h), index(t.sprites, pose.id), Math.floor(pose.frame) % 64, p.face];
      for (let i = have; i < want; i++) t.s.push(...row);
    }
    drawGhost(cx, cy) {
      const g = this.run && this.run.ghost;
      if (!g) return;
      const at = this.run.time * GHOST_HZ, i = Math.floor(at) * 6;
      if (i >= g.s.length) return; // the ghost has finished
      const [level, x, y, sprite, frame, face] = g.s.slice(i, i + 6);
      if (g.levels[level] !== this.levelId) return;
      let gx = x, gy = y;
      if (g.s[i + 6] === level && Math.hypot(g.s[i + 7] - x, g.s[i + 8] - y) < 40) { // smooth between samples
        gx += (g.s[i + 7] - x) * (at % 1); gy += (g.s[i + 8] - y) * (at % 1);
      }
      this.g.globalAlpha = 0.45;
      EF.drawSprite(this.g, this.data, g.sprites[sprite], gx - cx, gy - cy, { frame, flip: face < 0, tint: '#a8ecf2' });
      this.g.globalAlpha = 1;
    }
    allBossesDown() {
      let total = 0;
      for (const [id, level] of Object.entries(this.data.levels)) {
        for (const [i, e] of level.entities.entries()) {
          if (e.type !== 'enemy' || (this.data.enemies[e.ref] || {}).behavior !== 'boss') continue;
          total++;
          if (!this.save.bosses[id + ':' + i]) return false;
        }
      }
      return total > 0;
    }
    finishRun() {
      const key = this.saveKey + '.best', best = this.bestTime();
      this.run.record = !best || this.run.time < best;
      if (this.run.record) try { localStorage.setItem(key, String(this.run.time)); } catch (e) { /* storage unavailable */ }
      // the ghost is the fastest run that has a recording
      const ghost = this.run.ghost;
      if (!ghost || this.run.time < ghost.time) {
        try { localStorage.setItem(this.saveKey + '.ghost', JSON.stringify(Object.assign({ time: this.run.time }, this.run.track))); } catch (e) { /* storage full */ }
      }
      this.state = 'finished'; this.doneAt = this.time;
    }
    bestTime() { try { return Number(localStorage.getItem(this.saveKey + '.best')) || 0; } catch (e) { return 0; } }
    clock(t) {
      const m = Math.floor(t / 60), s = Math.floor(t % 60), c = Math.floor((t * 100) % 100), two = (n) => String(n).padStart(2, '0');
      return m + ':' + two(s) + '.' + two(c);
    }
    /* Taps and mouse clicks on the menus, in screen pixels. */
    click(x, y) {
      if (this.state === 'title' && y >= 122 && y < 146) this.pickTitle(y < 134 ? 0 : 1);
      else if (this.state === 'slots') {
        const i = [0, 1, 2].find((n) => x >= 14 + n * 102 && x < 102 + n * 102 && y >= 40 && y < 140);
        if (i !== undefined) this.pickSlot(i);
        else if (y < 30 && x < 60) this.state = 'title';
      } else if (this.state === 'finished' && this.time - this.doneAt > 1) this.toTitle();
    }
    /* The hero as a save left them: weapon in hand and tools worn. */
    avatar(save) {
      const c = this.avatarCanvas || (this.avatarCanvas = document.createElement('canvas'));
      c.width = 40; c.height = 32;
      const keep = [this.g, this.save, this.player];
      this.g = c.getContext('2d');
      this.g.imageSmoothingEnabled = false;
      this.save = Object.assign(this.freshSave(), save || {});
      this.player = { face: 1, ground: true, vx: 0, anim: 0, healing: 0, dash: 0, swing: null, shield: false, climbing: false, wall: 0 };
      try {
        if (this.drawGear) this.drawGear(true, 20, 28);
        EF.drawSprite(this.g, this.data, this.data.player.sprites.idle, 20, 28, { frame: this.time * 2 });
        if (this.drawGear) this.drawGear(false, 20, 28);
      } finally { [this.g, this.save, this.player] = keep; }
      return c;
    }
    drawSlots() {
      const g = this.g;
      this.drawBackground(this.time * 14);
      this.center('CHOOSE A SAVE', 18, '#ffe07a', 2);
      EF.text(g, '< BACK', 8, 6, '#716b8f');
      for (let i = 0; i < 3; i++) {
        const x = 14 + i * 102, on = i === this.slot, s = this.readSave(i);
        const mid = (str, y, color) => EF.text(g, str, x + 44 - EF.textWidth(str) / 2, y, color);
        g.fillStyle = on ? '#ffe07a' : '#4a4568'; g.fillRect(x, 40, 88, 100);
        g.fillStyle = '#1f1c36'; g.fillRect(x + 2, 42, 84, 96);
        mid('SLOT ' + (i + 1), 47, on ? '#fff' : '#a39fbc');
        if (!s) { mid('EMPTY', 82, '#716b8f'); mid('NEW GAME', 122, on ? '#fff' : '#716b8f'); continue; }
        g.drawImage(this.avatar(s), x + 4, 52, 80, 64);
        const full = Object.assign(this.freshSave(), s), keep = this.save;
        this.save = full;
        const hearts = this.maxHp;
        this.save = keep;
        EF.drawSprite(g, this.data, 'heart', x + 22, 127);
        EF.text(g, 'X' + hearts, x + 29, 119, '#fff');
        EF.drawSprite(g, this.data, 'coin', x + 54, 127);
        EF.text(g, String(full.coins), x + 61, 119, '#ffe07a');
        if (on && this.erasing) { g.fillStyle = 'rgba(80,12,20,.9)'; g.fillRect(x + 2, 58, 84, 56); mid('ERASE?', 76, '#fff'); mid('X AGAIN', 90, '#ffe07a'); }
      }
      this.center('JUMP: PLAY    X: ERASE    ESC: BACK', 156, '#a39fbc');
    }
    drawFinished() {
      this.drawBackground(this.time * 14);
      this.center('RUN COMPLETE', 38, '#ffe07a', 3);
      this.center(this.clock(this.run.time), 72, '#fff', 3);
      this.center(this.run.record ? 'NEW BEST TIME!' : 'BEST  ' + this.clock(this.bestTime()), 102, this.run.record ? '#7cc65a' : '#a39fbc');
      this.center('JUMP: RUN AGAIN    X: TITLE', 148, '#a39fbc');
    }

    updateMusic() {
      let file = this.data.meta.music;
      if (!['title', 'slots'].includes(this.state) && this.level) {
        file = this.level.music;
        const b = this.boss;
        if (b && b.def.music && Math.abs(b.x - this.player.x) < 220) file = b.def.music;
      }
      EF.music(file);
    }

    updatePlay(dt) {
      const pr = this.input.pressed;
      if (pr.pause) { this.state = 'pause'; return; }
      this.shake = Math.max(0, this.shake - dt * 20);
      this.banner = Math.max(0, this.banner - dt);
      this.fade = Math.max(0, this.fade - dt);
      this.toastT = Math.max(0, (this.toastT || 0) - dt);
      // resting by a fire: the world waits
      if (this.sleep > 0) { this.sleep -= dt; return; }
      if (this.freeze > 0) { // hit-stop: keep button presses for the next live frame
        this.freeze -= dt; this.player.buffer = pr.jump ? 0.12 : this.player.buffer; return;
      }
      this.save.playTime += dt;
      this.applyStatus(dt);
      this.updatePlayer(dt);
      if (this.state !== 'play') return;
      this.updateRoamers(dt);
      this.updateTraps(dt);
      this.updateEnemies(dt);
      // with several bosses in a room, the health bar follows the closest
      const bosses = this.enemies.filter((e) => e.def.behavior === 'boss');
      if (bosses.length > 1) this.boss = bosses.reduce((a, b) => (Math.abs(b.x - this.player.x) < Math.abs(a.x - this.player.x) ? b : a));
      this.updateShots(dt);
      if (EF.updateZones) EF.updateZones(this, dt);
      this.updateBombs(dt);
      this.updateCrumbling(dt);
      this.updatePickups(dt);
      this.updateParticles(dt);
      this.centerCamera(false, dt);
    }

    /* True when everything under the feet is a one-way platform. */
    onPlatform() {
      const p = this.player;
      if (!p.ground) return false;
      const ty = Math.floor((p.y + p.h + 1) / T);
      let oneway = false;
      for (let tx = Math.floor(p.x / T); tx <= Math.floor((p.x + p.w - 0.01) / T); tx++) {
        const t = this.tileAt(tx, ty);
        if (t && t.solid) return false;
        if (t && t.oneway) oneway = true;
      }
      return oneway;
    }

    updatePlayer(dt) {
      const p = this.player, held = this.input.held, pr = this.input.pressed, cfg = this.data.player;
      const dir = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      const speed = cfg.speed * (p.status.slow > 0 ? 0.45 : 1) * (1 + (this.bonus('speedBonus') + this.save.speedUp) / 100);
      const jumpV = cfg.jump * (1 + (this.bonus('jumpBonus') + this.save.jumpUp) / 100);
      p.gadgetCd = Math.max(0, p.gadgetCd - dt);
      const here = this.tileAt(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h / 2) / T)) || {};
      const under = (p.ground && this.tileAt(Math.floor((p.x + p.w / 2) / T), Math.floor((p.y + p.h + 1) / T))) || {};
      for (const k of ['inv', 'dashCd', 'cooldown', 'attack', 'lock', 'drop']) p[k] = Math.max(0, p[k] - dt);
      this.updateCooldowns(dt);
      p.coyote = p.ground ? 0.09 : Math.max(0, p.coyote - dt);
      p.buffer = pr.jump ? 0.12 : Math.max(0, p.buffer - dt);
      if (p.ground) { p.airJump = true; p.airDash = true; }

      const weapons = this.save.weapons.length;
      if (weapons > 1 && (pr.next || pr.prev)) {
        this.save.weapon = (this.save.weapon + (pr.next ? 1 : weapons - 1)) % weapons;
        this.toast(this.weapon.name); EF.sfx('talk');
      }

      // interact
      if (pr.up && p.ground) {
        const prop = this.props.find((o) => overlap(p, o));
        if (prop) return this.interact(prop);
      }

      // gadgets
      const gadgets = this.gadgets();
      if (gadgets.length > 1 && pr.cycle) { this.save.gadget = (this.save.gadget + 1) % gadgets.length; this.toast(this.gadget.tool.name); EF.sfx('talk'); }
      const wasShield = p.shield;
      p.shield = false;
      const active = this.gadget;
      if (active) {
        const a = EF.abilityInfo[active.id];
        // use() may return false to say nothing happened, so no cooldown starts
        if (pr.use && a.use && this.ready(active.id) && !(p.gadgetCd > 0) && a.use(this, p) !== false) this.startCooldown(active.id);
        if (a.update && this.ready(active.id)) a.update(this, p, dt, this.input);
      }
      if (wasShield && !p.shield) this.startCooldown('shield'); // counts from when it is lowered
      for (const t of this.owned()) {
        for (const id of [t.ability, t.ability2]) { const a = EF.abilityInfo[id]; if (a && !a.gadget && a.update) a.update(this, p, dt, this.input); }
      }
      if (p.grapple) {
        const g = p.grapple, dx = g.x - (p.x + p.w / 2), dy = g.y - (p.y + p.h / 2), d = Math.hypot(dx, dy) || 1;
        g.time -= dt; p.vx = dx / d * 320; p.vy = dy / d * 320;
        const hit = this.move(p, dt, true);
        if (d < 10 || g.time <= 0 || hit.x || hit.y) { p.grapple = null; p.vy = -jumpV * 0.8; p.vx *= 0.3; p.pogo = true; p.airJump = p.airDash = true; }
        return;
      }

      // focus heal
      if (held.heal && p.ground && p.ember >= cfg.healCost && p.hp < this.maxHp && p.dash <= 0) {
        p.healing += dt; p.vx = 0;
        if (Math.random() < 0.4) this.spark(p.x + Math.random() * p.w, p.y + p.h, '#ffe07a', 1, 30, -60);
        if (p.healing > 0.85) { p.healing = 0; p.ember -= cfg.healCost; p.hp++; EF.sfx('heal'); this.spark(p.x + 4, p.y + 6, '#fff', 14, 80); }
        p.vy += cfg.gravity * dt; this.move(p, dt); return;
      }
      p.healing = 0;

      // wall contact
      p.wall = 0;
      if (!p.ground && this.has('walljump') && dir && this.boxHitsSolid(p.x + dir, p.y, p.w, p.h - 4) && !this.isEdge(p, dir)) p.wall = dir;

      // ladders
      if (here.climb && (held.up || (held.down && !p.ground))) p.climbing = true;
      else if (held.down && under.climb) p.climbing = true;
      if (!here.climb && !under.climb) p.climbing = false;
      if (p.climbing) {
        if (p.buffer > 0) { p.climbing = false; p.vy = -jumpV * 0.8; p.buffer = 0; EF.sfx('jump'); }
        else {
          p.vx = dir * speed * 0.6; p.vy = ((held.down ? 1 : 0) - (held.up ? 1 : 0)) * 70;
          if (dir) p.face = dir;
          p.airJump = p.airDash = true;
          this.move(p, dt, !!held.down);
          if (p.ground && held.down) p.climbing = false;
          return this.checkPlayerWorld(dt);
        }
      }

      // press Down (or Down + Jump) to fall through a platform
      if ((pr.down || (held.down && p.buffer > 0)) && this.onPlatform()) {
        p.drop = 0.22; p.buffer = 0; p.coyote = 0; p.y += 1; p.ground = false; p.vy = Math.max(p.vy, 60);
      }

      if (pr.dash && this.has('dash') && p.dashCd <= 0 && this.ready('dash') && (p.ground || p.airDash)) {
        this.startCooldown('dash'); p.dash = 0.17; p.dashCd = 0.45; if (!p.ground) p.airDash = false;
        if (p.wall) p.face = -p.wall; else if (dir) p.face = dir;
        EF.sfx('dash');
      }

      if (p.dash > 0) {
        p.dash -= dt; p.vx = p.face * cfg.dashSpeed; p.vy = 0;
        if (Math.random() < 0.7) this.particles.push({ x: p.x + 4, y: p.y + 4 + Math.random() * 8, vx: 0, vy: 0, life: 0.2, color: '#a8ecf2', size: 2, g: 0 });
      } else {
        if (p.lock <= 0) {
          const top = speed * (here.liquid ? 0.65 : p.shield ? 0.35 : 1);
          p.vx = approach(p.vx, dir * top, (under.ice ? (dir ? 260 : 90) : p.ground ? 1400 : 900) * dt);
          if (dir) p.face = dir;
        }
        p.vy = Math.min(p.vy + cfg.gravity * (here.liquid ? 0.35 : 1) * dt, 330);
        if (here.liquid) { p.vy = Math.min(p.vy, 60); p.airJump = p.airDash = true; p.pound = false; }
        if (this.has('glide') && held.jump && p.vy > 45 && !p.pound) p.vy = 45;
        if (this.has('groundpound') && !p.ground && !here.liquid && held.down && pr.jump && !p.pound && this.ready('groundpound')) { this.startCooldown('groundpound'); p.pound = true; p.buffer = 0; EF.sfx('dash'); }
        if (p.pound) { p.vx = 0; p.vy = 380; }
        if (p.wall && p.vy > 45) { p.vy = 45; p.airJump = true; p.airDash = true; }

        if (p.buffer > 0) {
          if (here.liquid) { p.vy = -150; p.buffer = 0; p.pogo = true; EF.sfx('jump'); }
          else if (p.coyote > 0) { p.vy = -jumpV; p.coyote = p.buffer = 0; EF.sfx('jump'); this.spark(p.x + 4, p.y + p.h, '#a39fbc', 4, 30); }
          else if (p.wall) { p.vy = -jumpV; p.vx = -p.wall * speed * 1.25; p.face = -p.wall; p.lock = 0.14; p.buffer = 0; EF.sfx('jump'); }
          else if (this.has('doublejump') && p.airJump && this.ready('doublejump')) { this.startCooldown('doublejump'); p.airJump = false; p.vy = -jumpV * 0.9; p.buffer = 0; EF.sfx('jump'); this.spark(p.x + 4, p.y + p.h, '#fff', 8, 50); }
        }
        if (!held.jump && p.vy < -90 && !p.pogo) p.vy = -90; // short hop when released early
      }
      if (p.vy >= 0) p.pogo = false;

      if (pr.attack && p.cooldown <= 0) this.startAttack();
      if (p.swing) this.updateSwing(dt);

      const fallSpeed = p.vy;
      this.move(p, dt, p.drop > 0);
      this.afterMove(p, dt);
      if (p.ground && fallSpeed > 200) this.spark(p.x + 4, p.y + p.h, '#716b8f', 5, 35);
      p.anim += dt * (Math.abs(p.vx) > 10 ? 10 : 2);

      this.checkPlayerWorld(dt);
    }

    /* Effects of the surface the player is standing on. */
    afterMove(p, dt) {
      if (!p.ground) return;
      const ty = Math.floor((p.y + p.h + 1) / T);
      const cells = [];
      for (let tx = Math.floor(p.x / T); tx <= Math.floor((p.x + p.w - 0.01) / T); tx++) {
        const t = this.tileAt(tx, ty);
        if (t && this.tiles[ty]) cells.push({ tx, ty, t });
      }
      if (p.pound) {
        p.pound = false; this.shake = 6; EF.sfx('break');
        this.spark(p.x + 4, p.y + p.h, '#a39fbc', 18, 110);
        for (const c of cells) if (c.t.breakable) this.breakTile(c.tx, c.ty);
        const area = { x: p.x - 22, y: p.y, w: p.w + 44, h: p.h + 4 };
        for (const e of this.enemies) if (!e.dead && overlap(area, EF.hurtBox(this.data, e))) this.hurtEnemy(e, 8 + this.save.damage, Math.sign(e.x - p.x) * 140, -100);
      }
      const spring = cells.find((c) => c.t.bounce);
      if (spring) { p.vy = -spring.t.bounce; p.ground = false; p.pogo = true; p.airJump = p.airDash = true; EF.sfx('jump'); return; }
      const belt = cells.find((c) => c.t.conveyor);
      if (belt && !this.boxHitsSolid(p.x + belt.t.conveyor * dt, p.y, p.w, p.h)) p.x += belt.t.conveyor * dt;
      for (const c of cells) if (c.t.crumble) { const k = c.tx + ',' + c.ty; if (!this.crumbling[k]) this.crumbling[k] = { tx: c.tx, ty: c.ty, ch: this.tiles[c.ty][c.tx], t: 0.45, gone: false }; }
    }
    updateCrumbling(dt) {
      for (const [k, c] of Object.entries(this.crumbling)) {
        c.t -= dt;
        if (c.t > 0) continue;
        if (!c.gone) { c.gone = true; c.t = 3; this.tiles[c.ty][c.tx] = '.'; this.spark(c.tx * T + 8, c.ty * T + 8, '#a86c3c', 10, 70); }
        else if (!overlap(this.player, { x: c.tx * T, y: c.ty * T, w: T, h: T })) { this.tiles[c.ty][c.tx] = c.ch; delete this.crumbling[k]; }
      }
    }
    breakTile(tx, ty) {
      const temporary = (this.tileByChar[this.tiles[ty][tx]] || {}).temp;
      this.tiles[ty][tx] = '.';
      if (!temporary) (this.save.broken[this.levelId] = this.save.broken[this.levelId] || []).push(tx + ',' + ty);
      this.spark(tx * T + 8, ty * T + 8, '#716b8f', 14, 110); this.shake = 4; EF.sfx('break');
    }
    updateBombs(dt) {
      for (const b of this.bombs) {
        b.vy = Math.min(b.vy + 600 * dt, 260);
        const r = this.move(b, dt);
        if (r.y > 0) b.vx *= 0.85;
        b.fuse -= dt;
        if (b.fuse > 0) continue;
        const cx = b.x + 4, cy = b.y + 4, R = 30;
        this.spark(cx, cy, '#f2a14a', 30, 170); this.spark(cx, cy, '#fff', 12, 90); this.shake = 8; EF.sfx('break');
        for (let ty = Math.floor((cy - R) / T); ty <= Math.floor((cy + R) / T); ty++)
          for (let tx = Math.floor((cx - R) / T); tx <= Math.floor((cx + R) / T); tx++) {
            const t = this.tileAt(tx, ty);
            if (t && t.breakable && this.tiles[ty]) this.breakTile(tx, ty);
          }
        const area = { x: cx - R, y: cy - R, w: R * 2, h: R * 2 };
        for (const e of this.enemies) if (!e.dead && overlap(area, EF.hurtBox(this.data, e))) this.hurtEnemy(e, 15 + this.save.damage, Math.sign(e.x - cx) * 180, -120);
      }
      this.bombs = this.bombs.filter((b) => b.fuse > 0);
    }

    /* Footing memory, hazards and exits. */
    checkPlayerWorld() {
      const p = this.player;
      // remember solid footing to return to after hazards
      if (p.ground && this.solidAt(Math.floor((p.x - 10) / T), Math.floor((p.y + p.h + 2) / T)) &&
          this.solidAt(Math.floor((p.x + p.w + 10) / T), Math.floor((p.y + p.h + 2) / T)) && !this.hazardTouch(p) && !this.tileCrumbles(p)) p.safe = { x: p.x, y: p.y };

      if ((this.hazardTouch(p) && !this.owned().some((t) => t.hazardProof)) || p.y > this.H * T + 32) {
        this.damage(1, 0, true);
        if (this.state === 'play') { p.x = p.safe.x; p.y = p.safe.y; p.vx = p.vy = 0; p.dash = 0; this.fade = 0.4; }
        return;
      }

      // exits only trigger after the player has been clear of them once
      for (const ex of this.exits) {
        const inside = overlap(p, ex);
        if (!inside) ex.armed = true;
        else if (ex.armed && this.data.levels[ex.to]) {
          const vx = p.vx, face = p.face;
          this.load(ex.to, ex.spawn); p.vx = vx; p.face = face; return;
        }
      }
    }

    interact(prop) {
      const p = this.player;
      p.vx = 0;
      if (prop.type === 'sign') this.openText(prop.ref);
      else if (prop.type === 'npc') {
        const npc = this.data.npcs[prop.ref];
        if (!npc) return;
        this.talk(prop.ref, npc);
      } else if (prop.type === 'bench') {
        p.hp = this.maxHp;
        this.save.bench = { level: this.levelId, x: Math.floor(prop.cx / T), y: Math.round(prop.by / T) - 1 };
        this.writeSave(); EF.sfx('heal');
        this.load(this.levelId, null, this.save.bench); // resting revives enemies
        p.buffer = 0; this.fade = 0; this.sleep = 1.6;
        this.toast('Rested. Progress saved.');
      }
    }

    /* ---------- conversations ---------- */
    talk(id, npc) {
      const openShop = () => { if (npc.shop && npc.shop.length) { this.shop = { npc, sel: 0 }; this.state = 'shop'; } };
      const reply = (text, after) => {
        const pages = String(text || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
        if (pages.length) this.openDialog(npc.name, pages, after); else if (after) after();
      };
      if (npc.sound) EF.sfx('talk', npc.sound);
      if (this.save.answered[id] && npc.once) return reply(npc.doneReply || '...', openShop);
      this.openText(npc.text, () => {
        if (!npc.question) return openShop();
        const cost = Number(npc.yesCost) || 0;
        this.ask = { speaker: npc.name, text: npc.question, yes: npc.yesLabel || 'Yes', no: npc.noLabel || 'No', sel: cost || npc.yesNeeds ? 1 : 0,
          answer: (yes) => {
            if (!yes) return reply(npc.noReply);
            if (this.save.coins < cost) return reply('You need ' + cost + ' coins for that.');
            if (npc.yesNeeds && !this.meets(npc.yesNeeds)) return reply(this.needText(npc.yesNeeds) + '.');
            this.save.coins -= cost;
            this.spend(npc.yesNeeds); // handed over
            this.save.answered[id] = true;
            reply(npc.yesReply, () => { if (npc.yesGive) this.give(npc.yesGive); if (this.state === 'play') openShop(); });
          } };
        this.state = 'ask';
        const lines = EF.wrap(npc.question, 70); // a long question: read the start as dialogue first
        if (lines.length > 4) {
          this.ask.text = lines.slice(-4).join('\n');
          this.openDialog(npc.name, [lines.slice(0, -4).join('\n')], () => { this.state = 'ask'; });
        }
      });
    }
    updateAsk() {
      const pr = this.input.pressed, q = this.ask;
      if (pr.up || pr.down || pr.left || pr.right) { q.sel = 1 - q.sel; EF.sfx('talk'); }
      const no = pr.pause || pr.dash;
      if (no || pr.jump || pr.attack || pr.start) {
        this.state = 'play'; this.ask = null; this.player.buffer = 0;
        q.answer(!no && q.sel === 0);
      }
    }
    drawAsk() {
      const q = this.ask, y = H - 78;
      this.box(8, y, W - 16, 72);
      EF.text(this.g, q.speaker, 16, y + 8, '#ffe07a');
      const lines = EF.wrap(q.text, 70).slice(0, 4);
      lines.forEach((line, i) => EF.text(this.g, line, 16, y + 18 + i * 7, '#fff'));
      [q.yes, q.no].forEach((label, i) => EF.text(this.g, (q.sel === i ? '> ' : '  ') + label, 24, y + 50 + i * 9, q.sel === i ? '#ffe07a' : '#a39fbc'));
    }

    /* ---------- combat ---------- */
    startAttack() {
      const p = this.player, held = this.input.held, wp = this.weapon;
      if (!wp) return;
      const reach = wp.reach + this.bonus('reachBonus'), damage = wp.damage + this.bonus('damageBonus') + this.save.damage;
      const aim = held.up ? { x: 0, y: -1 } : (held.down && !p.ground) ? { x: 0, y: 1 } : { x: p.wall ? -p.wall : p.face, y: 0 };
      if (wp.type === 'projectile') {
        if (p.ember < wp.cost) { this.toast('Not enough ember'); return; }
        p.ember -= wp.cost;
        this.shots.push({ x: p.x + p.w / 2 - 3 + aim.x * 8, y: p.y + 4 + aim.y * 8, w: 7, h: 7, vx: aim.x * wp.speed, vy: aim.y * wp.speed, friendly: true, damage, knockback: wp.knockback, life: reach / Math.max(1, wp.speed), sprite: 'bolt' });
        EF.sfx('shoot', wp.sound);
      } else {
        p.swing = { aim, t: 0, wp, reach, damage, hit: new Set() };
        EF.sfx('slash', wp.sound);
      }
      p.cooldown = wp.cooldown; p.attack = 0.16;
    }
    swingBox(s) {
      const p = this.player, r = s.reach, size = s.wp.size, cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      if (s.aim.y) return { x: cx - size / 2, y: s.aim.y < 0 ? p.y - r : p.y + p.h, w: size, h: r };
      return { x: s.aim.x > 0 ? cx : cx - r - 4, y: cy - size / 2, w: r + 4, h: size };
    }
    updateSwing(dt) {
      const p = this.player, s = p.swing, box = this.swingBox(s), cfg = this.data.player;
      s.t += dt;
      const bounce = () => {
        if (s.aim.y > 0) { p.vy = -cfg.jump * 0.85; p.pogo = true; p.airJump = true; p.airDash = true; }
        else if (s.aim.x) { p.vx = -s.aim.x * 90; p.lock = 0.07; }
      };
      for (const e of this.enemies) {
        if (e.dead || e.hidden || s.hit.has(e) || !overlap(box, EF.hurtBox(this.data, e))) continue;
        s.hit.add(e);
        this.hurtEnemy(e, s.damage, s.aim.x * s.wp.knockback, s.aim.y * s.wp.knockback);
        p.ember = Math.min(99, p.ember + cfg.emberPerHit);
        bounce();
      }
      for (const shot of this.shots) if (!shot.friendly && overlap(box, shot)) { shot.life = 0; bounce(); }
      for (let ty = Math.floor(box.y / T); ty <= Math.floor((box.y + box.h) / T); ty++) {
        for (let tx = Math.floor(box.x / T); tx <= Math.floor((box.x + box.w) / T); tx++) {
          const t = this.tileAt(tx, ty), key = tx + ',' + ty;
          if (!t) continue;
          if (t.breakable) {
            this.breakTile(tx, ty);
          } else if (t.hazard && s.aim.y > 0 && !s.hit.has('hazard')) { s.hit.add('hazard'); bounce(); EF.sfx('hit'); }
        }
      }
      if (s.t > 0.13) p.swing = null;
    }
    hurtEnemy(e, dmg, kx, ky) {
      if (e.hidden) return;
      if (e.shielded) { e.flash = 0; this.spark(e.x + e.w / 2, e.y + e.h / 2, '#a8ecf2', 6, 90); EF.sfx('talk'); return; }
      e.hp -= dmg; e.flash = 0.12;
      const weight = e.def.weight === undefined ? 1 : e.def.weight;
      e.vx += kx * weight; e.vy += Math.min(ky, 0) * weight - (weight ? 30 : 0);
      e.stun = weight ? 0.15 : 0;
      this.freeze = 0.045; this.shake = Math.max(this.shake, 2);
      this.spark(e.x + e.w / 2, e.y + e.h / 2, '#fff', 7, 110);
      EF.sfx('hit');
      if (e.hp <= 0) this.killEnemy(e);
    }
    /* How much of its loot an enemy still pays. Each repeat kill of the same placed
       enemy pays less; it recovers one step for every few minutes of play. */
    rewardShare(key) {
      const m = this.data.meta;
      const keep = clamp(Number(m.farmPercent), 0, 100) / 100;
      const wait = Math.max(0, Number(m.farmMinutes)) * 60;
      const k = this.save.kills[key] || { n: 0, at: this.save.playTime };
      const recovered = wait ? Math.floor((this.save.playTime - k.at) / wait) : k.n;
      const n = Math.max(0, k.n - recovered);
      this.save.kills[key] = { n: n + 1, at: this.save.playTime };
      return n ? Math.max(clamp(Number(m.farmFloor) || 0, 0, 100) / 100, Math.pow(keep, n)) : 1;
    }
    killEnemy(e) {
      e.dead = true;
      if (e.stolen) { this.save.coins += e.stolen; this.toast('Coins recovered'); }
      if (e.def.sound) EF.sfx('hit', e.def.sound);
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      this.spark(cx, cy, '#f2a14a', 16, 130);
      if (e.shade) {
        this.save.coins += this.save.shade ? this.save.shade.coins : 0;
        this.save.shade = null; this.toast('Coins reclaimed'); EF.sfx('get'); return;
      }
      const share = e.def.behavior === 'boss' ? 1 : e.summonedBy ? 0 : this.rewardShare(e.key); // minions pay nothing
      const coins = Math.floor((Number(e.def.coins) || 0) * share + Math.random() * 0.999);
      for (let i = 0; i < Math.min(30, coins); i++) {
        const value = i === 29 ? coins - 29 : 1;
        this.pickups.push({ x: cx - 3, y: cy - 3, w: 6, h: 6, vx: (Math.random() - 0.5) * 120, vy: -80 - Math.random() * 120, give: 'coins:' + value, wait: 0.35 });
      }
      /* A one-time drop counts as used only once it is picked up, so it cannot be lost. */
      const drop = (give, once) => this.pickups.push({ x: cx - 3, y: cy - 3, w: 6, h: 6, vx: 0, vy: -150, give, once, wait: 0.35 });
      const once = e.def.dropOnce && e.key ? 'type:' + e.key : null;
      const luck = once ? 1 : share;
      if (share >= 0 && luck && e.def.drop && !(once && this.save.once[once]) && Math.random() * 100 < (Number(e.def.dropChance) || 100) * luck) drop(e.def.drop, once);
      if (e.onceGive && e.key && !this.save.once['placed:' + e.key]) drop(e.onceGive, 'placed:' + e.key);
      if (e.def.behavior === 'boss') {
        this.save.bosses[e.key] = true; this.boss = null; this.shake = 10; this.shots = []; this.zones = []; this.fx = [];
        for (const o of this.enemies) if (o.summonedBy === e) o.dead = true;
        const raw = [e.defeatText, e.def.defeatText, this.data.meta.winText, 'Victory.'].find((v) => v && v.length);
        const pages = (Array.isArray(raw) ? raw : String(raw).split(/\n\s*\n/)).map((t) => t.trim()).filter(Boolean);
        this.boss = this.enemies.find((o) => !o.dead && o.def.behavior === 'boss') || null;
        this.openDialog(e.def.name, pages, () => { if (e.def.reward) this.give(e.def.reward); });
        if (this.run && this.allBossesDown()) this.run.done = true; // stops the clock
        this.writeSave();
      }
    }
    damage(n, fromX, hazard) {
      const p = this.player;
      if (p.inv > 0 && !hazard) return;
      p.hp -= n; p.inv = 1.2; p.healing = 0; p.swing = null; p.dash = 0;
      this.shake = 6; this.freeze = 0.1; EF.sfx('hurt');
      this.spark(p.x + 4, p.y + 6, '#e0603f', 12, 100);
      if (!hazard) { p.vx = (p.x + p.w / 2 < fromX ? -1 : 1) * 150; p.vy = -160; p.lock = 0.2; }
      if (p.hp <= 0) {
        p.hp = 0; this.state = 'dead'; this.deadT = 2; EF.sfx('die');
        const at = hazard ? p.safe : p;
        if (this.save.coins > 0) this.save.shade = { level: this.levelId, x: at.x, y: at.y - 2, coins: this.save.coins };
        this.save.coins = 0;
      }
    }
    respawn() {
      const p = this.player, b = this.save.bench;
      p.hp = this.maxHp; p.inv = 1; p.ember = 0;
      if (b && this.data.levels[b.level]) this.load(b.level, null, b);
      else this.load(this.opt.level || this.data.meta.startLevel, this.opt.spawn || this.data.meta.startSpawn, this.opt.at);
      this.writeSave();
      this.state = 'play';
    }

    /* Stun, root and hex work by changing what the controls do. */
    applyStatus(dt) {
      const s = this.player.status, held = this.input.held, pr = this.input.pressed;
      for (const k of Object.keys(s)) s[k] = Math.max(0, s[k] - dt);
      const block = (keys) => { for (const k of keys) { delete held[k]; delete pr[k]; } };
      if (s.confuse > 0) { const l = held.left; held.left = held.right; held.right = l; }
      if (s.root > 0) block(['left', 'right', 'jump', 'dash']);
      if (s.stun > 0) block(['left', 'right', 'up', 'down', 'jump', 'dash', 'attack', 'use', 'heal']);
    }
    /* Conjured blocks: real solid tiles that disappear again. */
    addTempBlock(tx, ty, sprite, seconds) {
      if (tx < 1 || ty < 1 || tx >= this.W - 1 || ty >= this.H || this.tiles[ty][tx] !== '.') return false;
      const box = { x: tx * T, y: ty * T, w: T, h: T };
      if (overlap(box, this.player) || this.enemies.some((e) => !e.dead && overlap(box, EF.hurtBox(this.data, e)))) return false;
      let ch = Object.keys(this.tileByChar).find((c) => this.tileByChar[c].temp && this.tileByChar[c].sprite === sprite);
      if (!ch) {
        ch = String.fromCharCode(0xe000 + Object.values(this.tileByChar).filter((t) => t.temp).length);
        this.tileByChar[ch] = { sprite, solid: true, temp: true, breakable: true };
      }
      this.tiles[ty][tx] = ch;
      this.temp.push({ tx, ty, ch, t: Number(seconds) || 3 });
      this.spark(tx * T + 8, ty * T + 8, '#d66fc2', 10, 60);
      return true;
    }
    updateTraps(dt) {
      for (const b of this.temp) {
        b.t -= dt;
        if (b.t <= 0 && this.tiles[b.ty][b.tx] === b.ch) { this.tiles[b.ty][b.tx] = '.'; this.spark(b.tx * T + 8, b.ty * T + 8, '#8a3f9c', 8, 50); }
      }
      this.temp = this.temp.filter((b) => b.t > 0);
      for (const m of this.mines) {
        m.t -= dt; m.arm -= dt;
        if (m.arm <= 0 && overlap(m, this.player)) {
          m.t = 0; this.spark(m.x + 5, m.y + 4, '#f2a14a', 20, 130); this.shake = 6; EF.sfx('break'); this.damage(m.damage, m.x + 5);
        }
      }
      this.mines = this.mines.filter((m) => m.t > 0);
    }

    /* NPCs that wander near where they were placed, and stop for the player. */
    updateRoamers(dt) {
      const p = this.player;
      for (const o of this.props) {
        const w = o.walk;
        if (!w) continue;
        const near = Math.abs(p.x + p.w / 2 - o.cx) < 22 && Math.abs(p.y + p.h - o.by) < 20;
        const range = Math.max(1, Number(w.npc.roamRange) || 3) * T;
        w.wait -= dt; w.vx = 0;
        if (!near && w.wait <= 0 && w.ground) {
          const ahead = w.dir > 0 ? w.x + w.w + 2 : w.x - 2;
          const floor = this.tileAt(Math.floor(ahead / T), Math.floor((w.y + w.h + 2) / T));
          const blocked = !floor || floor.hazard || !(floor.solid || floor.oneway) || this.boxHitsSolid(w.x + w.dir * 2, w.y, w.w, w.h - 1);
          const away = (w.x + w.w / 2 - w.home) * w.dir >= range;
          if (blocked || away) { w.dir = -w.dir; w.wait = 0.6 + Math.random() * 1.8; }
          else if (Math.random() < dt * 0.15) w.wait = 0.8 + Math.random() * 2;
          else w.vx = w.dir * (Number(w.npc.roamSpeed) || 22);
        }
        w.moving = !!w.vx; w.near = near;
        w.vy = Math.min(w.vy + this.data.player.gravity * dt, 330);
        this.move(w, dt);
        o.cx = w.x + w.w / 2; o.by = w.y + w.h; o.x = o.cx - 8; o.y = o.by - 16;
      }
    }

    /* ---------- enemies ---------- */
    updateEnemies(dt) {
      const p = this.player, grav = this.data.player.gravity;
      const px = p.x + p.w / 2, py = p.y + p.h / 2;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = e.def, cx = e.x + e.w / 2, cy = e.y + e.h / 2;
        const dist = Math.hypot(px - cx, py - cy), toward = px < cx ? -1 : 1;
        const sees = dist < (d.sight || 100);
        e.t += dt; e.flash = Math.max(0, e.flash - dt); e.stun = Math.max(0, (e.stun || 0) - dt);
        if (d.behavior === 'shade') { e.y += Math.sin(e.t * 3) * 0.15; continue; }
        if (d.behavior === 'custom') { if (EF.updateCustom) EF.updateCustom(this, e, dt); if (e.dead) continue; }
        else if (e.stun > 0 && d.behavior !== 'boss') {
          if (d.behavior !== 'flyer') e.vy += grav * dt;
          this.move(e, dt);
        } else if (d.behavior === 'flyer') {
          const tx = sees ? toward * d.speed : Math.sin(e.t) * d.speed * 0.4;
          const ty = sees ? clamp((py - cy) * 2, -d.speed, d.speed) : Math.cos(e.t * 2) * 14;
          e.vx = approach(e.vx, tx, 160 * dt); e.vy = approach(e.vy, ty, 160 * dt);
          e.face = toward; this.move(e, dt);
        } else if (d.behavior === 'turret') {
          e.vy += grav * dt; e.vx = 0; this.move(e, dt); e.face = toward;
          if (sees && e.t > d.fireDelay) { e.t = 0; this.shoot(cx + toward * 6, e.y + 3, px, py, d); }
        } else if (d.behavior === 'hopper') {
          e.vy += grav * dt;
          if (e.ground) {
            e.vx = 0;
            if (e.t > d.fireDelay) { e.t = 0; e.face = sees ? toward : -e.face; e.vx = e.face * d.speed; e.vy = -d.jump; }
          }
          const vx = e.vx; const r = this.move(e, dt); if (r.x && !e.ground) e.vx = -vx * 0.5;
        } else if (d.behavior === 'boss') { if (EF.updateBoss) EF.updateBoss(this, e, dt); }
        else { // walker and charger
          e.vy += grav * dt;
          let speed = d.speed;
          if (d.behavior === 'charger') {
            if (e.mode === 'idle' && sees && Math.abs(py - cy) < 24) { e.mode = 'wind'; e.t = 0; e.face = toward; }
            if (e.mode === 'wind') { speed = 0; if (e.t > 0.5) { e.mode = 'charge'; e.t = 0; } }
            if (e.mode === 'charge') { speed = d.speed * 3.2; if (e.t > 1.1) { e.mode = 'rest'; e.t = 0; } }
            if (e.mode === 'rest') { speed = 0; if (e.t > 0.8) e.mode = 'idle'; }
          }
          if (e.ground) {
            const ahead = e.face > 0 ? e.x + e.w + 1 : e.x - 1;
            const floor = this.tileAt(Math.floor(ahead / T), Math.floor((e.y + e.h + 2) / T));
            const ledge = !floor || floor.hazard || !(floor.solid || floor.oneway);
            if (ledge || this.boxHitsSolid(e.face > 0 ? e.x + 2 : e.x - 2, e.y, e.w, e.h - 1)) {
              if (e.mode === 'charge') { e.mode = 'rest'; e.t = 0; speed = 0; }
              else e.face = -e.face;
              if (ledge) speed = 0;
            }
            e.vx = e.face * speed;
          }
          this.move(e, dt);
        }
        if (this.hazardTouch(e) || e.y > this.H * T + 48) {
          if (d.behavior !== 'boss' && !(d.behavior === 'custom' && d.move === 'fly')) { e.dead = true; this.spark(cx, cy, '#f2a14a', 10, 80); continue; }
        }
        const hb = EF.hurtBox(this.data, e);
        if (d.damage && !e.hidden && overlap(p, { x: hb.x + 1, y: hb.y + 1, w: hb.w - 2, h: hb.h - 2 })) {
          if (p.shield && Math.sign(cx - (p.x + p.w / 2)) === p.face) { p.vx = -p.face * 90; p.lock = 0.1; e.vx = p.face * 60 * (d.weight || 0); e.stun = 0.2; }
          else this.damage(d.damage, cx);
        }
      }
      this.enemies = this.enemies.filter((e) => !e.dead);
    }
    shoot(x, y, tx, ty, d) {
      const a = Math.atan2(ty - y, tx - x);
      this.shots.push({ x: x - 3, y: y - 3, w: 6, h: 6, vx: Math.cos(a) * d.shotSpeed, vy: Math.sin(a) * d.shotSpeed, damage: d.damage, life: 3, sprite: 'seed' });
      EF.sfx('shoot');
    }
    updateShots(dt) {
      for (const s of this.shots) {
        if (s.delay > 0) { s.delay -= dt; continue; }
        if (s.g) s.vy += s.g * dt;
        if (s.tick) s.tick(s, dt);
        if (s.trail && Math.random() < 0.5) this.particles.push({ x: s.x + s.w / 2, y: s.y + s.h / 2, vx: 0, vy: 0, life: 0.25, color: s.trail, size: 2, g: 0 });
        if (s.homing && !s.friendly) {
          const a = Math.atan2(this.player.y + 7 - s.y - 4, this.player.x + 4 - s.x - 4);
          s.vx = approach(s.vx, Math.cos(a) * s.homing, 140 * dt); s.vy = approach(s.vy, Math.sin(a) * s.homing, 140 * dt);
        }
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        if (s.bounce && this.boxHitsSolid(s.x + 1, s.y + 1, s.w - 2, s.h - 2)) { // step back and rebound
          s.x -= s.vx * dt; s.y -= s.vy * dt;
          if (this.boxHitsSolid(s.x + 1, s.y + s.vy * dt + 1, s.w - 2, s.h - 2)) s.vy *= -0.65; else s.vx = -s.vx;
        } else if (!s.ghost && this.boxHitsSolid(s.x + 1, s.y + 1, s.w - 2, s.h - 2)) {
          s.life = 0;
          const tx = Math.floor((s.x + s.w / 2 + Math.sign(s.vx) * 5) / T), ty = Math.floor((s.y + s.h / 2) / T);
          const t = this.tileAt(tx, ty);
          if (s.friendly && t && t.breakable) {
            this.tiles[ty][tx] = '.';
            (this.save.broken[this.levelId] = this.save.broken[this.levelId] || []).push(tx + ',' + ty);
            EF.sfx('break');
          }
          this.spark(s.x + 3, s.y + 3, '#f2a14a', 5, 60);
        }
        if (s.blast && !s.friendly && (s.life <= 0 || overlap(s, this.player))) {
          s.life = 0;
          const bx = s.x + 4, by = s.y + 4, r = s.blast;
          this.spark(bx, by, '#f2a14a', 22, 140); this.shake = 5; EF.sfx('break');
          this.zones.push({ x: bx - r, y: by - r, w: r * 2, h: r * 2, warn: 0, active: 0.08, damage: s.damage, color: '#f2a14a' });
          continue;
        }
        if (s.life <= 0) continue;
        if (s.friendly) {
          const e = this.enemies.find((en) => !en.dead && !en.hidden && overlap(s, EF.hurtBox(this.data, en)));
          if (e) { s.life = 0; this.hurtEnemy(e, s.damage, Math.sign(s.vx) * s.knockback, 0); }
        } else if (overlap(s, this.player)) {
          if (this.player.shield) { s.friendly = true; s.vx = -s.vx; s.vy = -s.vy; s.damage = 10; s.knockback = 80; EF.sfx('hit'); }
          else { s.life = 0; this.damage(s.damage, s.x + s.w / 2); }
        }
      }
      this.shots = this.shots.filter((s) => s.life > 0);
    }
    updatePickups(dt) {
      const p = this.player;
      for (const it of this.pickups) {
        if (!it.fixed) {
          it.wait -= dt;
          it.vy = Math.min(it.vy + 600 * dt, 260);
          const vx = it.vx, vy = it.vy, r = this.move(it, dt);
          if (r.x) it.vx = -vx * 0.6;
          if (r.y > 0) { it.vy = vy > 60 ? -vy * 0.4 : 0; it.vx = vx * 0.8; }
          const dx = p.x + 4 - it.x - 3, dy = p.y + 7 - it.y - 3, d = Math.hypot(dx, dy);
          if (it.wait <= 0 && d < 36 + this.bonus('magnet') && d > 1) { it.x += (dx / d) * 150 * dt; it.y += (dy / d) * 150 * dt; }
          if (it.wait > 0) continue;
        }
        const mag = this.bonus('magnet'), mx = p.x + 4 - it.x - it.w / 2, my = p.y + 7 - it.y - it.h / 2, md = Math.hypot(mx, my);
        if (it.fixed && mag && it.give.startsWith('coins:') && md < mag && md > 1) { it.x += mx / md * 130 * dt; it.y += my / md * 130 * dt; }
        if (overlap(p, it)) {
          it.taken = true;
          if (it.key) this.save.taken[it.key] = true;
          if (it.once) this.save.once[it.once] = true;
          this.give(it.give);
          if (this.state !== 'play') break;
        }
      }
      this.pickups = this.pickups.filter((i) => !i.taken);

      this.updateGates();
    }

    /* A gate opens when it is touched from any side and the player has what it asks for. */
    updateGates() {
      const p = this.player;
      const strips = [
        { x: p.x - 2, y: p.y + 1, w: p.w + 4, h: p.h - 2 },  // left and right
        { x: p.x + 1, y: p.y - 2, w: p.w - 2, h: p.h + 4 }   // above and below
      ];
      for (const r of strips) {
        for (let ty = Math.floor(r.y / T); ty <= Math.floor((r.y + r.h) / T); ty++) {
          for (let tx = Math.floor(r.x / T); tx <= Math.floor((r.x + r.w) / T); tx++) {
            const t = ty >= 0 && this.tiles[ty] && this.tileByChar[this.tiles[ty][tx]];
            if (!t || !(t.locked || t.needs)) continue;
            const key = t.locked ? this.save.tools.find((id) => this.isKey(id)) : null;
            if ((t.locked && !key) || (t.needs && !this.meets(t.needs))) {
              if (!(this.toastT > 0)) this.toast(t.needs ? this.needText(t.needs) : 'Locked');
              continue;
            }
            if (!t.keeps) { // one door, one payment
              if (t.needs) this.spend(t.needs);
              // a key named by "needs" already paid for this door
              if (key && !(t.needs && t.needs === 'tool:' + key)) this.useKey(key);
            }
            this.openGate(tx, ty);
          }
        }
      }
    }
    openGate(tx, ty) {
      const ch = this.tiles[ty][tx], stack = [[tx, ty]];
      const broken = (this.save.broken[this.levelId] = this.save.broken[this.levelId] || []);
      while (stack.length) {
        const [x, y] = stack.pop();
        if (!this.tiles[y] || this.tiles[y][x] !== ch) continue;
        this.tiles[y][x] = '.';
        broken.push(x + ',' + y);
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      EF.sfx('get'); this.toast('Gate opened');
    }

    spark(x, y, color, n, speed, lift) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = Math.random() * speed;
        this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + (lift || 0), life: 0.2 + Math.random() * 0.3, color, size: Math.random() < 0.3 ? 2 : 1, g: 200 });
      }
    }
    updateParticles(dt) {
      for (const q of this.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt; q.life -= dt; }
      this.particles = this.particles.filter((q) => q.life > 0);
    }

    /* ---------- dialog & shop ---------- */
    updateDialog(dt) {
      const d = this.dialog, pr = this.input.pressed, full = d.pages[d.page].length;
      const before = Math.floor(d.chars / 3);
      d.chars = Math.min(full, d.chars + dt * 45);
      if (Math.floor(d.chars / 3) !== before) EF.sfx('talk');
      if (pr.jump || pr.attack || pr.up || pr.start) {
        if (d.chars < full) d.chars = full;
        else if (++d.page >= d.pages.length) { this.state = 'play'; this.dialog = null; this.player.buffer = 0; if (d.after) d.after(); this.nextDialog(); }
        else d.chars = 0;
      }
    }
    updateShop() {
      const pr = this.input.pressed, s = this.shop, list = s.npc.shop;
      if (pr.up) s.sel = (s.sel + list.length) % (list.length + 1);
      if (pr.down) s.sel = (s.sel + 1) % (list.length + 1);
      if (pr.pause || pr.dash) { this.state = 'play'; return; }
      if (pr.jump || pr.attack || pr.start) {
        if (s.sel === list.length) { this.state = 'play'; this.player.buffer = 0; return; }
        const item = list[s.sel];
        if (this.soldOut(item, s.sel)) return;
        const price = this.priceOf(item, s.sel), key = this.shopKey(item, s.sel);
        if (this.save.coins < price) { EF.sfx('hit'); this.toast('Not enough coins'); this.toastT = 1.6; return; }
        this.save.coins -= price;
        const [kind, id] = item.give.split(':');
        this.save.bought[key] = (this.save.bought[key] || 0) + 1;
        if (kind === 'item' && (this.data.items[id] || {}).effect === 'lootbox') { this.openLoot(id); return; } // buy as many as you like
        if (!item.repeat) this.save.taken[key] = true;
        this.give(item.give, true);
        this.writeSave();
      }
    }
    shopKey(item, i) { return 'shop:' + this.shop.npc.name + ':' + i + ':' + item.give; }
    /* Repeat purchases can cost more each time, by a flat amount or a percentage. */
    priceOf(item, i) {
      const base = Number(item.price) || 0, [kind, id] = item.give.split(':');
      const repeats = item.repeat || (kind === 'item' && (this.data.items[id] || {}).effect === 'lootbox');
      const n = this.save.bought[this.shopKey(item, i)] || 0, step = Number(item.step) || 0;
      if (!repeats || !item.rises || !n) return base;
      return Math.min(999999, Math.round(item.stepType === 'percent' ? base * Math.pow(1 + step / 100, n) : base + step * n));
    }
    soldOut(item, i) {
      const [kind, id] = item.give.split(':');
      if (kind === 'weapon') return this.save.weapons.includes(id);
      if (kind === 'tool') return !this.isKey(id) && this.save.tools.includes(id);
      return !item.repeat && !!this.save.taken[this.shopKey(item, i)];
    }
    itemName(spec) {
      const [kind, id] = spec.split(':');
      if (kind === 'heart') return 'Heart vessel';
      if (kind === 'coins') return id + ' coins';
      const item = ({ tool: this.data.tools, weapon: this.data.weapons, item: this.data.items }[kind] || {})[id];
      return item ? item.name : spec;
    }

    /* ---------- camera & drawing ---------- */
    centerCamera(snap, dt) {
      const p = this.player;
      const lw = this.W * T, lh = this.H * T;
      const tx = lw <= W ? (lw - W) / 2 : clamp(p.x + p.w / 2 + p.face * 24 - W / 2, 0, lw - W);
      const ty = lh <= H ? (lh - H) / 2 : clamp(p.y + p.h / 2 - H * 0.56, 0, lh - H);
      const k = snap ? 1 : 1 - Math.pow(0.002, dt);
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (ty - this.cam.y) * k;
    }

    drawBackground(cx, cy) {
      const maxY = Math.max(0, this.H * T - H);
      EF.drawBackdrop(this.g, this.data, this.level, cx, cy === undefined ? maxY : cy, maxY, this.time);
    }

    /* Enemy sprites squash, stretch, lean and spin so that attacks read as motion. */
    drawEnemy(e, x, y, frame) {
      const g = this.g, d = e.def, now = this.time;
      const a = e.anim || (e.anim = { ground: e.ground, vy: 0, landAt: -9, popAt: -9, atk: null, started: false, atkAt: 0 });
      if (e.atk !== a.atk) { e.spin = 0; a.atk = e.atk; a.started = false; a.atkAt = now; a.total = e.atk ? Math.max(0.01, e.atk.windup) : 0; }
      if (e.atk && e.atk.started && !a.started) { a.started = true; a.popAt = now; }
      if (e.ground && !a.ground && a.vy > 90) a.landAt = now;
      a.ground = e.ground; a.vy = e.vy;

      let sprite = d.sprite;
      if (d.animFps > 0 && !e.atk) frame = now * d.animFps;
      if (d.attackSprite && e.atk && this.data.sprites[d.attackSprite]) { // plays once from the wind-up, then holds
        sprite = d.attackSprite;
        frame = Math.min(this.data.sprites[sprite].frames.length - 1, Math.floor((now - a.atkAt) * (d.animFps > 0 ? d.animFps : 10)));
      }
      let sx = 1, sy = 1, rot = 0;
      if (d.smooth !== false) {
        const pop = 1 - (now - a.popAt) / 0.2, land = 1 - (now - a.landAt) / 0.18;
        if (e.atk && !e.atk.started) { // crouch before striking
          const k = Math.max(0, Math.min(1, 1 - e.atk.windup / a.total));
          sx += 0.22 * k; sy -= 0.22 * k; x += Math.sin(now * 55) * k;
        } else if (pop > 0) { sx -= 0.18 * pop; sy += 0.28 * pop; }
        if (land > 0) { sx += 0.25 * land; sy -= 0.22 * land; }
        else if (!e.ground && !e.flying && d.move !== 'fly' && d.behavior !== 'flyer') { const k = Math.min(0.16, Math.abs(e.vy) / 1500); sx -= k * 0.7; sy += k; }
        if (d.behavior === 'flyer' || d.move === 'fly' || d.movement === 'float') rot = Math.max(-0.25, Math.min(0.25, e.vx / 450));
        if (e.flash > 0) { sx += 0.1; sy -= 0.1; }
      }
      const spinning = e.atk && e.spin;
      const tint = e.flash > 0 || (e.casting && Math.floor(now * 14) % 2) ? '#fff' : null;
      if (!spinning && !rot && sx === 1 && sy === 1) return EF.drawSprite(g, this.data, sprite, x, y, { frame, flip: e.face < 0, tint });
      const s = this.data.sprites[sprite], n = s ? s.frames.length : 1;
      const c = EF.frameCanvas(this.data, sprite, Math.floor(frame) % n, e.face < 0, tint);
      g.save();
      g.translate(Math.round(x), Math.round(y));
      g.scale(sx, sy);
      if (spinning) { const turn = Math.cos(e.spin); g.scale(Math.abs(turn) < 0.15 ? 0.15 : turn, 1); } // turns like a top
      else if (rot) { g.translate(0, -c.height / 2); g.rotate(rot); g.translate(0, c.height / 2); }
      g.drawImage(c, -Math.round(c.width / 2), -c.height);
      g.restore();
    }

    drawTiles(rows, cx, cy) {
      const g = this.g, anim = Math.floor(this.time * 6);
      for (let ty = Math.max(0, Math.floor(cy / T)); ty <= Math.min(this.H - 1, Math.floor((cy + H) / T)); ty++) {
        for (let tx = Math.max(0, Math.floor(cx / T)); tx <= Math.min(this.W - 1, Math.floor((cx + W) / T)); tx++) {
          const ch = rows[ty] && rows[ty][tx];
          const t = ch && this.tileByChar[ch];
          if (!t) continue;
          const s = this.data.sprites[t.sprite];
          g.drawImage(EF.frameCanvas(this.data, t.sprite, s ? anim % s.frames.length : 0), tx * T - cx, ty * T - cy);
        }
      }
    }

    draw() {
      const g = this.g;
      if (this.state === 'title') return this.drawTitle();
      if (this.state === 'slots') return this.drawSlots();
      if (this.state === 'finished') return this.drawFinished();
      const p = this.player, data = this.data;
      const sx = this.shake ? (Math.random() - 0.5) * this.shake : 0;
      const sy = this.shake ? (Math.random() - 0.5) * this.shake : 0;
      const cx = Math.round(this.cam.x + sx), cy = Math.round(this.cam.y + sy);
      this.drawBackground(cx, cy);
      if (this.level.back) this.drawTiles(this.backRows, cx, cy);
      this.drawTiles(this.tiles, cx, cy);

      for (const o of this.props) {
        let sprite = o.type;
        if (o.type === 'npc') sprite = (data.npcs[o.ref] || {}).sprite;
        const w = o.walk;
        const walking = w && w.moving;
        const hop = walking ? Math.floor(this.time * 8) % 2 : 0;
        const flip = o.type === 'npc' && (w && !w.near ? w.dir < 0 : p.x < o.cx);
        EF.drawSprite(g, data, sprite, o.cx - cx, o.by - cy - hop, { frame: this.time * (o.type === 'bench' ? 6 : walking ? 8 : 1.5), flip });
      }
      for (const it of this.pickups) {
        const [kind, id] = it.give.split(':');
        const bob = it.fixed ? Math.sin(this.time * 4 + it.x) * 2 : 0;
        let sprite = 'coin';
        if (kind === 'tool') sprite = (data.tools[id] || {}).sprite;
        else if (kind === 'weapon') sprite = (data.weapons[id] || {}).sprite;
        else if (kind === 'item') sprite = (data.items[id] || {}).sprite;
        else if (kind === 'heart') sprite = 'heart';
        EF.drawSprite(g, data, sprite, it.x + it.w / 2 - cx, it.y + it.h - cy + bob + (sprite === 'coin' ? 1 : 0), { frame: this.time * 8 });
      }
      for (const m of this.mines) EF.drawSprite(g, data, m.sprite, m.x + 5 - cx, m.y + 8 - cy, { frame: m.arm > 0 ? 0 : this.time * 4 });
      for (const e of this.enemies) {
        if (e.hidden) continue;
        const d = e.def;
        let frame = e.t * 6;
        if (d.behavior === 'custom') frame = e.casting || e.atk ? 1 : d.move === 'still' ? 0 : this.time * 5;
        if (d.behavior === 'turret') frame = e.t > d.fireDelay - 0.35 ? 1 : 0;
        if (d.behavior === 'boss') frame = e.casting ? 2 : Math.floor(this.time * 4) % 2;
        if (d.behavior === 'hopper') frame = e.ground ? (e.t > d.fireDelay - 0.3 ? 1 : 0) : 0;
        const wind = e.mode === 'wind' ? Math.sin(this.time * 60) : 0;
        const bottom = e.y + e.h + (d.behavior === 'flyer' ? 2 : 0);
        this.drawEnemy(e, e.x + e.w / 2 - cx + wind, bottom - cy, frame);
        if (e.shielded) { const b = EF.hurtBox(data, e); g.strokeStyle = '#a8ecf2'; g.lineWidth = 1; g.strokeRect(Math.round(b.x - cx) - 2.5, Math.round(b.y - cy) - 2.5, b.w + 5, b.h + 5); }
      }

      for (const b of this.bombs) EF.drawSprite(g, data, 'bomb', b.x + 4 - cx, b.y + 9 - cy, { frame: b.fuse < 0.5 ? this.time * 16 : this.time * 4 });
      if (p.grapple) {
        g.fillStyle = '#d9a56b';
        const ax = p.x + p.w / 2, ay = p.y + 4;
        for (let k = 0; k <= 1; k += 0.03) g.fillRect(Math.round(ax + (p.grapple.x - ax) * k - cx), Math.round(ay + (p.grapple.y - ay) * k - cy), 1, 1);
      }
      this.drawGhost(cx, cy);
      if (this.state !== 'dead') {
        const { id, frame } = this.heroPose();
        if (!(p.inv > 0 && Math.floor(this.time * 20) % 2)) {
          const hx = p.x + p.w / 2 - cx, hy = p.y + p.h - cy;
          if (this.drawGear) this.drawGear(true, hx, hy);
          EF.drawSprite(g, data, id, hx, hy, { frame, flip: p.face < 0 });
          if (this.drawGear) this.drawGear(false, hx, hy);
        }
        if (p.swing) this.drawSwing(p.swing, cx, cy);
        if (p.shield) EF.drawSprite(g, data, this.gadget.tool.sprite, p.x + p.w / 2 + p.face * 8 - cx, p.y + p.h + 1 - cy, { flip: p.face < 0 });
        if (p.pound) { g.fillStyle = '#fff'; for (const o of [-3, 2, 9]) g.fillRect(Math.round(p.x + o - cx), Math.round(p.y - 8 - cy), 1, 7); }
      }
      if (EF.drawZones) EF.drawZones(this, cx, cy);
      for (const s of this.shots) EF.drawSprite(g, data, s.sprite, s.x + s.w / 2 - cx, s.y + s.h / 2 + 4 - cy, { frame: this.time * 12, flip: s.vx < 0 });
      if (this.state !== 'loot') for (const q of this.particles) { g.fillStyle = q.color; g.fillRect(Math.round(q.x - cx), Math.round(q.y - cy), q.size, q.size); }

      if (this.level.front) this.drawTiles(this.frontRows, cx, cy);
      if (this.level.dark) this.drawDarkness(cx, cy);
      const ail = [['stun', 'STUNNED'], ['root', 'SNARED'], ['confuse', 'HEXED'], ['slow', 'CHILLED']].find(([k]) => p.status[k] > 0);
      if (ail && this.state === 'play') this.plate(ail[1], p.x + p.w / 2 - cx, p.y - cy - 12);
      if (this.state === 'play' && p.ground) {
        const o = this.props.find((q) => overlap(p, q));
        if (o) this.plate(o.type === 'bench' ? 'UP: REST' : o.type === 'sign' ? 'UP: READ' : 'UP: TALK', o.cx - cx, o.by - cy - 30);
      }
      this.drawHud();
      if (this.run) this.plate(this.clock(this.run.time), W / 2, 12);
      if (this.fade > 0) { g.fillStyle = 'rgba(0,0,0,' + Math.min(1, this.fade * 3) + ')'; g.fillRect(0, 0, W, H); }
      if (this.state === 'dialog') this.drawDialog();
      if (this.state === 'shop') this.drawShop();
      if (this.state === 'ask') this.drawAsk();
      if (this.state === 'loot') this.drawLoot();
      if (this.sleep > 0) {
        g.fillStyle = 'rgba(4,3,10,' + clamp(Math.min(this.sleep, 1.6 - this.sleep) * 3, 0, 1) + ')'; g.fillRect(0, 0, W, H);
        this.center('RESTING', 78, '#f2a14a', 2);
        this.center('Z'.repeat(1 + Math.floor(this.time * 3) % 3), 96, '#d8d6e8');
      }
      if (this.state === 'pause') {
        g.fillStyle = 'rgba(8,6,16,.8)'; g.fillRect(0, 0, W, H);
        this.center('PAUSED', 26, '#ffe07a', 3);
        ['ARROWS/WASD  MOVE', 'SPACE/Z  JUMP    DOWN  DROP', 'X/J  STRIKE (WITH UP/DOWN TO AIM)', 'SHIFT/C  DASH', 'HOLD F  HEAL', 'Q/E  WEAPON   G  USE GADGET   R  SWAP GADGET'].forEach((l, i) => this.center(l, 56 + i * 10, '#d8d6e8'));
        const gap = Math.min(20, 300 / Math.max(1, this.save.tools.length));
        this.save.tools.forEach((id, i) => { const t = data.tools[id]; if (t) EF.drawSprite(g, data, t.sprite, W / 2 - (this.save.tools.length - 1) * gap / 2 + i * gap, 144); });
        this.center(this.opt.playtest ? 'ESC: RESUME' : this.run ? 'ESC: RESUME    X: QUIT RUN' : 'ESC: RESUME    X: SAVE AND QUIT', 160, '#a39fbc');
      }
      if (this.state === 'dead') {
        g.fillStyle = 'rgba(0,0,0,' + clamp(1 - this.deadT / 1.5, 0, 0.9) + ')'; g.fillRect(0, 0, W, H);
        this.center('THE FLAME GUTTERS', 80, '#e0603f', 2);
      }
    }

    drawSwing(s, cx, cy) {
      const g = this.g, p = this.player, r = s.reach;
      const ox = p.x + p.w / 2 - cx, oy = p.y + p.h / 2 - cy;
      const base = Math.atan2(s.aim.y, s.aim.x), k = Math.min(1, s.t / 0.1);
      const spread = Math.min(1.5, s.wp.size / r * 1.3);
      g.fillStyle = this.data.palette[EF.CHARS.indexOf(s.wp.color || '6')] || '#fff';
      for (let a = -spread; a <= -spread + 2 * spread * k; a += 0.08) {
        for (let d = r - 5; d <= r; d += 2) g.fillRect(Math.round(ox + Math.cos(base + a) * d), Math.round(oy + Math.sin(base + a) * d), 2, 2);
      }
      const a = base - spread + 2 * spread * k;
      g.fillStyle = '#fff';
      for (let d = 8; d <= r; d += 2) g.fillRect(Math.round(ox + Math.cos(a) * d), Math.round(oy + Math.sin(a) * d), 2, 2);
    }

    drawDarkness(cx, cy) {
      const c = this.darkCanvas.getContext('2d');
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, W, H);
      c.fillStyle = 'rgba(4,3,10,.93)'; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'destination-out';
      const hole = (x, y, r) => { // stepped rings keep the retro look
        c.fillStyle = 'rgba(0,0,0,.45)';
        for (const k of [1, 0.82, 0.64]) { c.beginPath(); c.arc(Math.round(x), Math.round(y), r * k, 0, Math.PI * 2); c.fill(); }
      };
      const p = this.player;
      hole(p.x + 4 - cx, p.y + 7 - cy, (this.has('light') ? 105 : 52) + this.bonus('lightRadius'));
      const scan = (rows) => {
        if (!rows) return;
        for (let ty = Math.max(0, Math.floor(cy / T) - 4); ty < Math.min(this.H, (cy + H) / T + 4); ty++)
          for (let tx = Math.max(0, Math.floor(cx / T) - 4); tx < Math.min(this.W, (cx + W) / T + 4); tx++) {
            const t = this.tileByChar[rows[ty] && rows[ty][tx]];
            if (t && t.light) hole(tx * T + 8 - cx, ty * T + 8 - cy, t.light + Math.sin(this.time * 8 + tx) * 2);
          }
      };
      scan(this.level.back); scan(this.tiles); scan(this.level.front);
      for (const o of this.props) if (o.type === 'bench') hole(o.cx - cx, o.by - 8 - cy, 60);
      for (const it of this.pickups) if (it.fixed) hole(it.x + 7 - cx, it.y + 7 - cy, 22);
      for (const s of this.shots) hole(s.x + 3 - cx, s.y + 3 - cy, 20);
      this.g.drawImage(this.darkCanvas, 0, 0);
    }

    plate(str, x, y) {
      const w = EF.textWidth(str) + 6;
      this.g.fillStyle = '#0d0b14'; this.g.fillRect(Math.round(x - w / 2), Math.round(y - 2), w, 9);
      EF.text(this.g, str, x - w / 2 + 3, y, '#ffe07a');
    }
    center(str, y, color, scale) { EF.text(this.g, str, (W - EF.textWidth(str, scale)) / 2, y, color, scale); }
    box(x, y, w, h) {
      const g = this.g;
      g.fillStyle = '#0d0b14'; g.fillRect(x, y, w, h);
      g.fillStyle = '#d8d6e8'; g.fillRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle = '#1c1a2e'; g.fillRect(x + 3, y + 3, w - 6, h - 6);
    }

    drawHud() {
      const g = this.g, p = this.player;
      for (let i = 0; i < this.maxHp; i++) EF.drawSprite(g, this.data, 'heart', 13 + i * 12, 19, { tint: i < p.hp ? null : '#2e2a47' });
      g.fillStyle = '#0d0b14'; g.fillRect(6, 21, 52, 6);
      g.fillStyle = p.ember >= this.data.player.healCost ? '#ffe07a' : '#a86c3c';
      g.fillRect(7, 22, Math.round(p.ember / 99 * 50), 4);
      EF.drawSprite(g, this.data, 'coin', 10, 37);
      EF.text(g, this.save.coins, 17, 31, '#ffe07a');
      let row = 47;
      for (const [id, it] of Object.entries(this.data.items)) {
        if (!it.hud || !this.count(id)) continue;
        EF.drawSprite(g, this.data, it.sprite, 12, row + 8);
        EF.text(g, this.count(id), 22, row, '#f3d5a8'); row += 15;
      }
      for (const id of this.save.tools) {
        if (!this.isKey(id)) continue;
        EF.drawSprite(g, this.data, this.data.tools[id].sprite, 12, row + 8);
        EF.text(g, this.keyCount(id), 22, row, '#f3d5a8'); row += 15;
      }
      // cooling tools, draining as they recharge
      let at = W - 24;
      for (const [ability, left] of Object.entries(p.cd || {})) {
        const t = this.owned().find((o) => o.ability === ability || o.ability2 === ability), total = this.cooldownFor(ability);
        if (!t || left <= 0 || total < 0.5) continue;
        this.box(at, 36, 20, 20);
        EF.drawSprite(g, this.data, t.sprite, at + 10, 54);
        g.fillStyle = 'rgba(13,11,20,.7)'; g.fillRect(at + 1, 37, 18, Math.ceil(18 * Math.min(1, left / total)));
        const label = String(Math.ceil(left));
        EF.text(g, label, at + 10 - EF.textWidth(label) / 2, 44, '#fff');
        at -= 22;
      }
      const gad = this.gadget;
      if (gad) { this.box(W - 50, 4, 22, 22); EF.drawSprite(g, this.data, gad.tool.sprite, W - 39, 23); EF.text(g, 'G', W - 41, 28, '#a39fbc'); }
      const wp = this.weapon;
      if (wp) { this.box(W - 26, 4, 22, 22); EF.drawSprite(g, this.data, wp.sprite, W - 15, 23); }
      if (this.boss) {
        g.fillStyle = '#0d0b14'; g.fillRect(60, H - 14, 200, 7);
        g.fillStyle = '#e0603f'; g.fillRect(61, H - 13, Math.max(0, Math.round(198 * this.boss.hp / this.boss.def.hp)), 5);
        this.center(this.boss.def.name, H - 22, '#f3d5a8');
      }
      if (this.banner > 0 && this.state === 'play') this.center(this.level.name, 34, this.banner < 0.5 ? '#716b8f' : '#fff', 2);
      if (this.toastT > 0) this.plate(this.toastMsg, W / 2, H - 34);
    }
    drawDialog() {
      const d = this.dialog, y = H - 62;
      this.box(8, y, W - 16, 56);
      if (d.speaker) EF.text(this.g, d.speaker, 16, y + 8, '#ffe07a');
      let left = Math.floor(d.chars);
      EF.wrap(d.pages[d.page], 70).slice(0, 5).forEach((line, i) => {
        EF.text(this.g, line.slice(0, Math.max(0, left)), 16, y + 18 + i * 7, '#fff'); left -= line.length + 1;
      });
      if (d.chars >= d.pages[d.page].length && Math.floor(this.time * 3) % 2) EF.text(this.g, '>', W - 20, y + 45, '#ffe07a');
    }
    drawShop() {
      const s = this.shop, list = s.npc.shop;
      const rows = list.length + 1, seen = Math.min(rows, 10); // the last row is "Leave"
      const first = clamp(s.sel - 5, 0, rows - seen);
      this.box(50, 14, 220, 28 + seen * 12);
      EF.text(this.g, s.npc.name, 60, 22, '#ffe07a');
      for (let n = 0; n < seen; n++) {
        const i = first + n, item = list[i], y = 36 + n * 12, on = i === s.sel;
        const sold = item && this.soldOut(item, i), color = sold ? '#4a4568' : on ? '#fff' : '#a39fbc';
        EF.text(this.g, (on ? '> ' : '  ') + (item ? this.itemName(item.give) : 'Leave'), 60, y, color);
        if (item) EF.text(this.g, sold ? 'SOLD' : this.priceOf(item, i) + 'C', 230, y, color);
      }
      this.g.fillStyle = '#ffe07a'; // scroll arrows
      const arrow = (y, dir) => { for (let k = 0; k < 3; k++) this.g.fillRect(260 - k, y + k * dir, 1 + k * 2, 1); };
      if (first > 0) arrow(37, 1);
      if (first + seen < rows) arrow(39 + (seen - 1) * 12, -1);
    }
    drawTitle() {
      const g = this.g, m = this.data.meta;
      this.level = this.data.levels[m.startLevel] || Object.values(this.data.levels)[0];
      this.drawBackground(this.time * 14);
      const scale = Math.max(2, Math.min(6, Math.floor(300 / (m.title.length * 4))));
      this.center(m.title, 36, '#a8323a', scale);
      EF.text(g, m.title, (W - EF.textWidth(m.title, scale)) / 2, 34, '#ffe07a', scale);
      this.center(m.subtitle || '', 68, '#d8d6e8');
      EF.drawSprite(g, this.data, this.data.player.sprites.run, W / 2, 112, { frame: this.time * 10 });
      ['PLAY', 'SPEEDRUN'].forEach((label, i) => this.center((i === this.menu ? '> ' : '') + label, 126 + i * 12, i === this.menu ? '#fff' : '#716b8f'));
      const best = this.bestTime();
      if (best) this.center('BEST RUN  ' + this.clock(best), 160, '#a39fbc');
    }
  }
  EF.Game = Game;
})(window.EF = window.EF || {});
