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
