/* Editor shell: project state, undo, autosave, import/export, playtest, UI helpers. */
(function (EF) {
  'use strict';
  const ed = EF.editor = { tabs: [], tab: 'Levels', data: null, levelId: null };
  const $ = (id) => document.getElementById(id);
  const undoStack = [], redoStack = [];
  let saveTimer = null;

  /* ---------- DOM helpers ---------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
    return el;
  }
  ed.h = h;
  ed.button = (label, onclick, on, title) => h('button', { type: 'button', onclick, class: on ? 'on' : '', title: title || '' }, label);
  ed.select = (options, value, onchange) => {
    const list = options.map((o) => (Array.isArray(o) ? o : [o, o]));
    if (value !== undefined && value !== '' && !list.some((o) => o[0] === value)) list.push([value, value + ' (missing)']);
    const el = h('select', { onchange: (e) => onchange(e.target.value) }, list.map(([v, l]) => h('option', { value: v }, l)));
    el.value = value === undefined ? '' : value;
    return el;
  };
  ed.field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);
  ed.thumb = (spriteId) => {
    const src = EF.frameCanvas(ed.data, spriteId, 0);
    const c = h('canvas', { width: src.width, height: src.height, class: 'thumb' });
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  };
  ed.names = (collection) => (collection === 'levels' ? EF.levelIds(ed.data) : Object.keys(ed.data[collection]))
    .map((id) => [id, ed.data[collection][id].name || ed.data[collection][id].speaker || id]);
  /* Choose a file from audio/music or audio/sfx. */
  ed.audioSelect = (folder, value, onchange, emptyLabel) => ed.select([['', emptyLabel || '(none)'], ...ed.data.audio[folder]], value || '', onchange);
  ed.giveOptions = (current) => {
    const out = [['heart', 'Heart vessel']];
    for (const n of [5, 10, 25, 50, 100]) out.push(['coins:' + n, n + ' coins']);
    for (const [id, t] of Object.entries(ed.data.tools)) out.push(['tool:' + id, 'Tool: ' + t.name]);
    for (const [id, w] of Object.entries(ed.data.weapons)) out.push(['weapon:' + id, 'Weapon: ' + w.name]);
    for (const [id, it] of Object.entries(ed.data.items)) out.push(['item:' + id, 'Item: ' + it.name]);
    if (current && current.startsWith('coins:') && !out.some((o) => o[0] === current)) out.push([current, current.slice(6) + ' coins']);
    return out;
  };
  ed.askId = (collection, suggestion) => {
    const raw = prompt('Short id for the new entry (letters, numbers, _):', suggestion || '');
    if (raw === null) return null;
    const id = raw.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!id) return null;
    if (/^\d/.test(id)) return ed.askId(collection, 'n' + id);
    if (Object.prototype.hasOwnProperty.call(ed.data[collection], id) || id in {}) { alert('"' + id + '" is already taken.'); return null; }
    return id;
  };

  /* ---------- state ---------- */
  const status = (msg, bad) => { $('status').textContent = msg; $('status').style.color = bad ? '#e0603f' : ''; };
  ed.status = status;
  function persist() {
    clearTimeout(saveTimer); saveTimer = null;
    try { localStorage.setItem(EF.DRAFT_KEY, JSON.stringify(ed.data)); status('Draft saved'); return true; }
    catch (e) { status('Cannot save in browser: export your work!', true); return false; }
  }
  /* Call after any change to the project. */
  ed.changed = () => { status('Saving...'); clearTimeout(saveTimer); saveTimer = setTimeout(persist, 400); };
  /* Call before a change so it can be undone. */
  ed.checkpoint = () => {
    undoStack.push(JSON.stringify(ed.data));
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
  };
  ed.edit = (fn) => { ed.checkpoint(); fn(); ed.changed(); ed.render(); };
  function travel(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(ed.data));
    setData(JSON.parse(from.pop()));
    ed.changed();
  }
  function setData(data) {
    EF.upgrade(data);
    ed.data = data;
    if (!data.levels[ed.levelId]) ed.levelId = data.levels[data.meta.startLevel] ? data.meta.startLevel : Object.keys(data.levels)[0];
    ed.render();
  }

  ed.render = () => {
    EF.clearSpriteCache();
    const main = $('main');
    const scroll = Array.from(main.querySelectorAll('aside, .stage')).map((el) => [el.scrollLeft, el.scrollTop]);
    const sameTab = main.dataset.tab === ed.tab;
    main.textContent = '';
    main.dataset.tab = ed.tab;
    ed.onFrame = null;
    ed.onKey = null;
    ed.tabs.find((t) => t.name === ed.tab).render(main);
    if (sameTab) main.querySelectorAll('aside, .stage').forEach((el, i) => { if (scroll[i]) { el.scrollLeft = scroll[i][0]; el.scrollTop = scroll[i][1]; } });
    const nav = $('tabs');
    nav.textContent = '';
    for (const t of ed.tabs) nav.append(ed.button(t.name, () => { ed.tab = t.name; ed.render(); }, t.name === ed.tab));
  };

  /* ---------- playtest ---------- */
  ed.playtest = (at) => {
    if ($('playframe') || !persist()) return;
    let url = 'index.html?playtest=' + encodeURIComponent(ed.levelId) + ($('alltools').checked ? '&all=1' : '');
    if (at) url += '&x=' + at.x + '&y=' + at.y;
    const frame = h('iframe', { src: url, onload: () => frame.contentWindow.focus() });
    const box = h('div', { id: 'playframe' },
      h('div', { class: 'row' }, ed.button('Close playtest', () => box.remove()),
        ed.button('Restart', () => { frame.src = url; }),
        h('span', { class: 'hint' }, 'Playtests never touch your real save.')),
      frame);
    document.body.append(box);
  };

  ed.start = () => {
    let data = null;
    try { const d = localStorage.getItem(EF.DRAFT_KEY); if (d) data = EF.parseProject(d); } catch (e) { console.warn(e); }
    const restored = !!data;
    setData(data || EF.clone(window.GAME_DATA));
    status(restored ? 'Restored your draft' : 'Loaded data/game.js');

    $('undo').onclick = () => travel(undoStack, redoStack);
    $('redo').onclick = () => travel(redoStack, undoStack);
    $('play').onclick = () => ed.playtest();
    $('export').onclick = () => {
      const a = h('a', { href: URL.createObjectURL(new Blob([EF.serialize(ed.data)], { type: 'text/javascript' })), download: 'game.js' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      status('Put game.js in the data/ folder to publish');
    };
    $('import').onclick = () => $('file').click();
    $('file').onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const next = EF.parseProject(await file.text());
        ed.checkpoint(); setData(next); ed.changed();
      } catch (err) { alert('Import failed: ' + err.message); }
    };
    $('revert').onclick = () => {
      if (!confirm('Replace your draft with the published data/game.js? (Undo can bring it back until you reload.)')) return;
      ed.checkpoint(); setData(EF.clone(window.GAME_DATA));
      clearTimeout(saveTimer);
      try { localStorage.removeItem(EF.DRAFT_KEY); } catch (e) { /* ignore */ }
      status('Loaded data/game.js');
    };
    addEventListener('beforeunload', () => { if (saveTimer) persist(); });
    addEventListener('keydown', (e) => {
      if ($('playframe') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === 'KeyZ') { e.preventDefault(); travel(e.shiftKey ? redoStack : undoStack, e.shiftKey ? undoStack : redoStack); }
      else if (mod && e.code === 'KeyY') { e.preventDefault(); travel(redoStack, undoStack); }
      else if (!mod && ed.onKey) ed.onKey(e);
    });
    let last = 0;
    const tick = (t) => { if (ed.onFrame && t - last > 160) { last = t; ed.onFrame(t); } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
})(window.EF);
