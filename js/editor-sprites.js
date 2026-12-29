/* Pixel art editor with animation frames. */
(function (EF) {
  'use strict';
  const ed = EF.editor, h = ed.h;
  const ui = { id: 'hero_idle', frame: 0, color: '7', tool: 'pencil', mirror: false };
  const sprite = () => ed.data.sprites[ui.id];
  const blank = (w, hgt) => Array(hgt).fill('.'.repeat(w));
  const put = (rows, x, y, ch) => { if (rows[y] !== undefined && x >= 0 && x < rows[y].length) rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1); };

  function transform(fn) {
    ed.edit(() => {
      const s = sprite(), rows = s.frames[ui.frame];
      s.frames[ui.frame] = fn(rows, s);
    });
  }
  const shift = (dx, dy) => transform((rows, s) => rows.map((_, y) => {
    const src = rows[(y - dy + s.h) % s.h];
    return dx > 0 ? src.slice(-1) + src.slice(0, -1) : dx < 0 ? src.slice(1) + src[0] : src;
  }));

  function add(copy) {
    const id = ed.askId('sprites', copy ? ui.id + '_copy' : 'my_sprite');
    if (!id) return;
    ed.edit(() => {
      ed.data.sprites[id] = copy ? EF.clone(sprite()) : { w: 16, h: 16, frames: [blank(16, 16)] };
      ui.id = id; ui.frame = 0;
    });
  }
  function remove() {
    const d = ed.data;
    const used = [];
    for (const c of ['enemies', 'weapons', 'tools', 'items', 'npcs']) for (const [id, v] of Object.entries(d[c])) if (v.sprite === ui.id) used.push(c + '/' + id);
    for (const t of d.tiles) if (t.sprite === ui.id) used.push('tiles/' + t.name);
    if (Object.values(d.player.sprites).includes(ui.id)) used.push('player');
    if (['coin', 'heart', 'bench', 'sign', 'bolt', 'seed', 'shade', 'bomb'].includes(ui.id) || ui.id.startsWith('worn_')) used.push('the engine');
    if (!confirm('Delete sprite "' + ui.id + '"?' + (used.length ? '\nStill used by: ' + used.join(', ') : ''))) return;
    ed.edit(() => { delete d.sprites[ui.id]; ui.id = Object.keys(d.sprites)[0]; ui.frame = 0; });
  }
  function resize(w, hgt) {
    w = Math.max(1, Math.min(1024, Math.round(w) || 16));
    hgt = Math.max(1, Math.min(1024, Math.round(hgt) || 16));
    ed.edit(() => {
      const s = sprite();
      s.frames = s.frames.map((f) => Array.from({ length: hgt }, (_, y) => ((f[y] || '') + '.'.repeat(w)).slice(0, w)));
      s.w = w; s.h = hgt;
    });
  }

  /* Select a colour, adding it to the project palette if it is new. */
  function useColor(hex) {
    const value = hex.toLowerCase(), pal = ed.data.palette;
    const found = pal.findIndex((c) => c.toLowerCase() === value);
    if (ui.tool !== 'fill') ui.tool = 'pencil';
    if (found >= 0) { ui.color = EF.CHARS[found]; ed.render(); return; }
    if (pal.length >= EF.CHARS.length) return alert('The palette is full (' + EF.CHARS.length + ' colours).');
    ed.edit(() => { ui.color = EF.CHARS[pal.length]; pal.push(value); });
  }
  function moveFrame(from, to) {
    const s = sprite();
    if (to < 0 || to >= s.frames.length || from === to) return;
    ed.edit(() => { s.frames.splice(to, 0, s.frames.splice(from, 1)[0]); ui.frame = to; });
  }
  /* click selects; dragging onto another frame moves it there (mouse or touch) */
  function dragFrame(button, from) {
    const targetAt = (ev) => { const el = document.elementFromPoint(ev.clientX, ev.clientY); return el && el.closest('.frames [data-frame]'); };
    const clear = () => document.querySelectorAll('.frames .drop').forEach((el) => el.classList.remove('drop'));
    button.addEventListener('pointerdown', (ev) => { button.setPointerCapture(ev.pointerId); button.classList.add('dragging'); });
    button.addEventListener('pointermove', (ev) => {
      if (!button.hasPointerCapture(ev.pointerId)) return;
      clear();
      const t = targetAt(ev);
      if (t && t !== button) t.classList.add('drop');
    });
    button.addEventListener('pointerup', (ev) => {
      const t = targetAt(ev);
      clear(); button.classList.remove('dragging');
      if (t && +t.dataset.frame !== from) moveFrame(from, +t.dataset.frame);
      else { ui.frame = from; ed.render(); }
    });
    button.addEventListener('pointercancel', () => { clear(); button.classList.remove('dragging'); });
    button.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ui.frame = from; ed.render(); } });
  }

  /* ---------- import and export ---------- */
  function download(name, blob) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  /* The frames side by side at true size, ready for any paint program. */
  function exportPng() {
    const s = sprite(), c = h('canvas', { width: s.w * s.frames.length, height: s.h }), g = c.getContext('2d');
    s.frames.forEach((_, i) => g.drawImage(EF.frameCanvas(ed.data, ui.id, i), i * s.w, 0));
    c.toBlob((blob) => download(ui.id + '.png', blob));
  }
  /* A sprite file carries its own colours, so it can move between projects. */
  function exportFile(ids, name) {
    const colors = [], sprites = {};
    const code = (ch) => {
      if (ch === '.') return '.';
      const hex = ed.data.palette[EF.CHARS.indexOf(ch)] || '#ff00ff';
      let i = colors.indexOf(hex);
      if (i < 0) i = colors.push(hex) - 1;
      return EF.CHARS[i];
    };
    for (const id of ids) {
      const s = ed.data.sprites[id];
      sprites[id] = { w: s.w, h: s.h, frames: s.frames.map((f) => f.map((row) => row.split('').map(code).join(''))) };
    }
    download(name + '.sprites.json', new Blob([JSON.stringify({ format: 'emberforge-sprites', colors, sprites })], { type: 'application/json' }));
  }
  function paletteChar(hex) {
    const value = hex.toLowerCase(), pal = ed.data.palette;
    let i = pal.findIndex((c) => c.toLowerCase() === value);
    if (i < 0) i = pal.push(value) - 1;
    return EF.CHARS[i] || '.';
  }
  async function readPng(file) {
    const img = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const guess = img.width % img.height === 0 ? img.height : img.width;
    const answer = prompt(file.name + ' is ' + img.width + ' x ' + img.height + '.\nWidth of one animation frame? (frames sit side by side)', guess);
    if (answer === null) return {};
    const w = Math.round(+answer), hgt = img.height;
    if (!(w > 0) || img.width % w !== 0) throw new Error('the image width does not divide into frames ' + answer + ' wide');
    if (w > 1024 || hgt > 1024) throw new Error('frames can be at most 1024 x 1024');
    const c = h('canvas', { width: img.width, height: hgt }), g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.width, hgt).data;
    const hex = (i) => '#' + [0, 1, 2].map((k) => px[i + k].toString(16).padStart(2, '0')).join('');
    const seen = new Set();
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= 128) seen.add(hex(i));
    if (seen.size > 256 && !confirm(file.name + ' uses ' + seen.size + ' colours, which will all join your palette. Pixel art usually has far fewer. Import anyway?')) return {};
    const frames = [];
    for (let f = 0; f < img.width / w; f++) frames.push({ w, hgt, x: f * w });
    const id = file.name.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'imported';
    return { [id]: () => ({ w, h: hgt, frames: frames.map((fr) => Array.from({ length: hgt }, (_, y) =>
      Array.from({ length: w }, (_, x) => { const i = (y * img.width + fr.x + x) * 4; return px[i + 3] < 128 ? '.' : paletteChar(hex(i)); }).join(''))) }) };
  }
  async function readSpriteFile(file) {
    const d = JSON.parse(await file.text());
    if (d.format !== 'emberforge-sprites') throw new Error('this is not a sprite file');
    const out = {};
    for (const [id, s] of Object.entries(d.sprites)) {
      const ok = /^[a-z0-9_]+$/.test(id) && s.w > 0 && s.w <= 1024 && s.h > 0 && s.h <= 1024 && s.frames && s.frames.length;
      if (!ok) throw new Error('the sprite "' + id + '" is damaged');
      out[id] = () => ({ w: s.w, h: s.h, frames: s.frames.map((f) => Array.from({ length: s.h }, (_, y) =>
        Array.from({ length: s.w }, (_, x) => { const ch = (f[y] || '')[x]; const hex = d.colors[EF.CHARS.indexOf(ch)]; return ch && ch !== '.' && /^#[0-9a-f]{3,8}$/i.test(hex) ? paletteChar(hex) : '.'; }).join(''))) });
    }
    return out;
  }
  async function importFiles(files) {
    for (const file of files) {
      try {
        const found = /\.json$/i.test(file.name) ? await readSpriteFile(file) : await readPng(file);
        const ids = Object.keys(found);
        if (!ids.length) continue;
        const taken = ids.filter((id) => ed.data.sprites[id]);
        const replace = taken.length > 0 && confirm('Already in your project: ' + taken.slice(0, 8).join(', ') + (taken.length > 8 ? '...' : '') +
          '\n\nOK replaces them. Cancel keeps both, naming the new ones _2.');
        ed.edit(() => {
          for (const id of ids) {
            let name = id, n = 2;
            while (!replace && ed.data.sprites[name]) name = id + '_' + n++;
            ed.data.sprites[name] = found[id]();
            ui.id = name; ui.frame = 0;
          }
        });
        ed.status('Imported ' + ids.length + ' sprite' + (ids.length > 1 ? 's' : ''));
      } catch (e) { alert('Could not import ' + file.name + ': ' + e.message); }
    }
  }
  function pickFiles() {
    const input = h('input', { type: 'file', id: 'spritefile', accept: '.png,.json,image/png,application/json', multiple: true, style: 'display:none',
      onchange: () => { importFiles(Array.from(input.files)); input.remove(); } });
    document.body.append(input);
    input.click();
  }

  ed.openSprite = (id) => { ui.id = id; ui.frame = 0; ed.tab = 'Sprites'; ed.render(); };

  ed.tabs.push({ name: 'Sprites', render(main) {
    const d = ed.data;
    if (!d.sprites[ui.id]) ui.id = Object.keys(d.sprites)[0];
    const s = sprite();
    if (!s) { main.append(h('section', { class: 'stage' }, ed.button('New sprite', () => add(false)))); return; }
    ui.frame = Math.min(ui.frame, s.frames.length - 1);
    const zoom = Math.max(4, Math.floor(448 / Math.max(s.w, s.h)));
    const pix = h('canvas', { id: 'pix', class: 'checker', width: s.w * zoom, height: s.h * zoom });

    const paint = () => {
      const g = pix.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, pix.width, pix.height);
      EF.clearSpriteCache();
      g.drawImage(EF.frameCanvas(d, ui.id, ui.frame), 0, 0, pix.width, pix.height);
      g.fillStyle = 'rgba(255,255,255,.12)';
      for (let x = 1; x < s.w; x++) g.fillRect(x * zoom, 0, 1, pix.height);
      for (let y = 1; y < s.h; y++) g.fillRect(0, y * zoom, pix.width, 1);
    };

    let drawing = null;
    const apply = (ev) => {
      const r = pix.getBoundingClientRect(), rows = s.frames[ui.frame];
      const x = Math.floor((ev.clientX - r.left) / r.width * s.w), y = Math.floor((ev.clientY - r.top) / r.height * s.h);
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) return;
      put(rows, x, y, drawing);
      if (ui.mirror) put(rows, s.w - 1 - x, y, drawing);
      ed.changed(); paint();
    };
    pix.addEventListener('contextmenu', (e) => e.preventDefault());
    pix.addEventListener('pointerdown', (ev) => {
      const r = pix.getBoundingClientRect(), rows = s.frames[ui.frame];
      const x = Math.floor((ev.clientX - r.left) / r.width * s.w), y = Math.floor((ev.clientY - r.top) / r.height * s.h);
      if (rows[y] === undefined || rows[y][x] === undefined) return;
      if (ui.tool === 'pick') { if (rows[y][x] !== '.') ui.color = rows[y][x]; ui.tool = 'pencil'; ed.render(); return; }
      const ch = ev.button === 2 || ui.tool === 'erase' ? '.' : ui.color;
      ed.checkpoint();
      if (ui.tool === 'fill') {
        const target = rows[y][x], stack = [[x, y]];
        while (target !== ch && stack.length) {
          const [a, b] = stack.pop();
          if (!rows[b] || rows[b][a] !== target) continue;
          put(rows, a, b, ch);
          stack.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
        }
        ed.changed(); paint(); return;
      }
      pix.setPointerCapture(ev.pointerId);
      drawing = ch; apply(ev);
    });
    pix.addEventListener('pointermove', (ev) => { if (drawing !== null) apply(ev); });
    pix.addEventListener('pointerup', () => { if (drawing !== null) { drawing = null; ed.render(); } });

    const list = h('aside', {},
      h('div', { class: 'row' }, ed.button('New', () => add(false)), ed.button('Copy', () => add(true)), ed.button('Delete', remove)),
      h('div', { class: 'row', style: 'margin-top:6px' }, ed.button('Import sprites', pickFiles, false, 'PNG images or sprite files')),
      h('div', { class: 'row', style: 'margin-top:4px' }, ed.button('Export PNG', exportPng, false, 'This sprite, frames side by side'),
        ed.button('Export file', () => exportFile([ui.id], ui.id), false, 'This sprite with its colours'),
        ed.button('Export all', () => exportFile(Object.keys(ed.data.sprites), 'all'), false, 'Every sprite in one file')),
      h('div', { class: 'list' }, Object.keys(d.sprites).map((id) => ed.button([ed.thumb(id), id], () => { ui.id = id; ui.frame = 0; ed.render(); }, id === ui.id))));

    const frames = h('div', { class: 'frames' }, s.frames.map((_, i) => {
      const c = h('canvas', { width: s.w, height: s.h, style: 'width:32px;height:32px;object-fit:contain' });
      c.getContext('2d').drawImage(EF.frameCanvas(d, ui.id, i), 0, 0);
      const b = h('button', { type: 'button', class: i === ui.frame ? 'on' : '', title: 'Frame ' + (i + 1) + ': drag to reorder' }, c);
      b.dataset.frame = i;
      dragFrame(b, i);
      return b;
    }));
    const stage = h('section', { class: 'stage' },
      h('div', { class: 'row' },
        [['pencil', 'Pencil'], ['erase', 'Eraser'], ['fill', 'Fill'], ['pick', 'Pick']].map(([id, l]) => ed.button(l, () => { ui.tool = id; ed.render(); }, ui.tool === id)),
        ed.button('Mirror draw', () => { ui.mirror = !ui.mirror; ed.render(); }, ui.mirror),
        ed.button('Flip \u2194', () => transform((rows) => rows.map((r) => r.split('').reverse().join(''))), false, 'Flip horizontally'),
        ed.button('Flip \u2195', () => transform((rows) => rows.slice().reverse()), false, 'Flip vertically'),
        ed.button('\u2190', () => shift(-1, 0)), ed.button('\u2192', () => shift(1, 0)), ed.button('\u2191', () => shift(0, -1)), ed.button('\u2193', () => shift(0, 1)),
        ed.button('Clear', () => transform(() => blank(s.w, s.h)))),
      pix, frames,
      h('div', { class: 'row' },
        ed.button('+ Frame', () => ed.edit(() => { s.frames.splice(ui.frame + 1, 0, blank(s.w, s.h)); ui.frame++; })),
        ed.button('Duplicate frame', () => ed.edit(() => { s.frames.splice(ui.frame + 1, 0, s.frames[ui.frame].slice()); ui.frame++; })),
        ed.button('\u25C0 Move', () => moveFrame(ui.frame, ui.frame - 1)), ed.button('Move \u25B6', () => moveFrame(ui.frame, ui.frame + 1)),
        ed.button('Delete frame', () => { if (s.frames.length > 1) ed.edit(() => { s.frames.splice(ui.frame, 1); ui.frame = 0; }); })));

    const preview = h('canvas', { width: s.w, height: s.h, class: 'checker', style: 'width:' + s.w * 4 + 'px;max-width:100%' });
    const right = h('aside', { class: 'right' },
      h('h3', {}, 'Palette'),
      h('div', { class: 'swatches' }, d.palette.map((c, i) => h('button', { type: 'button', title: c, style: 'background:' + c, class: ui.color === EF.CHARS[i] ? 'on' : '', onclick: () => { ui.color = EF.CHARS[i]; if (ui.tool === 'erase' || ui.tool === 'pick') ui.tool = 'pencil'; ed.render(); } }))),
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('input', { type: 'color', id: 'anycolor', title: 'Pick any colour', value: d.palette[EF.CHARS.indexOf(ui.color)] || '#ff00ff', style: 'width:52px;height:30px;padding:0',
          onchange: (e) => useColor(e.target.value) }),
        h('span', { class: 'hint' }, 'Custom: pick any colour')),
      h('p', { class: 'hint' }, 'A new colour is added to the swatches. Edit swatches on the Game tab. Right-click erases.'),
      h('h3', {}, 'Animation preview'), preview,
      h('h3', {}, 'Size'),
      ed.field('Width', h('input', { type: 'number', value: s.w, onchange: (e) => resize(+e.target.value, s.h) })),
      ed.field('Height', h('input', { type: 'number', value: s.h, onchange: (e) => resize(s.w, +e.target.value) })),
      h('p', { class: 'hint' }, 'Characters face right and stand on the bottom edge. Tiles are 16 x 16.'));

    main.append(list, stage, right);
    paint();
    let n = 0;
    ed.onFrame = () => {
      const g = preview.getContext('2d');
      g.clearRect(0, 0, s.w, s.h);
      g.drawImage(EF.frameCanvas(d, ui.id, n++ % s.frames.length), 0, 0);
    };
  } });
})(window.EF);
