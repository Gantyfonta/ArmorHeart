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
