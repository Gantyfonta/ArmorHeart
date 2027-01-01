/* "custom" enemies (pick movement, gravity and attacks) and the attacks made for them.
 * Every attack here can also be used by bosses, and bosses' attacks by custom enemies. */
(function (EF) {
  'use strict';
  const T = EF.TILE;
  const K = EF.attackKit;
  const A = EF.bossAttack;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const P = (g) => g.player;
  const dx = (g, e) => P(g).x + P(g).w / 2 - (e.x + e.w / 2);
  const dy = (g, e) => P(g).y + P(g).h / 2 - (e.y + e.h / 2);
  const touching = (g, x, y, w, h) => { const p = P(g); return p.x < x + w && p.x + p.w > x && p.y < y + h && p.y + p.h > y; };
  const afflict = (g, kind, secs) => { const s = P(g).status; s[kind] = Math.max(s[kind] || 0, secs); };
  const around = (g, e, r, warn, active, color, extra) => {
    const z = Object.assign({ x: e.x - r, y: e.y - r, w: e.w + r * 2, h: e.h + r * 2, warn, active, damage: e.def.damage || 1, color, owner: e, follow: { dx: -r, dy: -r } }, extra);
    g.zones.push(z);
    return z;
  };

  A('thwomp', { label: 'Crusher slam (drops on you)', uses: ['size', 'speed', 'duration'], defaults: { size: 22, speed: 320, duration: 0.7, windup: 0.3 }, art: false,
    when: (g, e, a) => Math.abs(dx(g, e)) < a.size && dy(g, e) > 8,
    start(g, e, a, s) { s.home = e.y; s.phase = 'fall'; },
    update(g, e, a, s) {
      e.flying = true; e.vx = 0;
      if (s.phase === 'fall') {
        e.vy = a.speed;
        if (s.bumped || e.ground || s.t > 3) {
          s.phase = 'rest'; s.at = s.t; g.shake = 9; EF.sfx('break');
          K.zone(g, e, e.x - 14, e.y + e.h - 8, e.w + 28, 8, 0, 0.12, '#a39fbc');
          g.spark(e.x + e.w / 2, e.y + e.h, '#a39fbc', 20, 110);
        }
      } else if (s.phase === 'rest') { e.vy = 0; if (s.t - s.at > a.duration) s.phase = 'rise'; }
      else {
        e.vy = -60;
        if (e.y <= s.home || s.t > 9) { e.y = Math.max(e.y, s.home); e.vy = 0; return true; }
      }
      return false;
    } });

  A('block', { label: 'Conjure a temporary block', uses: ['count', 'duration'], defaults: { count: 1, duration: 3, target: 'front' }, artLabel: 'Block art', picksTarget: true,
    start(g, e, a) {
      const p = P(g), face = e.face;
      let tx, ty;
      if (a.target === 'above') { tx = Math.floor((p.x + p.w / 2) / T); ty = Math.floor(p.y / T) - 2; }
      else if (a.target === 'under') { tx = Math.floor((p.x + p.w / 2) / T); ty = Math.floor((p.y + p.h + 1) / T); }
      else { tx = Math.floor((p.x + p.w / 2) / T) + (dx(g, e) > 0 ? -2 : 2); ty = Math.floor((p.y + p.h - 1) / T); }
      for (let i = 0; i < a.count; i++) {
        const x = a.target === 'front' ? tx : tx + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (face || 1);
        const y = a.target === 'front' ? ty - i : ty;
        g.addTempBlock(x, y, a.sprite || 'conjured_block', a.duration);
      }
      EF.sfx('break');
    },
    update: (g, e, a, s) => s.t > 0.4 });

  A('lunge', { label: 'Lunge', uses: ['speed', 'duration'], defaults: { speed: 220, duration: 0.3, range: 90 }, art: false,
    update(g, e, a, s) { e.vx = e.face * a.speed; return s.t > a.duration || s.bumped; } });

  A('pounce', { label: 'Pounce', uses: ['power'], defaults: { power: 230, range: 130 }, art: false,
    start(g, e, a) { e.vy = -a.power; e.vx = clamp(dx(g, e) * 1.5, -200, 200); },
    update(g, e, a, s) { if (e.def.gravity === false) e.vy += 700 / 60; return (s.t > 0.2 && (e.ground || s.bumped)) || s.t > 1.4; } });

  A('roll', { label: 'Rolling ball (bounces off walls)', uses: ['speed', 'duration'], defaults: { speed: 170, duration: 2.5 }, art: false,
    start(g, e, a, s) { s.dir = e.face; e.shielded = true; },
    update(g, e, a, s) {
      e.vx = s.dir * a.speed;
      if (g.boxHitsSolid(e.x + s.dir * 3, e.y, e.w, e.h - 2)) { s.dir = -s.dir; e.face = s.dir; g.shake = 3; EF.sfx('hit'); }
      if (s.t > a.duration) { e.shielded = false; return true; }
      return false;
    } });

  A('burrow', { label: 'Burrow and erupt', uses: ['duration'], defaults: { duration: 1.2 }, art: false,
    start(g, e) { e.hidden = true; g.spark(e.x + e.w / 2, e.y + e.h, '#a86c3c', 14, 70); },
    update(g, e, a, s) {
      e.vx = e.vy = 0; e.flying = true;
      if (s.t < a.duration) { if (Math.random() < 0.6) g.spark(P(g).x + 4, P(g).y + P(g).h, '#a86c3c', 1, 25, -30); return false; }
      if (!s.out) {
        s.out = true;
        const x = clamp(P(g).x + P(g).w / 2 - e.w / 2, T, (g.W - 1) * T - e.w), y = K.floorY(g, x + e.w / 2, P(g).y) - e.h;
        if (!g.boxHitsSolid(x, y, e.w, e.h)) { e.x = x; e.y = y; }
        K.zone(g, e, e.x - 4, e.y, e.w + 8, e.h, 0.5, 0.2, '#a86c3c');
      }
      if (s.t < a.duration + 0.55) return false;
      e.hidden = false; e.vy = -150; EF.sfx('break');
      return true;
    } });

  A('vanish', { label: 'Turn invisible and ambush', uses: ['duration'], defaults: { duration: 1.5 }, art: false,
    start(g, e) { e.hidden = true; g.spark(e.x + e.w / 2, e.y + e.h / 2, '#d8d6e8', 16, 60); },
    update(g, e, a, s) {
      if (e.def.move !== 'still') e.vx = Math.sign(dx(g, e)) * e.def.speed * 1.6;
      if (s.t < a.duration) return false;
      e.hidden = false; e.face = dx(g, e) < 0 ? -1 : 1; e.vx = 0;
      g.spark(e.x + e.w / 2, e.y + e.h / 2, '#d8d6e8', 16, 60);
      return true;
    } });

  A('tongue', { label: 'Grab and drag you in', uses: ['size', 'speed'], defaults: { size: 90, speed: 260, range: 90, windup: 0.5 }, art: false,
    start(g, e, a, s) { const d = Math.hypot(dx(g, e), dy(g, e)) || 1; s.ux = dx(g, e) / d; s.uy = dy(g, e) / d; s.len = 0; },
    update(g, e, a, s, dt) {
      e.vx = 0;
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2, p = P(g);
      if (!s.caught) s.len += a.speed * dt;
      const tx = cx + s.ux * s.len, ty = cy + s.uy * s.len;
      if (!s.caught && touching(g, tx - 4, ty - 4, 8, 8)) { if (!p.shield) s.caught = true; else return true; }
      if (s.caught) {
        const nx = cx - s.ux * 8 - p.w / 2 - p.x, ny = cy - p.h / 2 - p.y, d = Math.hypot(nx, ny) || 1, step = Math.min(d, 170 * dt);
        if (!g.boxHitsSolid(p.x + nx / d * step, p.y, p.w, p.h)) p.x += nx / d * step;
        if (!g.boxHitsSolid(p.x, p.y + ny / d * step, p.w, p.h)) p.y += ny / d * step;
        p.vx = p.vy = 0; s.len = Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy);
      }
      for (let k = 0; k < s.len; k += 3) g.particles.push({ x: cx + s.ux * k, y: cy + s.uy * k, vx: 0, vy: 0, life: 0.03, color: '#d66fc2', size: 2, g: 0 });
      return s.len > a.size || s.t > 1.2 || g.solidAt(Math.floor(tx / T), Math.floor(ty / T));
    } });

  A('bristle', { label: 'Bristle with spikes', uses: ['size', 'duration'], defaults: { size: 7, duration: 1.5, range: 70 }, art: false,
    start(g, e, a) { around(g, e, a.size, 0.3, a.duration, '#a39fbc', { spiky: true }); },
    update(g, e, a, s) { e.vx = 0; return s.t > a.duration + 0.3; } });

  A('explode', { label: 'Self-destruct', uses: ['size'], defaults: { size: 30, range: 50, windup: 0.9 }, art: false,
    start(g, e, a) {
      const x = e.x + e.w / 2, y = e.y + e.h / 2, r = a.size;
      g.zones.push({ x: x - r, y: y - r, w: r * 2, h: r * 2, warn: 0, active: 0.15, damage: Math.max(1, e.def.damage || 1), color: '#f2a14a' });
      for (let ty = Math.floor((y - r) / T); ty <= Math.floor((y + r) / T); ty++)
        for (let tx = Math.floor((x - r) / T); tx <= Math.floor((x + r) / T); tx++) { const t = g.tileAt(tx, ty); if (t && t.breakable && g.tiles[ty]) g.breakTile(tx, ty); }
      g.spark(x, y, '#f2a14a', 34, 170); g.shake = 8; EF.sfx('break');
      e.dead = true;
    } });

  A('frost', { label: 'Chill aura (slows you)', uses: ['size', 'duration'], defaults: { size: 34, duration: 2.5, range: 80 }, art: false,
    start(g, e, a) { around(g, e, a.size, 0.5, 0.4, '#a8ecf2', { damage: 0, effect: { slow: a.duration } }); },
    update: (g, e, a, s) => s.t > 0.9 });

  A('cloud', { label: 'Poison cloud', uses: ['size', 'duration'], defaults: { size: 22, duration: 3, range: 110 }, art: false,
    start(g, e, a) { g.zones.push({ x: P(g).x + P(g).w / 2 - a.size, y: P(g).y + P(g).h - a.size, w: a.size * 2, h: a.size, warn: 0.8, active: a.duration, damage: e.def.damage || 1, color: '#7cc65a', cloud: true }); },
    update: (g, e, a, s) => s.t > 0.5 });

  A('trail', { label: 'Leave a burning trail', uses: ['duration', 'speed'], defaults: { duration: 2.5, speed: 70 }, art: false,
    update(g, e, a, s) {
      if (e.def.move !== 'still') { if (g.boxHitsSolid(e.x + e.face * 3, e.y, e.w, e.h - 2)) e.face = -e.face; e.vx = e.face * a.speed; }
      if (s.t >= (s.next || 0)) { s.next = s.t + 0.22; g.zones.push({ x: e.x + e.w / 2 - 6, y: e.y + e.h - 5, w: 12, h: 5, warn: 0.15, active: 2.5, damage: e.def.damage || 1, color: '#e0603f' }); }
      return s.t > a.duration;
    } });

  A('gust', { label: 'Gust (blows you away)', uses: ['speed', 'duration'], defaults: { speed: 130, duration: 1.2, range: 120 }, art: false,
    update(g, e, a, s, dt) {
      e.vx = 0;
      const p = P(g), dir = dx(g, e) < 0 ? -1 : 1, move = dir * a.speed * dt;
      if (!p.shield && !g.boxHitsSolid(p.x + move, p.y, p.w, p.h)) p.x += move;
      g.particles.push({ x: e.x + e.w / 2 + dir * Math.random() * 60, y: e.y + Math.random() * e.h, vx: dir * 180, vy: 0, life: 0.25, color: '#d8d6e8', size: 1, g: 0 });
      return s.t > a.duration;
    } });

  A('screech', { label: 'Screech (stuns if grounded)', uses: ['size', 'duration'], defaults: { size: 70, duration: 1, range: 70, windup: 0.8 }, art: false,
    start(g, e, a) {
      if (P(g).ground && !P(g).shield && Math.hypot(dx(g, e), dy(g, e)) < a.size) afflict(g, 'stun', a.duration);
      for (let i = 0; i < 30; i++) { const an = i / 30 * Math.PI * 2; g.particles.push({ x: e.x + e.w / 2, y: e.y + e.h / 2, vx: Math.cos(an) * a.size * 3, vy: Math.sin(an) * a.size * 3, life: 0.33, color: '#ffe07a', size: 2, g: 0 }); }
      g.shake = 4; EF.sfx('hurt');
    },
    update: (g, e, a, s) => s.t > 0.5 });

  A('snare', { label: 'Snare (roots your feet)', uses: ['duration'], defaults: { duration: 1.5, range: 120 }, art: false,
    start(g, e, a) {
      const x = P(g).x + P(g).w / 2, y = K.floorY(g, x, P(g).y);
      g.zones.push({ x: x - 12, y: y - 7, w: 24, h: 7, warn: 0.7, active: 0.6, damage: 0, effect: { root: a.duration }, color: '#d8d6e8' });
    },
    update: (g, e, a, s) => s.t > 0.5 });

  A('confuse', { label: 'Hex (reverses left and right)', uses: ['duration', 'size'], defaults: { duration: 3, size: 100, range: 100, windup: 0.8 }, art: false,
    start(g, e, a) { if (!P(g).shield && Math.hypot(dx(g, e), dy(g, e)) < a.size) { afflict(g, 'confuse', a.duration); g.spark(P(g).x + 4, P(g).y, '#d66fc2', 18, 60); EF.sfx('talk'); } },
    update: (g, e, a, s) => s.t > 0.5 });

  A('steal', { label: 'Snatch coins (kill it to recover)', uses: ['count'], defaults: { count: 5, range: 40, windup: 0.25 }, art: false,
    update(g, e, a, s) {
      e.vx = e.face * 150;
      if (!s.done && touching(g, e.x - 3, e.y, e.w + 6, e.h)) {
        s.done = true;
        const n = Math.min(a.count, g.save.coins);
        g.save.coins -= n; e.stolen = (e.stolen || 0) + n;
        if (n) g.toast('-' + n + ' coins!');
      }
      return s.t > 0.35;
    } });

  A('mine', { label: 'Drop a proximity mine', uses: ['count', 'duration'], defaults: { count: 3, duration: 8 }, artLabel: 'Mine art',
    start(g, e, a) {
      if (g.mines.filter((m) => m.owner === e).length >= a.count) return;
      g.mines.push({ x: e.x + e.w / 2 - 5, y: K.floorY(g, e.x + e.w / 2, e.y + e.h - 2) - 8, w: 10, h: 8, t: a.duration, arm: 0.8, damage: e.def.damage || 1, sprite: a.sprite || 'mine', owner: e });
      EF.sfx('talk');
    },
    update: (g, e, a, s) => s.t > 0.3 });

  A('orbit', { label: 'Orbiting blades', uses: ['count', 'size', 'duration'], defaults: { count: 3, size: 24, duration: 3, speed: 3 }, artLabel: 'Blade art',
    update(g, e, a, s) {
      for (let i = 0; i < a.count; i++) {
        const an = s.t * 3.5 + i / a.count * Math.PI * 2, x = e.x + e.w / 2 + Math.cos(an) * a.size, y = e.y + e.h / 2 + Math.sin(an) * a.size;
        g.zones.push({ x: x - 4, y: y - 4, w: 8, h: 8, warn: 0, active: 0.025, damage: e.def.damage || 1, color: '#d8d6e8', sprite: a.sprite || 'mine' });
      }
      return s.t > a.duration;
    } });

  A('rally', { label: 'Rally: heal nearby enemies', uses: ['size', 'heal'], defaults: { size: 90, heal: 10 }, art: false,
    start(g, e, a) {
      for (const o of g.enemies) if (o !== e && !o.dead && o.def.hp && Math.hypot(o.x - e.x, o.y - e.y) < a.size) { o.hp = Math.min(o.def.hp, o.hp + a.heal); g.spark(o.x + o.w / 2, o.y, '#7cc65a', 10, 50); }
      EF.sfx('heal');
    },
    update: (g, e, a, s) => s.t > 0.5 });

  A('clone', { label: 'Split off a copy', uses: [], defaults: { range: 120 }, art: false,
    when: (g, e) => !e.isCopy && !g.enemies.some((o) => o.summonedBy === e && !o.dead),
    start(g, e) {
      // the copy drops no rewards, and a copied boss fights as an ordinary charger
      const def = Object.assign({}, e.def, { coins: 0, reward: '', defeatText: '' }, e.def.behavior === 'boss' ? { behavior: 'charger' } : {});
      const c = Object.assign({}, e, { def, key: undefined, defeatText: '', x: e.x - e.face * 4, hp: Math.max(1, Math.ceil(e.hp / 2)), vx: 0, vy: -120, face: -e.face,
        t: 0, flash: 0, ground: false, mode: 'idle', atk: null, used: {}, last: undefined, casting: false, stolen: 0, home: { x: e.home.x, y: e.home.y },
        isCopy: true, summonedBy: e });
      g.enemies.push(c);
      g.spark(e.x + e.w / 2, e.y + e.h / 2, '#6fd6b0', 16, 80); EF.sfx('get');
    },
    update: (g, e, a, s) => s.t > 0.5 });

  /* ---------- the custom enemy brain ---------- */
  EF.customDefaults = (def) => {
    if (def.move === undefined) def.move = 'ground';
    for (const [k, v] of Object.entries({ gravity: def.move !== 'fly', pattern: 'patrol', order: 'random' })) if (def[k] === undefined) def[k] = v;
  };

  EF.updateCustom = function (game, e, dt) {
    const d = e.def, p = game.player;
    const move = d.move || 'ground', gravity = d.gravity === undefined ? move !== 'fly' : !!d.gravity, pattern = d.pattern || 'patrol';
    const ddx = dx(game, e), ddy = dy(game, e), dist = Math.hypot(ddx, ddy);
    const sees = dist < (d.sight || 110), toward = ddx < 0 ? -1 : 1;
    const atk = e.atk;
    if (e.home.y0 === undefined) e.home.y0 = e.y;

    if (e.stun > 0 && !atk) { // knocked back
      if (move === 'still') e.vx = 0;
    } else if (!atk) {
      e.casting = false;
      if (move === 'still') { e.vx = 0; if (!gravity) e.vy = 0; e.face = toward; }
      else {
        let dir = 0, fx = 0, fy = 0;
        if (pattern === 'chase' && sees) { dir = Math.abs(ddx) > 4 ? toward : 0; fx = toward; fy = clamp(ddy / 24, -1, 1); }
        else if (pattern === 'flee' && sees) { dir = -toward; fx = -toward; fy = -clamp(ddy / 24, -1, 1); }
        else if (pattern === 'keep' && sees) { // hover at a distance
          dir = Math.abs(ddx) > 80 ? toward : Math.abs(ddx) < 50 ? -toward : 0; fx = dir; fy = clamp((ddy - 32) / 24, -1, 1);
        } else if (pattern === 'wander') {
          if (e.t > (e.nextTurn || 0)) { e.nextTurn = e.t + 0.6 + Math.random() * 1.6; e.wx = Math.floor(Math.random() * 3) - 1; e.wy = Math.random() * 2 - 1; }
          dir = e.wx; fx = e.wx; fy = e.wy + clamp((e.home.y0 - e.y) / 40, -1, 1);
        } else if (pattern !== 'none') {
          dir = e.face || 1; fx = dir; fy = clamp((e.home.y0 - e.y) / 20, -1, 1) + Math.sin(game.time * 3) * 0.3;
        }
        if (move === 'fly') {
          if (pattern === 'patrol' && game.boxHitsSolid(e.x + e.face * 2, e.y, e.w, e.h)) e.face = -e.face;
          else if (dir) e.face = pattern === 'keep' ? toward : dir;
          e.vx = fx * d.speed;
          if (!gravity) e.vy = fy * d.speed;
          else if (e.ground || (fy < 0.2 && e.vy > 30 && e.y > (sees && pattern === 'chase' ? p.y : e.home.y0))) e.vy = -150; // flaps to stay up
        } else {
          if (dir) e.face = pattern === 'keep' ? toward : dir;
          if (dir && (e.ground || !gravity)) {
            const walk = pattern === 'keep' ? dir : e.face;
            const ahead = walk > 0 ? e.x + e.w + 1 : e.x - 1;
            const floor = game.tileAt(Math.floor(ahead / T), Math.floor((e.y + e.h + 2) / T));
            const ledge = gravity && (!floor || floor.hazard || !(floor.solid || floor.oneway));
            const wall = game.boxHitsSolid(e.x + walk * 2, e.y, e.w, e.h - 1);
            if (ledge || wall) { if (pattern === 'patrol' || pattern === 'wander') { e.face = -e.face; e.wx = -e.wx; } dir = 0; }
          }
          if (e.ground || !gravity) e.vx = dir * d.speed;
          if (!gravity) e.vy = 0;
        }
      }
      // choose an attack
      const list = (d.attacks || []).map(EF.attackSettings);
      if (list.length && sees && e.t > (d.fireDelay || 1)) {
        e.used = e.used || {};
        const ok = list.map((a, i) => ({ a, i })).filter(({ a, i }) => {
          const def = EF.bossAttacks[a.type];
          if (!def || !(Number(a.weight) > 0) || (a.range && dist > a.range)) return false;
          if (a.uses_max && (e.used[i] || 0) >= a.uses_max) return false;
          if (a.phase !== 'any' && (a.phase === 'second') !== (e.hp < d.hp / 2)) return false;
          return !def.when || def.when(game, e, a);
        });
        if (ok.length) {
          let pick;
          if (d.order === 'sequence') pick = ok.find((o) => o.i > (e.last === undefined ? -1 : e.last)) || ok[0];
          else { let roll = Math.random() * ok.reduce((n, o) => n + Number(o.a.weight), 0); pick = ok.find((o) => (roll -= Number(o.a.weight)) < 0) || ok[ok.length - 1]; }
          e.last = pick.i; e.used[pick.i] = (e.used[pick.i] || 0) + 1;
          if (move !== 'still') e.face = toward;
          e.atk = { a: pick.a, s: { t: 0, rage: 1 }, windup: pick.a.windup, started: false };
          e.t = 0; e.nextTurn = 0;
        }
      }
    } else if (!atk.started) {
      e.casting = true; e.vx = 0; if (!gravity) e.vy = 0;
      atk.windup -= dt;
      if (atk.windup <= 0) {
        atk.started = true; e.casting = false;
        const def = EF.bossAttacks[atk.a.type];
        if (def.start) def.start(game, e, atk.a, atk.s);
      }
    } else {
      atk.s.t += dt;
      const def = EF.bossAttacks[atk.a.type];
      if (!def.update || def.update(game, e, atk.a, atk.s, dt)) { e.atk = null; e.t = 0; e.flying = false; e.shielded = false; e.hidden = false; e.vx = 0; if (!gravity) e.vy = 0; }
    }

    if (e.dead) return;
    if (gravity && !e.flying) e.vy = Math.min(e.vy + game.data.player.gravity * (move === 'fly' ? 0.5 : 1) * dt, 330);
    const hit = game.move(e, dt);
    if (e.atk) e.atk.s.bumped = !!(hit.x || hit.y);
  };
})(window.EF);

/* ---------- animated attacks: these draw their own motion ---------- */
(function (EF) {
  'use strict';
  const T = EF.TILE;
  const K = EF.attackKit;
  const A = EF.bossAttack;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const mid = (o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
  const angleTo = (g, e) => { const a = mid(e), b = mid(g.player); return Math.atan2(b.y - a.y, b.x - a.x); };
  const facing = (g, e) => (mid(g.player).x < mid(e).x ? -1 : 1);
  const dmg = (e) => e.def.damage || 1;
  const touches = (g, x, y, r) => { const p = g.player; return Math.hypot(x - clamp(x, p.x, p.x + p.w), y - clamp(y, p.y, p.y + p.h)) < r; };
  const dot = (g, x, y, color, life, size, vx, vy) => g.particles.push({ x, y, vx: vx || 0, vy: vy || 0, life, color, size: size || 2, g: 0 });
  function shot(g, e, a, x, y, vx, vy, extra) {
    const s = Object.assign({ x: x - 4, y: y - 4, w: 8, h: 8, vx, vy, damage: dmg(e), life: 3, sprite: a.sprite || 'seed' }, extra);
    g.shots.push(s);
    return s;
  }
  /* Move a body towards a point, stopping at walls. */
  function glide(g, e, x, y) {
    if (!g.boxHitsSolid(x, e.y, e.w, e.h)) e.x = x;
    if (!g.boxHitsSolid(e.x, y, e.w, e.h)) e.y = y;
  }
  /* An effect that lives on by itself: update(dt) returns false when it is over. */
  const effect = (g, owner, update, draw) => g.fx.push({ owner, update, draw });
  function line(c, x0, y0, x1, y1, color, width) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    c.fillStyle = color;
    for (let i = 0; i <= n; i++) c.fillRect(Math.round(x0 + (x1 - x0) * i / n - width / 2), Math.round(y0 + (y1 - y0) * i / n - width / 2), width, width);
  }

  A('dashslash', { label: 'Blink slash (dashes through you)', uses: ['size', 'duration'], defaults: { size: 80, duration: 0.28, windup: 0.55, range: 100 }, art: false,
    start(g, e, a, s) { s.from = e.x; s.to = e.x + facing(g, e) * a.size; e.face = facing(g, e); EF.sfx('dash'); },
    update(g, e, a, s) {
      const k = Math.min(1, s.t / a.duration), x = s.from + (s.to - s.from) * ease(k), before = e.x;
      e.vx = 0; e.vy = 0; e.flying = true;
      if (!g.boxHitsSolid(x, e.y, e.w, e.h)) e.x = x;
      for (let i = 0; i <= 3; i++) dot(g, before + (e.x - before) * i / 3 + e.w / 2, e.y + e.h / 2, '#a8ecf2', 0.18, 3);
      if (touches(g, e.x + e.w / 2, e.y + e.h / 2, e.w / 2 + 4)) g.damage(dmg(e), e.x + e.w / 2);
      if (s.t < a.duration + 0.25) return false;
      return true;
    } });

  A('spin', { label: 'Spinning cyclone', uses: ['speed', 'duration', 'size'], defaults: { speed: 75, duration: 2.2, size: 10, windup: 0.6 }, art: false,
    update(g, e, a, s) {
      const ramp = Math.min(1, s.t / 0.4, Math.max(0, (a.duration - s.t) / 0.4));
      e.spin = (e.spin || 0) + 0.5 * ramp;
      if (e.def.move !== 'still') e.vx = clamp((mid(g.player).x - mid(e).x) * 3, -a.speed, a.speed) * ramp;
      const c = mid(e), r = Math.max(e.w, e.h) / 2 + a.size * ramp;
      for (let i = 0; i < 2; i++) { const an = s.t * 14 + i * Math.PI; dot(g, c.x + Math.cos(an) * r, c.y + Math.sin(an) * r * 0.5, '#d8d6e8', 0.15); }
      if (ramp > 0.3 && touches(g, c.x, c.y, r)) g.damage(dmg(e), c.x);
      return s.t > a.duration;
    } });

  A('meteor', { label: 'Meteor shower', uses: ['count', 'speed'], defaults: { count: 6, speed: 190, windup: 0.7 },
    update(g, e, a, s) {
      e.vx = 0;
      s.n = s.n || 0;
      if (s.n < a.count && s.t > s.n * 0.22) {
        const x = g.player.x + (Math.random() - 0.5) * 110, floor = K.floorY(g, x, g.player.y), top = Math.max(T, g.player.y - 120);
        g.zones.push({ x: x - 8, y: floor - 4, w: 16, h: 4, warn: (floor - top) / a.speed, active: 0.01, damage: 0, color: '#f2a14a', owner: e });
        shot(g, e, a, x - 30, top, a.speed * 0.3, a.speed, { life: 4, trail: '#f2a14a' });
        s.n++;
      }
      return s.n >= a.count && s.t > a.count * 0.22 + 0.4;
    } });

  A('wave', { label: 'Wavy volley', uses: ['count', 'speed'], defaults: { count: 5, speed: 95 },
    update(g, e, a, s) {
      e.vx = 0;
      s.n = s.n || 0;
      if (s.n < a.count && s.t > s.n * 0.18) {
        const c = mid(e), dir = facing(g, e);
        shot(g, e, a, c.x, c.y - 9, dir * a.speed, 0, { life: 3.5, age: 0, phase: s.n % 2 ? 1 : -1,
          tick(m, dt) { m.age += dt; m.vy = Math.cos(m.age * 7) * 42 * m.phase; }, trail: '#6fd6b0' });
        s.n++; EF.sfx('shoot');
      }
      return s.n >= a.count && s.t > a.count * 0.18 + 0.3;
    } });

  A('boomerang', { label: 'Boomerang blades', uses: ['count', 'speed'], defaults: { count: 3, speed: 160 },
    start(g, e, a) {
      for (let i = 0; i < a.count; i++) {
        const c = mid(e), an = angleTo(g, e) + (i - (a.count - 1) / 2) * 0.5, ux = Math.cos(an), uy = Math.sin(an);
        shot(g, e, a, c.x, c.y, ux * a.speed, uy * a.speed, { life: 2.8, ghost: true, age: 0, trail: '#d8d6e8',
          tick(m, dt) { m.age += dt; const k = 1 - m.age / 1.1; m.vx = ux * a.speed * Math.max(-1, k); m.vy = uy * a.speed * Math.max(-1, k); } });
      }
      EF.sfx('slash');
    },
    update: (g, e, a, s) => { e.vx = 0; return s.t > 2.1; } });

  A('laser', { label: 'Sweeping laser', uses: ['size', 'duration'], defaults: { size: 140, duration: 1.4, windup: 0.5, range: 130 }, art: false,
    start(g, e, a, s) {
      const dir = facing(g, e), from = angleTo(g, e) - dir * 0.75, sweep = dir * 1.5, warn = 0.6;
      let t = 0;
      const reach = (ang) => { const c = mid(e); let d = 6; while (d < a.size && !g.solidAt(Math.floor((c.x + Math.cos(ang) * d) / T), Math.floor((c.y + Math.sin(ang) * d) / T))) d += 4; return d; };
      const now = () => from + sweep * ease(clamp((t - warn) / a.duration, 0, 1));
      effect(g, e, (dt) => {
        t += dt;
        if (t > warn) {
          const c = mid(e), ang = now(), len = reach(ang), p = mid(g.player);
          const d = clamp((p.x - c.x) * Math.cos(ang) + (p.y - c.y) * Math.sin(ang), 0, len);
          if (touches(g, c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d, 3)) g.damage(dmg(e), c.x);
          dot(g, c.x + Math.cos(ang) * len, c.y + Math.sin(ang) * len, '#ffe07a', 0.2, 2, (Math.random() - 0.5) * 60, -30);
        }
        return t < warn + a.duration;
      }, (cx, cy) => {
        const c = mid(e), ang = now(), len = reach(ang), x = c.x - cx, y = c.y - cy, x1 = x + Math.cos(ang) * len, y1 = y + Math.sin(ang) * len;
        if (t <= warn) line(g.g, x, y, x1, y1, 'rgba(224,96,63,' + (0.25 + 0.5 * t / warn) + ')', 1);
        else { const w = 4 + Math.sin(t * 40); line(g.g, x, y, x1, y1, '#e0603f', Math.round(w)); line(g.g, x, y, x1, y1, '#fff', 1); }
      });
      s.length = warn + a.duration; EF.sfx('shoot');
    },
    update: (g, e, a, s) => { e.vx = 0; if (e.flying === false) e.vy = 0; return s.t > s.length; } });

  A('spikewave', { label: 'Rolling spike wave', uses: ['count'], defaults: { count: 7, windup: 0.6, range: 130 }, art: false,
    start(g, e, a) {
      for (const dir of [-1, 1]) {
        for (let i = 1; i <= a.count; i++) {
          const x = mid(e).x + dir * i * 14;
          if (g.solidAt(Math.floor(x / T), Math.floor((e.y + e.h - 4) / T))) break;
          const y = K.floorY(g, x, e.y + e.h - 4);
          g.zones.push({ x: x - 6, y: y - 14, w: 12, h: 14, warn: 0.2 + i * 0.09, active: 0.3, damage: dmg(e), color: '#a39fbc', rise: true, owner: e });
        }
      }
      g.shake = 5; EF.sfx('break');
    },
    update: (g, e, a, s) => { e.vx = 0; return s.t > 0.4 + a.count * 0.09; } });

  A('bubbles', { label: 'Drifting orbs', uses: ['count', 'duration'], defaults: { count: 5, duration: 4 },
    start(g, e, a) {
      for (let i = 0; i < a.count; i++) {
        const c = mid(e), an = -Math.PI / 2 + (i - (a.count - 1) / 2) * 0.55;
        shot(g, e, a, c.x, c.y, Math.cos(an) * 60, Math.sin(an) * 60, { life: a.duration, age: i, trail: '#a8ecf2',
          tick(m, dt) {
            m.age += dt;
            const dx = g.player.x - m.x, dy = g.player.y - m.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, dt * 1.6);
            m.vx += (dx / d * 42 - m.vx) * k; m.vy += (dy / d * 42 + Math.sin(m.age * 4) * 18 - m.vy) * k;
          } });
      }
      EF.sfx('talk');
    },
    update: (g, e, a, s) => { e.vx = 0; return s.t > 0.6; } });

  A('flurry', { label: 'Three-hit combo', uses: ['size'], defaults: { size: 24, windup: 0.5, range: 60 }, art: false,
    update(g, e, a, s) {
      s.n = s.n || 0;
      const step = s.t % 0.32;
      if (s.n < 3 && s.t > s.n * 0.32) {
        const dir = facing(g, e), up = s.n % 2 ? -1 : 1;
        e.face = dir; s.dir = dir; s.n++;
        let t = 0;
        effect(g, e, (dt) => {
          t += dt;
          const c = mid(e);
          if (t < 0.12 && touches(g, c.x + dir * (e.w / 2 + a.size / 2), c.y, a.size / 2 + 2)) g.damage(dmg(e), c.x);
          return t < 0.18;
        }, (cx, cy) => {
          const c = mid(e), k = ease(Math.min(1, t / 0.14));
          for (let i = 0; i < 9; i++) {
            const an = up * (-1.2 + 2.4 * Math.max(0, k - i * 0.05));
            line(g.g, c.x - cx + dir * Math.cos(an) * a.size * 0.5, c.y - cy + Math.sin(an) * a.size * 0.5,
              c.x - cx + dir * Math.cos(an) * a.size, c.y - cy + Math.sin(an) * a.size, i ? '#a8ecf2' : '#fff', i < 3 ? 2 : 1);
          }
        });
        EF.sfx('slash');
      }
      if (e.def.move !== 'still') e.vx = step < 0.1 ? (s.dir || 1) * 120 : 0;
      return s.t > 1.1;
    } });

  A('nova', { label: 'Expanding ring (dash through it)', uses: ['size', 'duration'], defaults: { size: 100, duration: 0.9, windup: 0.9, range: 100 }, art: false,
    start(g, e, a) {
      const c = mid(e);
      let t = 0, r = 0;
      effect(g, null, (dt) => {
        t += dt; r = 6 + (a.size - 6) * (1 - Math.pow(1 - Math.min(1, t / a.duration), 2));
        const p = mid(g.player);
        if (g.player.dash <= 0 && Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - r) < 6) g.damage(dmg(e), c.x);
        return t < a.duration;
      }, (cx, cy) => {
        g.g.globalAlpha = 1 - 0.6 * t / a.duration;
        for (let i = 0; i < 72; i++) { const an = i / 72 * Math.PI * 2; g.g.fillStyle = i % 2 ? '#ffe07a' : '#fff'; g.g.fillRect(Math.round(c.x - cx + Math.cos(an) * r) - 1, Math.round(c.y - cy + Math.sin(an) * r) - 1, 3, 3); }
        g.g.globalAlpha = 1;
      });
      g.shake = 5; EF.sfx('break');
    },
    update: (g, e, a, s) => { e.vx = 0; return s.t > a.duration * 0.7; } });

  A('scatterbomb', { label: 'Bouncing bombs', uses: ['count', 'size'], defaults: { count: 3, size: 18 },
    start(g, e, a) {
      for (let i = 0; i < a.count; i++) {
        const c = mid(e), vx = facing(g, e) * (45 + i * 35);
        shot(g, e, a, c.x, c.y - 4, vx, -170, { life: 1.8, g: 420, bounce: true, blast: a.size, trail: '#f2a14a' });
      }
      EF.sfx('shoot');
    },
    update: (g, e, a, s) => { e.vx = 0; return s.t > 0.7; } });

  A('swoop', { label: 'Swoop (arcs down through you)', uses: ['duration'], defaults: { duration: 1.5, windup: 0.5, range: 130 }, art: false,
    start(g, e, a, s) {
      const p = mid(g.player), c = mid(e);
      s.x0 = e.x; s.y0 = e.y; s.x2 = clamp(e.x + (p.x - c.x) * 2, T, (g.W - 1) * T - e.w); s.y2 = e.y;
      s.x1 = 2 * (p.x - e.w / 2) - (s.x0 + s.x2) / 2; s.y1 = 2 * (p.y - e.h / 2) - s.y0; // the curve passes through you
      e.face = facing(g, e);
    },
    update(g, e, a, s) {
      const k = ease(Math.min(1, s.t / a.duration)), m = 1 - k;
      e.flying = true; e.vx = e.vy = 0;
      glide(g, e, m * m * s.x0 + 2 * m * k * s.x1 + k * k * s.x2, m * m * s.y0 + 2 * m * k * s.y1 + k * k * s.y2);
      dot(g, e.x + e.w / 2, e.y + e.h / 2, '#d66fc2', 0.22, 2);
      return s.t >= a.duration;
    } });

  A('lightning', { label: 'Lightning strikes', uses: ['count', 'size'], defaults: { count: 3, size: 16, windup: 0.5 }, art: false,
    update(g, e, a, s) {
      e.vx = 0;
      s.n = s.n || 0;
      if (s.n < a.count && s.t > s.n * 0.6) {
        const x = mid(g.player).x, y = K.floorY(g, x, g.player.y);
        let top = Math.floor(g.player.y / T);
        while (top > 0 && !g.solidAt(Math.floor(x / T), top - 1)) top--;
        const y0 = Math.max(top * T, y - 150), warn = 0.5;
        let t = 0, path = null;
        effect(g, e, (dt) => {
          t += dt;
          if (t > warn && !path) {
            path = [[x, y0]];
            for (let py = y0 + 12; py < y; py += 12) path.push([x + (Math.random() - 0.5) * 10, py]);
            path.push([x, y]); g.shake = 4; EF.sfx('break');
            g.spark(x, y, '#ffe07a', 14, 110);
          }
          const p = g.player;
          if (t > warn && t < warn + 0.12 && p.x < x + a.size / 2 && p.x + p.w > x - a.size / 2 && p.y < y && p.y + p.h > y0) g.damage(dmg(e), x);
          return t < warn + 0.22;
        }, (cx, cy) => {
          const c = g.g;
          if (!path) {
            c.fillStyle = 'rgba(255,224,122,' + (0.1 + 0.25 * t / warn) + ')';
            c.fillRect(Math.round(x - a.size / 2 - cx), Math.round(y0 - cy), a.size, Math.round(y - y0));
            c.fillStyle = '#ffe07a'; c.fillRect(Math.round(x - a.size / 2 * t / warn - cx), Math.round(y - 2 - cy), Math.round(a.size * t / warn), 2);
          } else {
            for (let i = 1; i < path.length; i++) {
              line(c, path[i - 1][0] - cx, path[i - 1][1] - cy, path[i][0] - cx, path[i][1] - cy, '#ffe07a', 4);
              line(c, path[i - 1][0] - cx, path[i - 1][1] - cy, path[i][0] - cx, path[i][1] - cy, '#fff', 2);
            }
          }
        });
        s.n++;
      }
      return s.n >= a.count && s.t > (a.count - 1) * 0.6 + 0.7;
    } });
})(window.EF);
