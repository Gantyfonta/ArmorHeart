/* Shared by the game and the editor: sprite rendering, pixel font, data loading. */
(function (EF) {
  'use strict';
  EF.TILE = 16;
  // one character per palette colour; the extra letters leave room for custom colours
  EF.CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ' +
    Array.from({ length: 192 }, (_, i) => String.fromCharCode(0xc0 + i)).join('') +
    Array.from({ length: 20000 }, (_, i) => String.fromCharCode(0x4e00 + i)).join('');
  /* A one-character ID for a new tile. Plain letters first, then thousands of spares. */
  EF.freeTileChar = (used) => {
    for (const c of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@$&*+?!%:;<>-_{}[]()/') if (!used.has(c)) return c;
    for (let code = 0x4e00; code < 0x9e00; code++) if (!used.has(String.fromCharCode(code))) return String.fromCharCode(code);
  };
  EF.DRAFT_KEY = 'emberforge.draft';
  EF.BEHAVIORS = ['custom', 'walker', 'hopper', 'flyer', 'turret', 'charger', 'boss'];
  EF.ABILITIES = ['dash', 'walljump', 'doublejump', 'light', 'key', 'none'];
  EF.THEMES = {
    cavern: { sky: '#141224', far: '#1f1c36', near: '#2a2645', mote: '#716b8f' },
    moss:   { sky: '#0c1a1f', far: '#123038', near: '#19444a', mote: '#6fd6b0' },
    ember:  { sky: '#1c0f16', far: '#341722', near: '#4e202a', mote: '#f2a14a' },
    night:  { sky: '#0d1330', far: '#1d2a55', near: '#1d3a6b', mote: '#a8ecf2' },
    dusk:   { sky: '#2a1840', far: '#4b2360', near: '#5a2a55', mote: '#ffe07a' }
  };

  EF.clone = (o) => JSON.parse(JSON.stringify(o));

  /* Parse an exported game.js or plain .json without executing it. */
  EF.parseProject = function (text) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < 0) throw new Error('No project data found in file.');
    const data = JSON.parse(text.slice(start, end + 1));
    for (const key of ['meta', 'player', 'palette', 'sprites', 'tiles', 'enemies', 'weapons', 'tools', 'npcs', 'texts', 'levels']) {
      if (!data[key]) throw new Error('Not an Emberforge project: missing "' + key + '".');
    }
    return data;
  };
  /* Add built-in extras to a project once. Existing entries are never overwritten. */
  EF.upgrade = function (data) {
    data.items = data.items || {};
    data.packs = data.packs || [];
    data.audio = data.audio || { music: [], sfx: [] };
    data.sounds = data.sounds || {};
    const m = data.meta;
    for (const L of Object.values(data.levels)) if (!L.front) L.front = Array(L.height).fill('.'.repeat(L.width));
    for (const e of Object.values(data.enemies)) if (e.behavior === 'boss' && !e.attacks) e.attacks = [{ type: 'leap' }, { type: 'charge' }, { type: 'spread' }];
    if (m.farmPercent === undefined) Object.assign(m, { farmPercent: 50, farmMinutes: 4, farmFloor: 0 });
    for (const pack of [window.EF_PACK, window.EF_PACK3, window.EF_PACK4]) if (pack && !data.packs.includes(pack.id)) EF.addPack(data, pack);
    return data;
  };
  EF.addPack = function (data, pack) {
    const renamed = {};
    for (const [id, s] of Object.entries(pack.sprites)) {
      let target = id;
      if (data.sprites[target] && JSON.stringify(data.sprites[target]) !== JSON.stringify(s)) target = id + '_builtin';
      if (!data.sprites[target]) data.sprites[target] = EF.clone(s);
      renamed[id] = target;
    }
    const used = new Set(data.tiles.map((t) => t.char).concat('.'));
    for (const src of pack.tiles) {
      const t = EF.clone(src);
      if (used.has(t.char)) t.char = EF.freeTileChar(used);
      if (!t.char) break;
      used.add(t.char);
      t.sprite = renamed[t.sprite] || t.sprite;
      data.tiles.push(t);
    }
    for (const coll of ['items', 'tools', 'enemies']) {
      for (const [id, v] of Object.entries(pack[coll] || {})) {
        if (!data[coll][id]) data[coll][id] = Object.assign(EF.clone(v), { sprite: renamed[v.sprite] || v.sprite });
      }
    }
    data.packs.push(pack.id);
    return data;
  };
  /* Level ids in the order chosen in the editor. */
  EF.levelIds = function (data) {
    const has = (id) => Object.prototype.hasOwnProperty.call(data.levels, id);
    const ids = (data.levelOrder || []).filter(has);
    return ids.concat(Object.keys(data.levels).filter((id) => !ids.includes(id)));
  };
  EF.serialize = (data) => 'window.GAME_DATA = ' + JSON.stringify(data, null, 1) + ';\n';

  /* ---------- sprites ---------- */
  let cache = new Map();
  EF.clearSpriteCache = () => { cache = new Map(); };

  EF.frameCanvas = function (data, id, frame, flip, tint) {
    const key = id + '|' + frame + '|' + (flip ? 1 : 0) + '|' + (tint || '');
    let c = cache.get(key);
    if (c) return c;
    const s = data.sprites[id];
    c = document.createElement('canvas');
    if (!s) { // visible placeholder for a missing sprite
      c.width = c.height = 16;
      const g = c.getContext('2d');
      g.fillStyle = '#f0f'; g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#000'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
    } else {
      c.width = s.w; c.height = s.h;
      const g = c.getContext('2d');
      const rows = s.frames[frame % s.frames.length] || [];
      for (let y = 0; y < s.h; y++) {
        for (let x = 0; x < s.w; x++) {
          const ch = (rows[y] || '')[x];
          const i = ch ? EF.CHARS.indexOf(ch) : -1;
          if (i < 0 || !data.palette[i]) continue;
          g.fillStyle = tint || data.palette[i];
          g.fillRect(flip ? s.w - 1 - x : x, y, 1, 1);
        }
      }
    }
    cache.set(key, c);
    return c;
  };

  /* Draw a sprite with its bottom-centre at (x, y). */
  EF.drawSprite = function (g, data, id, x, y, opts) {
    const o = opts || {};
    const s = data.sprites[id];
    const n = s ? s.frames.length : 1;
    const frame = Math.floor(o.frame || 0) % n;
    const c = EF.frameCanvas(data, id, frame, o.flip, o.tint);
    g.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height));
  };

  /* The rectangle around the drawn pixels of a sprite, over all of its frames. */
  const bounds = new WeakMap();
  EF.spriteBounds = function (s) {
    let b = bounds.get(s);
    if (b) return b;
    let x0 = s.w, y0 = s.h, x1 = 0, y1 = 0;
    for (const rows of s.frames) for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const ch = (rows[y] || '')[x];
      if (!ch || ch === '.') continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    }
    b = x1 > x0 ? { x0, y0, x1, y1 } : null;
    bounds.set(s, b);
    return b;
  };

  /* Where an enemy can be hit, and where touching it hurts: the art as it appears on screen.
   * e.x/y/w/h stays the body that stands on floors and bumps into walls. */
  EF.hurtBox = function (data, e) {
    const d = e.def, s = data.sprites[d.sprite], b = d.hitbox !== 'manual' && s && EF.spriteBounds(s);
    if (!b) return { x: e.x, y: e.y, w: e.w, h: e.h };
    const left = e.face < 0 ? s.w - b.x1 : b.x0; // the art is mirrored when facing left
    const bottom = e.y + e.h + (d.behavior === 'flyer' ? 2 : 0);
    return { x: e.x + e.w / 2 - s.w / 2 + left, y: bottom - s.h + b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 };
  };

  /* The scenery behind a level: sky, the built-in silhouettes, then the level's own sprite layers.
   * cx, cy = camera; maxY = the lowest camera position, so layers rest on the floor there. */
  EF.drawBackdrop = function (g, data, level, cx, cy, maxY, time) {
    const W = EF.VIEW_W, H = EF.VIEW_H, bg = level.background || {};
    const th = EF.THEMES[level.theme] || EF.THEMES.cavern;
    g.fillStyle = bg.sky || th.sky; g.fillRect(0, 0, W, H);
    const pillars = (color, par, step, base, amp, wid) => {
      g.fillStyle = color;
      const off = cx * par;
      for (let i = Math.floor(off / step) - 1; i * step - off < W + step; i++) {
        const h = base + Math.abs((i * 7919) % amp);
        const x = Math.round(i * step - off);
        g.fillRect(x, H - h, wid, h);
        g.fillRect(x + 4, H - h - 6, wid - 8, 6);
        g.fillRect(x + wid / 2 - 2, H - h - 12, 4, 6);
        g.fillRect(x + 6, 0, wid - 12, h * 0.35);
        g.fillRect(x + wid / 2 - 2, h * 0.35, 4, 8);
      }
    };
    if (bg.scenery !== false) { pillars(th.far, 0.2, 46, 60, 60, 30); pillars(th.near, 0.45, 70, 30, 46, 26); }
    const smooth = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = false;
    for (const layer of bg.layers || []) {
      const s = data.sprites[layer.sprite];
      if (!s) continue;
      const scale = Math.max(1, Number(layer.scale) || 1), w = s.w * scale, h = s.h * scale;
      const depth = Number(layer.depth) || 0, step = w + Math.max(0, Number(layer.gap) || 0);
      const img = EF.frameCanvas(data, layer.sprite, Math.floor(time * 6) % s.frames.length);
      const x0 = (Number(layer.x) || 0) - cx * depth + (Number(layer.drift) || 0) * time;
      const y0 = H - h - (Number(layer.y) || 0) + ((maxY || 0) - cy) * depth;
      g.globalAlpha = layer.opacity === undefined ? 1 : Math.max(0, Math.min(1, layer.opacity / 100));
      const wrap = (v, n) => ((v % n) + n) % n;
      if (layer.repeat === 'once') g.drawImage(img, Math.round(x0), Math.round(y0), w, h);
      else {
        const stepY = h + Math.max(0, Number(layer.gap) || 0);
        const rows = [];
        if (layer.repeat === 'tile') for (let y = wrap(y0, stepY) - stepY; y < H; y += stepY) rows.push(y);
        else rows.push(y0);
        for (const y of rows) for (let x = wrap(x0, step) - step; x < W; x += step) g.drawImage(img, Math.round(x), Math.round(y), w, h);
      }
      g.globalAlpha = 1;
    }
    g.imageSmoothingEnabled = smooth;
    if (bg.motes !== false) {
      g.fillStyle = th.mote;
      for (let i = 0; i < 28; i++) {
        const x = ((i * 97 - cx * 0.6 + Math.sin(time + i) * 8) % W + W) % W;
        const y = ((i * 53 - time * (4 + (i % 5))) % H + H) % H;
        g.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
    }
  };

  /* ---------- 3x5 pixel font ---------- */
  const GLYPHS = {
    A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227',
    J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', Q: '25563', R: '65655',
    S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
    0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71222', 8: '75757', 9: '75716',
    '.': '00002', ',': '00024', '!': '22202', '?': '61202', ':': '02020', ';': '02024', "'": '22000', '"': '55000',
    '-': '00700', '+': '02720', '/': '11244', '(': '24442', ')': '21112', '<': '12421', '>': '42124', '=': '07070',
    '%': '51245', '*': '05250', '#': '57575', '_': '00007', ' ': '00000'
  };
  EF.text = function (g, str, x, y, color, scale) {
    const s = scale || 1;
    g.fillStyle = color || '#fff';
    let cx = Math.round(x);
    for (const ch of String(str).toUpperCase()) {
      const gl = GLYPHS[ch] || GLYPHS['?'];
      for (let row = 0; row < 5; row++) {
        const bits = +gl[row];
        for (let col = 0; col < 3; col++) {
          if (bits & (4 >> col)) g.fillRect(cx + col * s, Math.round(y) + row * s, s, s);
        }
      }
      cx += 4 * s;
    }
  };
  EF.textWidth = (str, scale) => String(str).length * 4 * (scale || 1) - (scale || 1);
  EF.wrap = function (str, maxChars) {
    const lines = [];
    for (const para of String(str).split('\n')) {
      let line = '';
      for (let word of para.split(' ')) {
        while (word.length > maxChars) { if (line) { lines.push(line); line = ''; } lines.push(word.slice(0, maxChars)); word = word.slice(maxChars); }
        if (line && (line + ' ' + word).length > maxChars) { lines.push(line); line = word; }
        else line = line ? line + ' ' + word : word;
      }
      lines.push(line);
    }
    return lines;
  };
})(window.EF = window.EF || {});
