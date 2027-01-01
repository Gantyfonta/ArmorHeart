/* Boss attacks. The editor lists everything registered here (Enemies tab, behaviour "boss").
 * Add your own in custom.js:
 *   EF.bossAttack('id', { label, uses: ['count'], defaults: { count: 3 },
 *     start(game, boss, a, s) {},                 // once, after the wind-up
 *     update(game, boss, a, s, dt) { return true; } // every frame; true = finished
 *   });
 *   a = this attack's settings, s = scratch state for this use (s.t = seconds since start).
 */
(function (EF) {
  'use strict';
  const T = EF.TILE;
  EF.bossAttacks = EF.bossAttacks || {};
  EF.bossAttack = (id, def) => { EF.bossAttacks[id] = def; };
  EF.ATTACK_FIELDS = {
    count: 'How many', speed: 'Speed', power: 'Jump / height', duration: 'Seconds', size: 'Size (pixels)', heal: 'Health restored', uses_max: 'Times per fight'
  };
  EF.DEFAULT_ATTACKS = [{ type: 'leap' }, { type: 'charge' }, { type: 'spread' }];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mid = (o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
  const aim = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);

  /* a shot leaving the boss at angle `ang` */
  function shot(game, e, a, ang, speed, extra) {
    const c = mid(e);
    const s = Object.assign({ x: c.x - 4, y: c.y - 4, w: 8, h: 8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      damage: e.def.damage || 1, life: 3, sprite: a.sprite || 'seed' }, extra);
    game.shots.push(s);
    return s;
  }
  /* a marked area that flashes, then hurts */
  function zone(game, e, x, y, w, h, warn, active, color) {
    game.zones.push({ x, y, w, h, warn, active, damage: e.def.damage || 1, color: color || '#f2a14a', owner: e });
  }
  /* first solid tile below a point, and the ceiling above it */
  function floorY(game, x, y) {
    let ty = Math.max(0, Math.floor(y / T));
    while (ty < game.H && !game.solidAt(Math.floor(x / T), ty)) ty++;
    return ty * T;
  }
  function ceilingY(game, x, y) {
    let ty = Math.floor(y / T);
    while (ty > 0 && !game.solidAt(Math.floor(x / T), ty - 1)) ty--;
    return ty * T;
  }
  function shockwaves(game, e, a, speed) {
    for (const dir of [-1, 1]) game.shots.push({ x: e.x + e.w / 2 - 4, y: e.y + e.h - 8, w: 8, h: 8, vx: dir * speed, vy: 0, damage: e.def.damage || 1, life: 2, sprite: a.sprite || 'seed' });
  }
  EF.attackKit = { zone, floorY };
  const A = EF.bossAttack;
  const towardPlayer = (game, e) => (game.player.x + game.player.w / 2 < e.x + e.w / 2 ? -1 : 1);

  A('leap', { label: 'Leap slam', uses: ['power', 'speed'], defaults: { power: 300, speed: 120 },
    start(g, e, a, s) { e.vy = -a.power; e.vx = towardPlayer(g, e) * clamp(Math.abs(g.player.x - e.x), 40, 150) * s.rage; },
    update(g, e, a, s) {
      if (!(e.ground && s.t > 0.15) && s.t < 3) return false;
      g.shake = 8; EF.sfx('break'); shockwaves(g, e, a, a.speed); return true;
    } });

  A('charge', { label: 'Charge', uses: ['speed', 'duration'], defaults: { speed: 160, duration: 1.1 },
    update(g, e, a, s) { e.vx = e.face * a.speed * s.rage; return s.t > a.duration; } });

  A('hop', { label: 'Bouncing hops', uses: ['count', 'power'], defaults: { count: 3, power: 220 },
    update(g, e, a, s) {
      if (s.n === undefined) s.n = 0;
      if (e.ground && s.t > (s.next || 0)) {
        if (s.n >= a.count) return true;
        s.n++; s.next = s.t + 0.2; e.face = towardPlayer(g, e); e.vy = -a.power; e.vx = e.face * 85 * s.rage; e.ground = false; EF.sfx('jump');
      }
      return s.t > 8;
    } });

  A('slash', { label: 'Melee sweep', uses: ['size', 'duration'], defaults: { size: 36, duration: 0.25 },
    start(g, e, a) { zone(g, e, e.face > 0 ? e.x + e.w : e.x - a.size, e.y, a.size, e.h, 0.15, a.duration, '#d8d6e8'); EF.sfx('slash'); },
    update(g, e, a, s) { e.vx = 0; return s.t > a.duration + 0.3; } });

  A('spread', { label: 'Spread shot', uses: ['count', 'speed'], defaults: { count: 3, speed: 120 },
    start(g, e, a) {
      const base = aim(mid(e), mid(g.player)), n = Math.max(1, a.count);
      for (let i = 0; i < n; i++) shot(g, e, a, base + (i - (n - 1) / 2) * 0.28, a.speed);
      EF.sfx('shoot');
    },
    update: (g, e, a, s) => s.t > 0.45 });

  A('volley', { label: 'Aimed volley', uses: ['count', 'speed'], defaults: { count: 5, speed: 150 },
    update(g, e, a, s) {
      s.n = s.n || 0;
      if (s.n < a.count && s.t >= s.n * 0.18) { s.n++; shot(g, e, a, aim(mid(e), mid(g.player)), a.speed); EF.sfx('shoot'); }
      return s.n >= a.count && s.t > a.count * 0.18 + 0.2;
    } });

  A('ring', { label: 'Ring burst', uses: ['count', 'speed'], defaults: { count: 12, speed: 90 },
    start(g, e, a) { for (let i = 0; i < a.count; i++) shot(g, e, a, (i / a.count) * Math.PI * 2, a.speed); EF.sfx('shoot'); },
    update: (g, e, a, s) => s.t > 0.5 });

  A('spiral', { label: 'Spiral stream', uses: ['count', 'speed'], defaults: { count: 24, speed: 90 },
    update(g, e, a, s) {
      s.n = s.n || 0;
      while (s.n < a.count && s.t >= s.n * 0.07) { shot(g, e, a, s.n * 0.55, a.speed); s.n++; if (s.n % 4 === 0) EF.sfx('talk'); }
      return s.n >= a.count;
    } });

  A('homing', { label: 'Homing orbs', uses: ['count', 'speed', 'duration'], defaults: { count: 3, speed: 65, duration: 4 },
    start(g, e, a) {
      for (let i = 0; i < a.count; i++) shot(g, e, a, -Math.PI / 2 + (i - (a.count - 1) / 2) * 0.9, a.speed, { homing: a.speed, life: a.duration });
      EF.sfx('shoot');
    },
    update: (g, e, a, s) => s.t > 0.6 });

  A('lob', { label: 'Lobbed bombs', uses: ['count', 'size'], defaults: { count: 3, size: 24 },
    start(g, e, a) {
      const c = mid(e), dx = g.player.x - c.x;
      for (let i = 0; i < a.count; i++) {
        lob(g, e, a, dx / 0.9 + (i - (a.count - 1) / 2) * 40);
      }
      EF.sfx('shoot');
    },
    update: (g, e, a, s) => s.t > 0.6 });
  function lob(g, e, a, vx) {
    const c = mid(e);
    g.shots.push({ x: c.x - 4, y: e.y, w: 8, h: 8, vx, vy: -230, g: 500, blast: a.size, damage: e.def.damage || 1, life: 4, sprite: a.sprite || 'bomb', owner: e });
  }

  A('rain', { label: 'Falling debris', uses: ['count', 'speed'], defaults: { count: 8, speed: 60 },
    update(g, e, a, s) {
      s.n = s.n || 0;
      if (s.n < a.count && s.t >= s.n * 0.16) {
        const x = clamp(g.player.x + (s.n === 0 ? 0 : (Math.random() - 0.5) * 220), T + 4, (g.W - 1) * T - 8);
        const top = ceilingY(g, x, g.player.y);
        zone(g, e, x, top, 8, 4, 0.55, 0, '#e0603f'); // marker on the ceiling
        g.shots.push({ x, y: top + 2, w: 8, h: 8, vx: 0, vy: a.speed, g: 420, delay: 0.55, damage: e.def.damage || 1, life: 4, sprite: a.sprite || 'seed' });
        s.n++;
      }
      return s.n >= a.count && s.t > a.count * 0.16 + 0.6;
    } });

  A('beam', { label: 'Beam', uses: ['size', 'duration'], defaults: { size: 10, duration: 0.6 },
    start(g, e, a, s) {
      const y = e.y + e.h * 0.45 - a.size / 2;
      let x = e.face > 0 ? e.x + e.w : e.x;
      while (x > 0 && x < g.W * T && !g.solidAt(Math.floor(x / T), Math.floor((y + a.size / 2) / T))) x += e.face * 4;
      const from = e.face > 0 ? e.x + e.w : x, to = e.face > 0 ? x : e.x;
      zone(g, e, from, y, Math.max(0, to - from), a.size, 0.6, a.duration, '#a8ecf2');
      EF.sfx('heal'); s.len = 0.6 + a.duration;
    },
    update(g, e, a, s) { e.vx = 0; e.vy = 0; return s.t > s.len + 0.2; } });

  A('pillars', { label: 'Ground eruptions', uses: ['count', 'size'], defaults: { count: 4, size: 48 },
    update(g, e, a, s) {
      s.n = s.n || 0;
      if (s.n < a.count && s.t >= s.n * 0.45) {
        const x = g.player.x + g.player.w / 2 - 8, base = floorY(g, x + 8, g.player.y);
        zone(g, e, x, base - a.size, 16, a.size, 0.55, 0.3, '#f2a14a');
        s.n++;
      }
      return s.n >= a.count && s.t > a.count * 0.45 + 0.5;
    } });

  A('quake', { label: 'Floor quake (jump it!)', uses: ['duration'], defaults: { duration: 0.35 },
    start(g, e, a) {
      const y = floorY(g, e.x + e.w / 2, e.y + e.h - 2);
      zone(g, e, T, y - 8, (g.W - 2) * T, 8, 0.9, a.duration, '#a86c3c');
    },
    update(g, e, a, s) {
      if (!s.hit && s.t > 0.9) { s.hit = true; g.shake = 9; EF.sfx('break'); }
      return s.t > 0.9 + a.duration;
    } });

  A('dive', { label: 'Rise and dive', uses: ['power', 'speed'], defaults: { power: 80, speed: 260 },
    start(g, e) { e.vy = -200; e.vx = 0; },
    update(g, e, a, s) {
      e.flying = true;
      if (!s.aim) {
        if (s.t < a.power / 200) { e.vy = -200; e.vx = 0; return false; }
        const ang = aim(mid(e), mid(g.player)); s.aim = { x: Math.cos(ang) * a.speed * s.rage, y: Math.sin(ang) * a.speed * s.rage }; s.at = s.t + 0.3;
      }
      if (s.t < s.at) { e.vx = 0; e.vy = 0; return false; }
      e.vx = s.aim.x; e.vy = s.aim.y;
      if (s.t > s.at + 0.05 && (e.ground || s.bumped || s.t > s.at + 1.5)) { g.shake = 6; EF.sfx('break'); return true; }
      return false;
    } });

  A('teleport', { label: 'Teleport', uses: ['count'], defaults: { count: 1 },
    update(g, e, a, s) {
      s.n = s.n || 0;
      if (s.t < s.n * 0.6 + 0.3) return false;
      const p = g.player;
      for (let i = 0; i < 24; i++) {
        const side = Math.random() < 0.5 ? -1 : 1, x = p.x + side * (40 + Math.random() * 70), y = p.y + p.h - e.h - (e.def.movement === 'float' ? 32 : 0);
        if (x < T || x + e.w > (g.W - 1) * T || g.boxHitsSolid(x, y, e.w, e.h)) continue;
        g.spark(e.x + e.w / 2, e.y + e.h / 2, '#d66fc2', 18, 100);
        e.x = x; e.y = y; e.vx = e.vy = 0; e.face = towardPlayer(g, e);
        g.spark(e.x + e.w / 2, e.y + e.h / 2, '#d66fc2', 18, 100);
        EF.sfx('dash');
        break;
      }
      s.n++;
      return s.n >= a.count;
    } });

  A('summon', { label: 'Summon minions', uses: ['count'], defaults: { count: 2 }, picksEnemy: true,
    start(g, e, a) {
      const def = g.data.enemies[a.enemy || 'crawler'];
      if (!def || def.behavior === 'boss') return;
      let alive = g.enemies.filter((o) => o.summonedBy === e && !o.dead).length;
      for (let i = 0; alive < a.count && i < a.count; i++, alive++) {
        let x = e.x + e.w / 2 + (i % 2 ? 1 : -1) * (24 + i * 10);
        x = clamp(x, T * 1.5 + def.w / 2, (g.W - 1.5) * T - def.w / 2);
        g.addEnemy(a.enemy || 'crawler', x, e.y + e.h - 2);
        const m = g.enemies[g.enemies.length - 1];
        if (g.boxHitsSolid(m.x, m.y, m.w, m.h)) { m.x = e.x; m.y = e.y; }
        m.summonedBy = e;
        g.spark(x, e.y + e.h - 6, '#d66fc2', 14, 80);
      }
      EF.sfx('get');
    },
    update: (g, e, a, s) => s.t > 0.6 });

  A('shield', { label: 'Guard (cannot be hurt)', uses: ['duration'], defaults: { duration: 2 },
    start(g, e) { e.shielded = true; },
    update(g, e, a, s) { e.vx = 0; if (s.t < a.duration) return false; e.shielded = false; return true; } });

  A('heal', { label: 'Heal itself', uses: ['heal', 'duration', 'uses_max'], defaults: { heal: 30, duration: 1.5, uses_max: 2 },
    update(g, e, a, s) {
      e.vx = 0;
      if (Math.random() < 0.5) g.spark(e.x + Math.random() * e.w, e.y + e.h, '#7cc65a', 1, 30, -70);
      if (s.hp === undefined) s.hp = e.hp;
      if (e.hp < s.hp - 15) return true; // enough damage interrupts it
      if (s.t < a.duration) return false;
      e.hp = Math.min(e.def.hp, e.hp + a.heal); EF.sfx('heal'); return true;
    } });

  A('vacuum', { label: 'Pull player in', uses: ['speed', 'duration'], defaults: { speed: 70, duration: 1.6 },
    update(g, e, a, s, dt) {
      e.vx = 0;
      const p = g.player, dx = -towardPlayer(g, e) * a.speed * dt;
      if (!g.boxHitsSolid(p.x + dx, p.y, p.w, p.h)) p.x += dx;
      g.particles.push({ x: p.x + p.w / 2 + (Math.random() - 0.5) * 30, y: p.y + Math.random() * p.h, vx: -towardPlayer(g, e) * 90, vy: 0, life: 0.3, color: '#a8ecf2', size: 1, g: 0 });
      return s.t > a.duration;
    } });

  /* ---------- the boss brain ---------- */
  EF.bossDefaults = (def) => {
    for (const [k, v] of Object.entries({ movement: 'walk', order: 'random', phaseAt: 50, rage: 1.4 })) if (def[k] === undefined) def[k] = v;
  };
  EF.attackSettings = (entry) => Object.assign({ phase: 'any', weight: 1, windup: 0.45 }, (EF.bossAttacks[entry.type] || {}).defaults, entry);

  EF.updateBoss = function (game, e, dt) {
    const d = e.def, p = game.player;
    const toward = towardPlayer(game, e), dist = Math.hypot(p.x - e.x, p.y - e.y);
    const second = e.hp < d.hp * ((d.phaseAt === undefined ? 50 : d.phaseAt) / 100);
    const rage = second ? Number(d.rage) || 1.4 : 1;
    const float = d.movement === 'float';
    if (!e.awake) { if (dist < (d.sight || 400)) { e.awake = true; e.t = 0; } }
    const atk = e.atk;
    if (!atk) {
      e.mode = 'idle'; e.casting = false;
      if (float) {
        const tx = p.x + p.w / 2 - e.w / 2 - toward * 56, ty = p.y - 52 + Math.sin(game.time * 2) * 8;
        const sp = e.awake ? d.speed * rage : 0;
        e.vx = clamp((tx - e.x) * 2, -sp, sp); e.vy = clamp((ty - e.y) * 2, -sp, sp); e.face = toward;
      } else if (e.ground) {
        e.vx = e.awake && d.movement !== 'still' && Math.abs(p.x - e.x) > 18 ? toward * d.speed * rage : 0; e.face = toward;
      }
      if (e.awake && (e.ground || float) && e.t > d.fireDelay / rage) {
        const list = (d.attacks && d.attacks.length ? d.attacks : EF.DEFAULT_ATTACKS).map(EF.attackSettings);
        e.used = e.used || {};
        const ok = list.map((a, i) => ({ a, i })).filter(({ a, i }) => EF.bossAttacks[a.type] &&
          (a.phase === 'any' || (a.phase === 'second') === second) && !(a.uses_max && (e.used[i] || 0) >= a.uses_max) &&
          !(a.type === 'heal' && e.hp >= d.hp) && Number(a.weight) > 0);
        if (ok.length) {
          let pick;
          if (d.order === 'sequence') {
            pick = ok.find((o) => o.i > (e.last === undefined ? -1 : e.last)) || ok[0];
          } else {
            let roll = Math.random() * ok.reduce((n, o) => n + Number(o.a.weight), 0);
            pick = ok.find((o) => (roll -= Number(o.a.weight)) < 0) || ok[ok.length - 1];
          }
          e.last = pick.i; e.used[pick.i] = (e.used[pick.i] || 0) + 1;
          e.atk = { a: pick.a, s: { t: 0, rage }, windup: pick.a.windup / rage, started: false };
          e.mode = pick.a.type; e.t = 0;
        } else e.t = 0;
      }
    } else if (!atk.started) {
      e.casting = true; e.vx = 0; if (float) e.vy = 0; e.face = toward;
      atk.windup -= dt;
      if (atk.windup <= 0) {
        atk.started = true; e.casting = false;
        const def = EF.bossAttacks[atk.a.type];
        if (def.start) def.start(game, e, atk.a, atk.s);
      }
    } else {
      atk.s.t += dt;
      const def = EF.bossAttacks[atk.a.type];
      if (!def.update || def.update(game, e, atk.a, atk.s, dt)) { e.atk = null; e.t = 0; e.flying = false; e.shielded = false; e.vx = 0; if (float) e.vy = 0; }
    }
    if (!float && !e.flying) e.vy = Math.min(e.vy + game.data.player.gravity * dt, 330);
    const hit = game.move(e, dt);
    if (e.atk) e.atk.s.bumped = !!(hit.x || hit.y);
  };

  /* Flashing warnings and damaging areas. */
  EF.updateZones = function (game, dt) {
    const p = game.player;
    if (game.fx) game.fx = game.fx.filter((f) => !(f.owner && f.owner.dead) && f.update(dt) !== false);
    for (const z of game.zones) {
      if (z.warn > 0) { if (!z.w0) z.w0 = z.warn; z.warn -= dt; continue; }
      if (z.active > 0 && p.x < z.x + z.w && p.x + p.w > z.x && p.y < z.y + z.h && p.y + p.h > z.y) {
        if (z.effect && !p.shield) for (const [k, secs] of Object.entries(z.effect)) p.status[k] = Math.max(p.status[k] || 0, secs);
        if (z.damage > 0) game.damage(z.damage, z.x + z.w / 2);
      }
      z.active -= dt;
    }
    for (const z of game.zones) if (z.follow && z.owner) { z.x = z.owner.x + z.follow.dx; z.y = z.owner.y + z.follow.dy; }
    game.zones = game.zones.filter((z) => (z.warn > 0 || z.active > 0) && !(z.follow && z.owner.dead));
  };
  EF.drawZones = function (game, cx, cy) {
    const g = game.g, flash = Math.floor(game.time * 12) % 2;
    for (const f of game.fx || []) f.draw(cx, cy);
    for (const z of game.zones) {
      const x = Math.round(z.x - cx), y = Math.round(z.y - cy), w = Math.round(z.w), h = Math.round(z.h);
      g.fillStyle = z.color;
      if (z.warn > 0) { // faint fill and flashing outline: not dangerous yet
        const k = z.w0 ? Math.max(0, Math.min(1, 1 - z.warn / z.w0)) : 0, fill = Math.round(h * k); // fills up as the strike nears
        g.globalAlpha = 0.14; g.fillRect(x, y, w, h); g.globalAlpha = 0.3; g.fillRect(x, y + h - fill, w, fill); g.globalAlpha = 1;
        if (flash) { g.fillRect(x, y, w, 1); g.fillRect(x, y + h - 1, w, 1); g.fillRect(x, y, 1, h); g.fillRect(x + w - 1, y, 1, h); }
      } else if (z.rise) { // spikes that shoot up and sink again
        const k = Math.max(0, Math.min(1, z.active / 0.3)), tall = Math.round(h * Math.min(1, (1 - k) * 5, k * 3));
        for (let i = 0; i < w; i += 4) for (let j = 0; j < tall; j++) g.fillRect(x + i + Math.floor(j / tall * 1.5), y + h - j, Math.max(1, 3 - Math.floor(j / tall * 3)), 1);
      } else if (z.sprite) {
        EF.drawSprite(g, game.data, z.sprite, x + w / 2, y + h, { frame: game.time * 12 });
      } else if (z.cloud) {
        g.globalAlpha = 0.55;
        for (let i = 0; i < 14; i++) g.fillRect(x + ((i * 17 + Math.floor(game.time * 9)) % Math.max(1, w - 6)), y + ((i * 11) % Math.max(1, h - 5)), 6, 5);
        g.globalAlpha = 1;
      } else if (z.spiky) { // a ring of points around the body
        for (let i = 0; i < w; i += 5) { g.fillRect(x + i, y + 2, 2, 4); g.fillRect(x + i + 1, y, 1, 2); g.fillRect(x + i, y + h - 6, 2, 4); }
        for (let i = 0; i < h; i += 5) { g.fillRect(x, y + i, 5, 2); g.fillRect(x + w - 5, y + i, 5, 2); }
      } else {
        g.globalAlpha = Math.max(0.2, Math.min(1, z.active / 0.1)); // fades out
        g.fillRect(x, y, w, h);
        g.fillStyle = '#fff';
        for (let i = flash * 3; i < w; i += 7) g.fillRect(x + i, y + Math.floor(h / 2) - 1, 3, 2);
        g.globalAlpha = 1;
      }
    }
  };
})(window.EF = window.EF || {});
