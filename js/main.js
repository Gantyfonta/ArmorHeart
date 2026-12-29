/* Boots the game: picks the data source, wires input, runs a fixed-step loop. */
(function (EF) {
  'use strict';
  const missing = [];
  if (!window.EF_PACK3) missing.push('data/pack3.js');
  if (!EF.updateBoss) missing.push('js/bosses.js');
  if (!EF.updateCustom) missing.push('js/attacks.js');
  if (!window.EF_PACK4) missing.push('data/pack4.js');
  if (!EF.Game.prototype.drawGear) missing.push('js/gear.js');
  if (!EF.Game.prototype.openLoot) missing.push('js/loot.js');
  let waiting = missing.length;
  if (!waiting) return boot();
  console.warn('index.html is out of date; loading ' + missing.join(', '));
  for (const src of missing) {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = s.onerror = () => { if (!--waiting) boot(); };
    document.body.appendChild(s);
  }

  function boot() {
  const params = new URLSearchParams(location.search);
  const canvas = document.getElementById('screen');
  let data = window.GAME_DATA;
  const options = {};

  if (params.has('playtest')) {
    try {
      data = EF.parseProject(localStorage.getItem(EF.DRAFT_KEY) || '');
      options.playtest = true;
      options.level = params.get('playtest') || undefined;
      options.allTools = params.get('all') === '1';
      if (params.has('x')) options.at = { x: +params.get('x'), y: +params.get('y') };
    } catch (e) { console.warn('No editor draft found, running the published game.', e); }
  }
  if (!data) { document.body.textContent = 'Could not load data/game.js'; return; }
  EF.upgrade(data);
  document.title = data.meta.title;
  EF.initAudio(data);

  const game = new EF.Game(data, canvas, options);
  EF.game = game;

  function resize() {
    const s = Math.min(innerWidth / EF.VIEW_W, innerHeight / EF.VIEW_H);
    const scale = s >= 1 ? Math.floor(s) : s;
    canvas.style.width = EF.VIEW_W * scale + 'px';
    canvas.style.height = EF.VIEW_H * scale + 'px';
  }
  addEventListener('resize', resize);
  resize();

  const KEYS = {
    ArrowLeft: ['left'], KeyA: ['left'], ArrowRight: ['right'], KeyD: ['right'], ArrowUp: ['up'], KeyW: ['up'], ArrowDown: ['down'], KeyS: ['down'],
    Space: ['jump'], KeyZ: ['jump'], KeyK: ['jump'], KeyX: ['attack'], KeyJ: ['attack'], ShiftLeft: ['dash'], ShiftRight: ['dash'], KeyC: ['dash'], KeyL: ['dash'],
    KeyF: ['heal'], KeyV: ['heal'], KeyQ: ['prev'], KeyE: ['next'], KeyG: ['use'], KeyR: ['cycle'], Escape: ['pause'], KeyP: ['pause'], Enter: ['start']
  };
  const keyHeld = {}, touchHeld = {};
  let padHeld = {};
  const press = (a) => { game.input.pressed[a] = true; };

  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    game.click((e.clientX - r.left) * EF.VIEW_W / r.width, (e.clientY - r.top) * EF.VIEW_H / r.height);
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) EF.toggleMute();
    const acts = KEYS[e.code];
    if (!acts) return;
    e.preventDefault();
    for (const a of acts) { if (!e.repeat) press(a); keyHeld[e.code] = a; }
  });
  addEventListener('keyup', (e) => { delete keyHeld[e.code]; });
  addEventListener('blur', () => { for (const k in keyHeld) delete keyHeld[k]; });

  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) document.body.classList.add('touch');
  document.querySelectorAll('[data-act]').forEach((btn) => {
    const act = btn.dataset.act;
    const on = (e) => { e.preventDefault(); touchHeld[act] = true; press(act); };
    const off = (e) => { e.preventDefault(); delete touchHeld[act]; };
    btn.addEventListener('pointerdown', on);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => btn.addEventListener(t, off));
  });

  function pollPad() {
    const pad = navigator.getGamepads && Array.from(navigator.getGamepads()).find(Boolean);
    const now = {};
    if (pad) {
      const b = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      now.left = b(14) || pad.axes[0] < -0.4; now.right = b(15) || pad.axes[0] > 0.4;
      now.up = b(12) || pad.axes[1] < -0.5; now.down = b(13) || pad.axes[1] > 0.5;
      now.jump = b(0); now.attack = b(2); now.dash = b(7) || b(5); now.heal = b(1); now.prev = b(4); now.next = b(3); now.pause = b(9); now.use = b(6); now.cycle = b(8);
    }
    for (const a in now) if (now[a] && !padHeld[a]) press(a);
    padHeld = now;
  }

  const STEP = 1 / 60;
  let last = performance.now(), acc = 0;
  function frame(t) {
    acc += Math.min(0.1, (t - last) / 1000);
    last = t;
    pollPad();
    while (acc >= STEP) {
      const held = {};
      for (const k in keyHeld) held[keyHeld[k]] = true;
      for (const a in touchHeld) held[a] = true;
      for (const a in padHeld) if (padHeld[a]) held[a] = true;
      game.input.held = held;
      game.update(STEP);
      acc -= STEP;
    }
    game.draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  focus();
  }
})(window.EF);
