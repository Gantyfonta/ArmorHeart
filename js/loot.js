/* Loot boxes: smash the crate, spin the wheel. Adds methods to the game. */
(function (EF) {
  'use strict';
  const G = EF.Game.prototype;
  const W = EF.VIEW_W, H = EF.VIEW_H;
  const COLORS = ['#a8323a', '#2f6fb5', '#35804a', '#8a3f9c', '#a86c3c', '#2b8c8a', '#4a4568', '#e0603f'];
  const SPIN = 3.6;

  /* Prizes that can still be won. Owned weapons and tools drop off the wheel. */
  G.lootPrizes = function (item) {
    const out = (item.loot || []).filter((e) => {
      const [kind, id] = String(e.give).split(':');
      if (!(Number(e.weight) > 0)) return false;
      if (kind === 'nothing' || kind === 'coins' || kind === 'heart') return true;
      if (kind === 'tool') return !!this.data.tools[id] && (this.isKey(id) || !this.save.tools.includes(id));
      if (kind === 'weapon') return !!this.data.weapons[id] && !this.save.weapons.includes(id);
      return !!this.data.items[id] && this.data.items[id].effect !== 'lootbox';
    });
    return out.length ? out : [{ give: 'coins:5', weight: 1 }];
  };

  G.openLoot = function (id) {
    if (this.state === 'loot') { this.lootQueue.push(id); return; }
    const item = this.data.items[id];
    const prizes = this.lootPrizes(item);
    const total = prizes.reduce((s, e) => s + Number(e.weight), 0);
    let roll = Math.random() * total, win = 0;
    while (win < prizes.length - 1 && roll >= Number(prizes[win].weight)) roll -= Number(prizes[win++].weight);
    let at = 0;
    const slices = prizes.map((e) => { const a = at; at += (Number(e.weight) / total) * Math.PI * 2; return { give: e.give, from: a, to: at }; });
    const s = slices[win];
    const landing = s.from + (s.to - s.from) * (0.15 + Math.random() * 0.7);
    this.loot = { item, slices, prize: s.give, back: this.state === 'shop' ? 'shop' : 'play',
      phase: 'smash', hits: 0, t: 0, shake: 0, angle: 0, end: Math.PI * 2 * 5 + (Math.PI * 2 - landing), under: -1 };
    this.state = 'loot';
    // The prize is granted and saved now, so closing the page mid-spin cannot lose or re-roll it.
    this.give(s.give, true);
    this.toastT = 0;
    this.writeSave();
  };

  const sliceAt = (l) => {
    const turn = Math.PI * 2, a = ((-l.angle % turn) + turn) % turn;
    return Math.max(0, l.slices.findIndex((s) => a >= s.from && a < s.to));
  };

  G.updateLoot = function (dt) {
    const l = this.loot, pr = this.input.pressed;
    const press = pr.jump || pr.attack || pr.start;
    l.t += dt;
    l.shake = Math.max(0, l.shake - dt * 14);
    this.updateParticles(dt);
    if (l.phase === 'smash') {
      if (press && l.t > 0.3) {
        l.hits++; l.shake = 4; l.t = 0.3;
        this.spark(W / 2 + this.cam.x, 92 + this.cam.y, '#d9a56b', 8 + l.hits * 4, 110);
        EF.sfx(l.hits >= 3 ? 'break' : 'hit');
        if (l.hits >= 3) { l.phase = 'spin'; l.t = 0; }
      }
    } else if (l.phase === 'spin') {
      if (press && l.t > 0.4) l.t = Math.max(l.t, SPIN - 0.7);
      const k = Math.min(1, l.t / SPIN);
      l.angle = l.end * (1 - Math.pow(1 - k, 3));
      const under = sliceAt(l);
      if (under !== l.under) { l.under = under; EF.sfx('talk'); }
      if (k >= 1) { l.phase = 'done'; l.t = 0; EF.sfx(l.prize.startsWith('nothing') ? 'hurt' : 'get'); }
    } else if (press && l.t > 0.5) {
      this.state = l.back; this.loot = null; this.particles = []; this.player.buffer = 0;
      if (this.lootQueue.length && this.state === 'play') this.openLoot(this.lootQueue.shift());
      else this.nextDialog();
    }
  };

  G.prizeSprite = function (give) {
    const [kind, id] = String(give).split(':');
    if (kind === 'coins') return 'coin';
    if (kind === 'heart') return 'heart';
    const c = { tool: this.data.tools, weapon: this.data.weapons, item: this.data.items }[kind];
    return c && c[id] ? c[id].sprite : null;
  };
  G.prizeName = function (give) {
    return give === 'nothing' ? 'Nothing...' : this.itemName(give);
  };

  G.drawLoot = function () {
    const g = this.g, l = this.loot;
    g.fillStyle = 'rgba(8,6,16,.86)'; g.fillRect(0, 0, W, H);
    this.center(l.item.name, 10, '#ffe07a', 2);
    if (l.phase === 'smash') {
      const c = EF.frameCanvas(this.data, l.item.sprite, 0);
      const jitter = l.shake ? Math.round((Math.random() - 0.5) * l.shake * 2) : 0;
      g.drawImage(c, W / 2 - c.width * 2 + jitter, 60, c.width * 4, c.height * 4);
      g.fillStyle = '#0d0b14'; // cracks grow with every hit
      for (let i = 0; i < l.hits * 14; i++) g.fillRect(W / 2 - 16 + ((i * 13) % 32) + jitter, 74 + Math.floor(i / 2) + ((i * 7) % 9), 2, 2);
      this.center('STRIKE IT!  ' + (3 - l.hits), 144, '#fff');
    } else {
      const cx = W / 2, cy = 90, R = 56, turn = Math.PI * 2;
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { // pixel by pixel keeps the edges crisp
        const d = Math.hypot(x, y);
        if (d > R) continue;
        const a = (((Math.atan2(y, x) + Math.PI / 2 - l.angle) % turn) + turn) % turn;
        let i = l.slices.findIndex((s) => a >= s.from && a < s.to);
        if (i < 0) i = 0;
        let color = COLORS[i % (COLORS.length - (l.slices.length % COLORS.length === 1 ? 1 : 0))];
        if (d > R - 3 || d < 8) color = d < 6 ? '#ffe07a' : '#d8d6e8';
        g.fillStyle = color; g.fillRect(cx + x, cy + y, 1, 1);
      }
      l.slices.forEach((s) => {
        const name = this.prizeSprite(s.give);
        if (!name || s.to - s.from < 0.2) return;
        const a = (s.from + s.to) / 2 + l.angle - Math.PI / 2, c = EF.frameCanvas(this.data, name, 0);
        const k = c.width > 8 && s.to - s.from < 0.6 ? 0.5 : 1;
        g.drawImage(c, Math.round(cx + Math.cos(a) * 36 - c.width * k / 2), Math.round(cy + Math.sin(a) * 36 - c.height * k / 2), c.width * k, c.height * k);
      });
      g.fillStyle = '#fff';
      for (let i = 0; i < 6; i++) g.fillRect(cx - 5 + i, cy - R - 5 + i, 11 - i * 2, 1);
      const shown = l.phase === 'done' ? l.prize : l.slices[sliceAt(l)].give;
      this.center(this.prizeName(shown), 153, l.phase === 'done' ? '#ffe07a' : '#d8d6e8', l.phase === 'done' ? 2 : 1);
      if (l.phase === 'done' && l.t > 0.5) this.center(l.prize === 'nothing' ? 'JUMP: CLOSE' : 'YOU WON IT!  JUMP: CLOSE', 168, '#a39fbc');
    }
    for (const q of this.particles) { g.fillStyle = q.color; g.fillRect(Math.round(q.x - this.cam.x), Math.round(q.y - this.cam.y), q.size, q.size); }
  };
})(window.EF);
