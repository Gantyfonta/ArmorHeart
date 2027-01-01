/* Level painter and entity placement. */
(function (EF) {
  'use strict';
  const ed = EF.editor, h = ed.h, T = EF.TILE;
  const ui = { front: true, tool: 'brush', layer: 'tiles', tile: '#', entity: 'enemy', refs: {}, sel: -1, zoom: 2, grid: true, area: null, picking: false, scroll: 0 };
  const TOOLS = [['brush', 'Brush', 'KeyB'], ['rect', 'Rect', 'KeyR'], ['fill', 'Fill', 'KeyG'], ['erase', 'Erase', 'KeyE'], ['pick', 'Pick', 'KeyI'], ['entity', 'Objects', 'KeyV'], ['select', 'Select', 'KeyQ']];
  const TYPES = ['enemy', 'npc', 'sign', 'pickup', 'bench', 'exit', 'spawn'];
  let hover = null;

  const level = () => ed.data.levels[ed.levelId];
  const spawnsIn = (id) => (ed.data.levels[id] ? ed.data.levels[id].entities.filter((e) => e.type === 'spawn').map((e) => e.name) : []);

  function defaults(type) {
    const d = ed.data, first = (c) => Object.keys(d[c])[0] || '';
    const ref = (c) => (d[c][ui.refs[type]] ? ui.refs[type] : first(c));
    if (type === 'enemy') return { ref: ref('enemies') };
    if (type === 'npc') return { ref: ref('npcs') };
    if (type === 'sign') return { ref: ref('texts') };
    if (type === 'pickup') return { give: ui.refs.pickup || 'coins:10' };
    if (type === 'spawn') { let n = 1; while (spawnsIn(ed.levelId).includes('point' + n)) n++; return { name: 'point' + n }; }
    if (type === 'exit') { const to = Object.keys(d.levels).find((k) => k !== ed.levelId) || ed.levelId; return { to, spawn: spawnsIn(to)[0] || '', h: 2 }; }
    return {};
  }
  function spriteOf(e) {
    const d = ed.data;
    if (e.type === 'enemy') return (d.enemies[e.ref] || {}).sprite;
    if (e.type === 'npc') return (d.npcs[e.ref] || {}).sprite;
    if (e.type === 'sign') return 'sign';
    if (e.type === 'bench') return 'bench';
    if (e.type === 'pickup') {
      const [kind, id] = String(e.give).split(':');
      if (kind === 'heart') return 'heart';
      if (kind === 'coins') return 'coin';
      return (({ tool: d.tools, weapon: d.weapons, item: d.items }[kind] || {})[id] || {}).sprite;
    }
    return null;
  }

  /* ---------- tiles bound to enemies ---------- */
  const binds = () => level().binds || [];
  const filled = (layer, x, y) => { const c = (level()[layer][y] || '')[x]; return !!c && c !== '.'; };
  const bindAt = (x, y) => binds().find((b) => b.x === x && b.y === y && b.layer === ui.layer);
  const enemyByUid = (uid) => level().entities.find((e) => e.type === 'enemy' && e.uid === uid);
  function areaCells() {
    const a = ui.area, out = [];
    if (!a) return out;
    for (let y = a.y0; y <= a.y1; y++) for (let x = a.x0; x <= a.x1; x++) if (filled(ui.layer, x, y)) out.push({ x, y });
    return out;
  }
  /* Forget bindings whose tile or enemy is gone. */
  function prune() {
    const L = level();
    if (!L.binds) return;
    const keep = L.binds.filter((b) => filled(b.layer, b.x, b.y) && enemyByUid(b.enemy));
    if (keep.length !== L.binds.length) { L.binds = keep; ed.changed(); }
  }
  function unbind(cells) {
    level().binds = binds().filter((b) => b.layer !== ui.layer || !cells.some((c) => c.x === b.x && c.y === b.y));
  }
  function bindTo(enemy) {
    const cells = areaCells();
    ed.edit(() => {
      enemy.uid = enemy.uid || 'e' + Math.random().toString(36).slice(2, 9);
      unbind(cells);
      level().binds = binds().concat(cells.map((c) => ({ x: c.x, y: c.y, layer: ui.layer, enemy: enemy.uid })));
      ui.picking = false;
    });
  }
  function tileForm() {
    const cells = areaCells();
    if (!cells.length) return h('p', { class: 'hint' }, 'Click a tile, or drag over several, to bind them to an enemy. It selects from the layer chosen on the left.');
    const bound = cells.map((c) => bindAt(c.x, c.y)).filter(Boolean);
    const who = [...new Set(bound.map((b) => b.enemy))].map((uid) => {
      const e = enemyByUid(uid);
      return e ? ((ed.data.enemies[e.ref] || {}).name || e.ref) + ' at ' + e.x + ', ' + e.y : '';
    }).filter(Boolean);
    const one = cells.length === 1 && (ed.data.tiles.find((t) => t.char === level()[ui.layer][cells[0].y][cells[0].x]) || {}).name;
    return h('div', {},
      h('h3', {}, one ? 'Selected tile: ' + one : 'Selected: ' + cells.length + ' tiles'),
      h('label', { style: 'display:block' }, h('input', { type: 'checkbox', id: 'isbound', checked: ui.picking || bound.length > 0, onchange: (ev) => {
        if (ev.target.checked) { ui.picking = true; ed.render(); } else ed.edit(() => { unbind(cells); ui.picking = false; });
      } }), ' Is binded (breaks when an enemy dies)'),
      ui.picking ? h('p', { class: 'hint', style: 'color:#ffe07a' }, 'Now click an enemy on the map.') : null,
      who.length ? h('p', { class: 'hint' }, 'Bound to: ' + who.join('; ') + (bound.length < cells.length ? ' (' + bound.length + ' of ' + cells.length + ' tiles)' : '')) : null,
      who.length && !ui.picking ? ed.button('Choose enemy', () => { ui.picking = true; ed.render(); }) : null);
  }
  function drawBinds(g) {
    const box = (x, y, w, h2, color) => { g.strokeStyle = color; g.lineWidth = 1; g.strokeRect(x * T + 0.5, y * T + 0.5, w * T - 1, h2 * T - 1); };
    for (const b of binds()) box(b.x, b.y, 1, 1, '#f2a14a');
    const a = ui.area;
    if (ui.tool !== 'select' || !a) return;
    box(a.x0, a.y0, a.x1 - a.x0 + 1, a.y1 - a.y0 + 1, '#ffe07a');
    for (const c of areaCells()) {
      const b = bindAt(c.x, c.y), e = b && enemyByUid(b.enemy);
      if (!e) continue;
      g.strokeStyle = '#f2a14a'; g.beginPath(); g.moveTo(c.x * T + 8, c.y * T + 8); g.lineTo(e.x * T + 8, e.y * T + 8); g.stroke();
      box(e.x, e.y, 1, 1, '#f2a14a');
    }
  }

  function draw(canvas) {
    const L = level(), g = canvas.getContext('2d'), z = ui.zoom * detail(L);
    g.setTransform(z, 0, 0, z, 0, 0);
    g.imageSmoothingEnabled = false;
    const th = EF.THEMES[L.theme] || EF.THEMES.cavern;
    g.fillStyle = (L.background || {}).sky || th.sky; g.fillRect(0, 0, L.width * T, L.height * T);
    const byChar = {};
    for (const t of ed.data.tiles) byChar[t.char] = t;
    const paintLayer = (layer, alpha) => {
      g.globalAlpha = alpha;
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) {
        const t = byChar[(L[layer][y] || '')[x]];
        if (t) g.drawImage(EF.frameCanvas(ed.data, t.sprite, 0), x * T, y * T);
      }
      g.globalAlpha = 1;
    };
    paintLayer('back', 1);
    paintLayer('tiles', ui.layer === 'back' ? 0.35 : 1);
    L.entities.forEach((e, i) => {
      const x = e.x * T, y = e.y * T;
      if (e.type === 'exit') {
        g.fillStyle = 'rgba(85,185,230,.45)'; g.fillRect(x + 4, y, 8, (e.h || 2) * T);
        EF.text(g, '>', x + 6, y + 6, '#fff');
      } else if (e.type === 'spawn') {
        g.fillStyle = 'rgba(124,198,90,.55)'; g.fillRect(x + 3, y + 1, 10, 15);
        EF.text(g, e.name, x + 8 - EF.textWidth(e.name) / 2, y - 7, '#7cc65a');
      } else EF.drawSprite(g, ed.data, spriteOf(e), x + T / 2, y + T);
      if (i === ui.sel) {
        g.strokeStyle = '#ffe07a'; g.lineWidth = 1;
        g.strokeRect(x + 0.5, y + 0.5, T - 1, (e.type === 'exit' ? (e.h || 2) : 1) * T - 1);
      }
    });
    if (ui.front) paintLayer('front', ui.layer === 'front' ? 1 : 0.6); // drawn over everything, like in the game
    if (ui.grid) {
      g.fillStyle = 'rgba(255,255,255,.09)';
      for (let x = 1; x < L.width; x++) g.fillRect(x * T, 0, 1 / z, L.height * T);
      for (let y = 1; y < L.height; y++) g.fillRect(0, y * T, L.width * T, 1 / z);
      g.fillStyle = 'rgba(255,224,122,.3)'; // one game screen = 20 x 11.25 tiles
      for (let x = 320; x < L.width * T; x += 320) g.fillRect(x, 0, 1, L.height * T);
      for (let y = 180; y < L.height * T; y += 180) g.fillRect(0, y, L.width * T, 1);
    }
    drawBinds(g);
    if (hover) {
      g.strokeStyle = '#fff'; g.lineWidth = 1;
      const a = hover.from || hover;
      g.strokeRect(Math.min(a.x, hover.x) * T + 0.5, Math.min(a.y, hover.y) * T + 0.5,
        (Math.abs(a.x - hover.x) + 1) * T - 1, (Math.abs(a.y - hover.y) + 1) * T - 1);
    }
  }

  /* Browsers refuse very large canvases, so big levels are drawn at lower resolution and stretched. */
  function detail(L) {
    const w = L.width * T * ui.zoom, h2 = L.height * T * ui.zoom;
    return Math.min(1, 30000 / w, 30000 / h2, Math.sqrt(64e6 / (w * h2)));
  }
  function setCell(x, y, ch) {
    const rows = level()[ui.layer];
    if (rows[y] && x >= 0 && x < rows[y].length) rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
  }
  function flood(x, y, ch) {
    const L = level(), rows = L[ui.layer], target = rows[y][x];
    if (target === ch) return;
    const grid = rows.map((r) => r.split('')); // edit as arrays so huge areas fill quickly
    const stack = [[x, y]];
    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cy < 0 || cx >= L.width || cy >= L.height || grid[cy][cx] !== target) continue;
      grid[cy][cx] = ch;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    grid.forEach((r, i) => { rows[i] = r.join(''); });
  }
  const entityAt = (x, y) => {
    const list = level().entities;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.x === x && y >= e.y && y < e.y + (e.type === 'exit' ? e.h || 2 : 1)) return i;
    }
    return -1;
  };

  function wire(canvas) {
    let drag = null;
    const cell = (ev) => {
      const r = canvas.getBoundingClientRect(), L = level();
      return { x: Math.max(0, Math.min(L.width - 1, Math.floor((ev.clientX - r.left) / (T * ui.zoom)))),
        y: Math.max(0, Math.min(L.height - 1, Math.floor((ev.clientY - r.top) / (T * ui.zoom)))) };
    };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (ev) => {
      const c = cell(ev), erase = ev.button === 2 || ui.tool === 'erase';
      canvas.setPointerCapture(ev.pointerId);
      if (ui.tool === 'select') {
        if (ui.picking) {
          const e = level().entities.slice().reverse().find((o) => o.type === 'enemy' && o.x === c.x && o.y === c.y);
          if (e) bindTo(e); else ed.status('Click an enemy to bind to (or untick the box)', true);
          return;
        }
        drag = { kind: 'select', from: c };
        ui.area = { x0: c.x, y0: c.y, x1: c.x, y1: c.y };
        draw(canvas);
        return;
      }
      if (ui.tool === 'pick' && !erase) {
        const ch = level()[ui.layer][c.y][c.x];
        if (ch !== '.') { ui.tile = ch; ui.tool = 'brush'; ed.render(); }
        return;
      }
      if (ui.tool === 'entity') {
        const i = entityAt(c.x, c.y);
        if (ev.button === 2) { if (i >= 0) ed.edit(() => { level().entities.splice(i, 1); ui.sel = -1; }); return; }
        ed.checkpoint();
        if (i < 0) { level().entities.push(Object.assign({ type: ui.entity, x: c.x, y: c.y }, defaults(ui.entity))); ui.sel = level().entities.length - 1; ed.changed(); }
        else ui.sel = i;
        drag = { kind: 'entity' };
        draw(canvas);
        return;
      }
      ed.checkpoint();
      const ch = erase ? '.' : ui.tile;
      if (erase && ui.layer === 'tiles') { const i = entityAt(c.x, c.y); if (i >= 0) { level().entities.splice(i, 1); ui.sel = -1; } }
      if (ui.tool === 'fill' && !erase) { flood(c.x, c.y, ch); ed.changed(); draw(canvas); return; }
      drag = { kind: ui.tool === 'rect' && !erase ? 'rect' : 'paint', ch, last: c, from: c };
      if (drag.kind === 'paint') { setCell(c.x, c.y, ch); ed.changed(); }
      draw(canvas);
    });
    canvas.addEventListener('pointermove', (ev) => {
      const c = cell(ev);
      hover = c;
      if (drag && drag.kind === 'paint') { // interpolate so fast strokes leave no gaps
        const n = Math.max(Math.abs(c.x - drag.last.x), Math.abs(c.y - drag.last.y), 1);
        for (let i = 1; i <= n; i++) setCell(Math.round(drag.last.x + (c.x - drag.last.x) * i / n), Math.round(drag.last.y + (c.y - drag.last.y) * i / n), drag.ch);
        drag.last = c; ed.changed();
      } else if (drag && drag.kind === 'select') {
        const a = drag.from;
        ui.area = { x0: Math.min(a.x, c.x), y0: Math.min(a.y, c.y), x1: Math.max(a.x, c.x), y1: Math.max(a.y, c.y) };
      } else if (drag && drag.kind === 'rect') hover.from = drag.from;
      else if (drag && drag.kind === 'entity' && level().entities[ui.sel]) {
        const e = level().entities[ui.sel];
        if (e.x !== c.x || e.y !== c.y) { e.x = c.x; e.y = c.y; ed.changed(); }
      }
      const pos = document.getElementById('pos');
      if (pos) pos.textContent = c.x + ', ' + c.y;
      draw(canvas);
    });
    canvas.addEventListener('pointerup', (ev) => {
      if (drag && drag.kind === 'rect') {
        const c = cell(ev), a = drag.from;
        for (let y = Math.min(a.y, c.y); y <= Math.max(a.y, c.y); y++) for (let x = Math.min(a.x, c.x); x <= Math.max(a.x, c.x); x++) setCell(x, y, drag.ch);
        ed.changed();
      }
      const rerender = drag && (drag.kind === 'entity' || drag.kind === 'select');
      if (drag && (drag.kind === 'paint' || drag.kind === 'rect')) prune();
      drag = null; hover = null;
      if (rerender) ed.render(); else draw(canvas);
    });
    canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; draw(canvas); } });
  }

  function resize(w, hgt) {
    const L = level();
    w = Math.max(20, Math.round(w) || L.width); // one screen is the smallest level
    hgt = Math.max(12, Math.round(hgt) || L.height);
    // no maximum, only a check against typos such as 30000
    if (w * hgt > 200000 && !confirm(w + ' x ' + hgt + ' is very large and will make the editor slow. Continue?')) return ed.render();
    ed.edit(() => {
      for (const layer of ['tiles', 'back', 'front']) L[layer] = Array.from({ length: hgt }, (_, y) => ((L[layer][y] || '') + '.'.repeat(w)).slice(0, w));
      L.width = w; L.height = hgt;
      L.entities = L.entities.filter((e) => e.x < w && e.y < hgt);
      ui.sel = -1;
    });
  }

  function moveLevel(step) {
    const ids = EF.levelIds(ed.data), i = ids.indexOf(ed.levelId), j = i + step;
    if (j < 0 || j >= ids.length) return;
    ed.edit(() => { [ids[i], ids[j]] = [ids[j], ids[i]]; ed.data.levelOrder = ids; });
  }
  function renameLevel() {
    const name = prompt('Level name (shown in the game):', level().name);
    if (name && name.trim()) ed.edit(() => { level().name = name.trim(); });
  }
  function addLevel(copy) {
    const id = ed.askId('levels', copy ? ed.levelId + '_copy' : 'new_area');
    if (!id) return;
    ed.edit(() => {
      ed.data.levelOrder = EF.levelIds(ed.data).concat(id);
      if (copy) ed.data.levels[id] = Object.assign(EF.clone(level()), { name: level().name + ' (copy)' });
      else {
        const w = 40, hgt = 12, solid = (ed.data.tiles.find((t) => t.solid) || {}).char || '.';
        const tiles = Array.from({ length: hgt }, (_, y) => (y === 0 || y >= hgt - 2 ? solid.repeat(w) : solid + '.'.repeat(w - 2) + solid));
        ed.data.levels[id] = { name: id.replace(/_/g, ' '), theme: 'cavern', dark: false, width: w, height: hgt, tiles,
          back: Array(hgt).fill('.'.repeat(w)), front: Array(hgt).fill('.'.repeat(w)), entities: [{ type: 'spawn', x: 3, y: hgt - 3, name: 'west' }] };
      }
      ed.levelId = id; ui.sel = -1;
    });
  }
  function deleteLevel() {
    if (Object.keys(ed.data.levels).length < 2) return alert('A game needs at least one level.');
    if (!confirm('Delete level "' + level().name + '"?')) return;
    ed.edit(() => {
      delete ed.data.levels[ed.levelId];
      ed.levelId = EF.levelIds(ed.data)[0];
      if (!ed.data.levels[ed.data.meta.startLevel]) ed.data.meta.startLevel = ed.levelId;
      ui.sel = -1;
    });
  }

  function entityForm() {
    const e = level().entities[ui.sel];
    if (!e) return h('p', { class: 'hint' }, 'With the Objects tool, click to place, drag to move, right-click to remove.');
    const set = (k, v) => ed.edit(() => { e[k] = v; });
    const out = [h('h3', {}, 'Selected: ' + e.type)];
    const refs = { enemy: 'enemies', npc: 'npcs', sign: 'texts' };
    if (refs[e.type]) out.push(ed.field('Which', ed.select(ed.names(refs[e.type]).map(([id, n]) => [id, n + ' (' + id + ')']), e.ref, (v) => { ui.refs[e.type] = v; set('ref', v); })));
    if (e.type === 'enemy' && (ed.data.enemies[e.ref] || {}).behavior === 'boss') {
      out.push(ed.field('Defeat message for this boss only (optional)', h('textarea', { rows: 5, value: e.defeatText || '', onchange: (ev) => set('defeatText', ev.target.value.trim()) })));
    }
    if (e.type === 'enemy') {
      out.push(ed.field('One-time drop from this enemy only', ed.select([['', '(none)'], ...ed.giveOptions(e.onceGive)], e.onceGive || '', (v) => set('onceGive', v))));
      const n = binds().filter((b) => b.enemy === e.uid).length;
      if (n) out.push(h('p', { class: 'hint' }, n + ' bound tile' + (n > 1 ? 's break' : ' breaks') + ' when it dies.'));
    }
    if (e.type === 'pickup') out.push(ed.field('Gives', ed.select(ed.giveOptions(e.give), e.give, (v) => { ui.refs.pickup = v; set('give', v); })));
    if (e.type === 'spawn') out.push(ed.field('Point name', h('input', { value: e.name, onchange: (ev) => set('name', ev.target.value.trim() || e.name) })));
    if (e.type === 'exit') {
      out.push(ed.field('To level', ed.select(ed.names('levels'), e.to, (v) => ed.edit(() => { e.to = v; e.spawn = spawnsIn(v)[0] || ''; }))));
      out.push(ed.field('Arrive at spawn point', ed.select(spawnsIn(e.to), e.spawn, (v) => set('spawn', v))));
      out.push(ed.field('Height in tiles', h('input', { type: 'number', min: 1, value: e.h || 2, onchange: (ev) => set('h', Math.max(1, +ev.target.value || 2)) })));
    }
    out.push(ed.button('Delete object', () => ed.edit(() => { level().entities.splice(ui.sel, 1); ui.sel = -1; })));
    return h('div', {}, out);
  }

  /* ---------- background layers ---------- */
  function backgroundForm(L) {
    const bg = L.background || {}, list = bg.layers || [];
    const edit = (fn) => ed.edit(() => { L.background = L.background || {}; L.background.layers = L.background.layers || []; fn(L.background); });
    const ids = Object.keys(ed.data.sprites);
    const tick = (key, label) => h('label', { style: 'display:block' }, h('input', { type: 'checkbox', checked: bg[key] !== false, onchange: (e) => edit((b) => { b[key] = e.target.checked; }) }), ' ' + label);
    const num = (i, key, label, fallback) => h('label', { class: 'mini' }, h('span', {}, label),
      h('input', { type: 'number', step: 'any', value: list[i][key] === undefined ? fallback : list[i][key], onchange: (e) => edit((b) => { b.layers[i][key] = Number(e.target.value) || 0; }) }));
    const pickArt = (i, v) => edit((b) => { b.layers[i].sprite = v; });
    const newArt = () => {
      let id = 'bg_' + ed.levelId, n = 2;
      while (ed.data.sprites[id]) id = 'bg_' + ed.levelId + '_' + n++;
      edit((b) => {
        ed.data.sprites[id] = { w: 64, h: 64, frames: [Array(64).fill('.'.repeat(64))] };
        b.layers.push({ sprite: id, depth: 0.3, y: 48, gap: 0, repeat: 'x', scale: 1, opacity: 100 });
      });
      ed.openSprite(id);
    };
    const preview = h('canvas', { id: 'bgpreview', width: EF.VIEW_W, height: EF.VIEW_H, style: 'width:100%;image-rendering:pixelated' });
    const maxX = Math.max(0, L.width * T - EF.VIEW_W), maxY = Math.max(0, L.height * T - EF.VIEW_H);
    const paint = () => EF.drawBackdrop(preview.getContext('2d'), ed.data, L, ui.scroll * maxX, maxY, maxY, 0);
    paint();
    return h('div', {},
      h('h3', {}, 'Background'),
      preview,
      h('input', { type: 'range', min: 0, max: 100, value: ui.scroll * 100, style: 'width:100%', title: 'Scroll the preview', oninput: (e) => { ui.scroll = e.target.value / 100; paint(); } }),
      h('div', { class: 'row' }, h('span', {}, 'Sky colour'),
        h('input', { type: 'color', value: bg.sky || (EF.THEMES[L.theme] || EF.THEMES.cavern).sky, style: 'width:46px;padding:0', onchange: (e) => edit((b) => { b.sky = e.target.value; }) }),
        bg.sky ? ed.button('Reset', () => edit((b) => { delete b.sky; })) : null),
      tick('scenery', 'Built-in pillars'), tick('motes', 'Floating specks'),
      list.map((layer, i) => h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', {}, 'Layer ' + (i + 1)), ed.thumb(layer.sprite), ed.select(ids, layer.sprite, (v) => pickArt(i, v))),
        h('div', { class: 'row' }, ed.button('Draw', () => ed.openSprite(layer.sprite)),
          ed.button('\u25B2', () => i > 0 && edit((b) => { [b.layers[i - 1], b.layers[i]] = [b.layers[i], b.layers[i - 1]]; }), false, 'Send back'),
          ed.button('\u25BC', () => i < list.length - 1 && edit((b) => { [b.layers[i + 1], b.layers[i]] = [b.layers[i], b.layers[i + 1]]; }), false, 'Bring forward'),
          ed.button('Remove', () => edit((b) => { b.layers.splice(i, 1); }))),
        h('label', { class: 'mini' }, h('span', {}, 'Repeat'), ed.select([['x', 'Side by side'], ['tile', 'Fill the screen'], ['once', 'Only once']], layer.repeat || 'x', (v) => edit((b) => { b.layers[i].repeat = v; }))),
        num(i, 'depth', 'Scroll (0 still, 1 with level)', 0.3), num(i, 'y', 'Height above bottom', 0), num(i, 'x', 'Shift sideways', 0),
        num(i, 'gap', 'Space between copies', 0), num(i, 'scale', 'Size multiplier', 1), num(i, 'opacity', 'Opacity %', 100), num(i, 'drift', 'Drift (pixels/second)', 0))),
      h('div', { class: 'row' }, ed.button('Draw new layer', newArt),
        ed.button('Add existing sprite', () => edit((b) => { b.layers.push({ sprite: ids[0], depth: 0.3, y: 48, gap: 0, repeat: 'x', scale: 1, opacity: 100 }); }))),
      h('p', { class: 'hint' }, 'Layer 1 is the farthest. A sprite with several frames animates.'));
  }

  function tilePalette() {
    const groups = {};
    for (const t of ed.data.tiles) (groups[t.group || 'Basic'] = groups[t.group || 'Basic'] || []).push(t);
    return Object.entries(groups).map(([name, list]) => [
      h('div', { class: 'hint' }, name),
      h('div', { class: 'tilepal' }, list.map((t) => h('button', { type: 'button', title: t.name, class: ui.tile === t.char ? 'on' : '',
        onclick: () => { ui.tile = t.char; if (ui.tool === 'erase' || ui.tool === 'pick') ui.tool = 'brush'; ed.render(); } }, ed.thumb(t.sprite))))]);
  }

  ed.tabs.push({ name: 'Levels', render(main) {
    const L = level();
    if (!ed.data.tiles.some((t) => t.char === ui.tile)) ui.tile = (ed.data.tiles[0] || {}).char || '.';
    const canvas = h('canvas', { id: 'map', width: Math.floor(L.width * T * ui.zoom * detail(L)), height: Math.floor(L.height * T * ui.zoom * detail(L)),
      style: 'width:' + L.width * T * ui.zoom + 'px;height:' + L.height * T * ui.zoom + 'px;image-rendering:pixelated' });
    prune();
    const pick = (k, v) => { if (k === 'tool' || k === 'layer') { ui.area = null; ui.picking = false; } ui[k] = v; ed.render(); };
    const left = h('aside', {},
      h('h3', {}, 'Level'),
      h('div', { class: 'list levels' }, ed.names('levels').map(([id, name], i) =>
        ed.button((i + 1) + '. ' + name, () => { ed.levelId = id; ui.sel = -1; ui.area = null; ui.picking = false; ed.render(); }, id === ed.levelId, 'id: ' + id))),
      h('div', { class: 'row', style: 'margin-top:4px' }, ed.button('\u25B2 Up', () => moveLevel(-1)), ed.button('\u25BC Down', () => moveLevel(1)), ed.button('Rename', renameLevel)),
      h('div', { class: 'row', style: 'margin-top:6px' }, ed.button('New', () => addLevel(false)), ed.button('Copy', () => addLevel(true)), ed.button('Delete', deleteLevel)),
      h('h3', {}, 'Tool'),
      h('div', { class: 'row' }, TOOLS.map(([id, label, key]) => ed.button(label, () => pick('tool', id), ui.tool === id, key.slice(3)))),
      ui.tool === 'entity'
        ? [h('h3', {}, 'Place object'), h('div', { class: 'row' }, TYPES.map((t) => ed.button(t, () => pick('entity', t), ui.entity === t)))]
        : [h('h3', {}, 'Layer'), h('div', { class: 'row' }, ed.button('Main', () => pick('layer', 'tiles'), ui.layer === 'tiles'), ed.button('Background', () => pick('layer', 'back'), ui.layer === 'back'), ed.button('Foreground', () => { ui.front = true; pick('layer', 'front'); }, ui.layer === 'front')),
          h('h3', {}, 'Tiles'),
          tilePalette(),
          h('p', { class: 'hint' }, (ed.data.tiles.find((t) => t.char === ui.tile) || {}).name || '')],
      h('h3', {}, 'View'),
      h('div', { class: 'row' }, [1, 2, 3].map((z) => ed.button(z + 'x', () => pick('zoom', z), ui.zoom === z)), ed.button('Grid', () => pick('grid', !ui.grid), ui.grid), ed.button('Show foreground', () => pick('front', !ui.front), ui.front)),
      h('p', { class: 'hint' }, 'Cursor: ', h('span', { id: 'pos' }, '-'), h('br'), 'T: playtest from cursor. Right-click erases.'));

    const set = (k, v) => ed.edit(() => { L[k] = v; });
    const right = h('aside', { class: 'right' },
      h('h3', {}, 'Level settings'),
      ed.field('Name', h('input', { value: L.name, onchange: (e) => set('name', e.target.value) })),
      ed.field('Music (from audio/music)', ed.audioSelect('music', L.music, (v) => set('music', v))),
      ed.field('Backdrop', ed.select(Object.keys(EF.THEMES), L.theme, (v) => set('theme', v))),
      ed.field('Dark (needs light)', h('input', { type: 'checkbox', checked: !!L.dark, onchange: (e) => set('dark', e.target.checked) })),
      ed.field('Width (tiles)', h('input', { type: 'number', value: L.width, onchange: (e) => resize(+e.target.value, L.height) })),
      ed.field('Height (tiles)', h('input', { type: 'number', value: L.height, onchange: (e) => resize(L.width, +e.target.value) })),
      ui.tool === 'select' ? tileForm() : entityForm(),
      backgroundForm(L));

    main.append(left, h('section', { class: 'stage' }, canvas), right);
    wire(canvas);
    draw(canvas);
    ed.onKey = (e) => {
      const tool = TOOLS.find((t) => t[2] === e.code);
      if (tool) pick('tool', tool[0]);
      else if (e.code === 'KeyT' && hover) ed.playtest({ x: hover.x, y: hover.y });
      else if ((e.code === 'Delete' || e.code === 'Backspace') && L.entities[ui.sel]) ed.edit(() => { L.entities.splice(ui.sel, 1); ui.sel = -1; });
    };
  } });
})(window.EF);
