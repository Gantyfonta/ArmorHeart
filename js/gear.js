/* Draws the weapon in the hero's hand and owned tools on the body. */
(function (EF) {
  'use strict';
  const G = EF.Game.prototype;
  EF.WEAR = [['', 'Automatic'], ['hand', 'Front hand'], ['offhand', 'Off hand'], ['back', 'Back'], ['head', 'Head'], ['belt', 'Belt'], ['feet', 'Feet'], ['orbit', 'Floating nearby'], ['none', 'Hidden']];
  const AUTO = { dash: 'feet', walljump: 'hand', doublejump: 'head', light: 'belt', key: 'belt', glide: 'back', groundpound: 'belt',
    grapple: 'offhand', blink: 'orbit', bomb: 'belt', shield: 'offhand' };

  /* A small version of a tool: its own "worn" art, worn_<icon>, or the icon at half size. */
  G.wornArt = function (tool) {
    const id = tool.wornSprite || (this.data.sprites['worn_' + tool.sprite] ? 'worn_' + tool.sprite : tool.sprite);
    const s = this.data.sprites[id];
    if (!s) return null;
    return { canvas: (flip) => EF.frameCanvas(this.data, id, Math.floor(this.time * 4) % s.frames.length, flip), k: Math.max(s.w, s.h) > 11 ? 0.5 : 1 };
  };

  G.gearSlots = function () {
    const slots = {}, gadget = this.gadget;
    for (const tool of this.owned()) {
      const isGadget = [tool.ability, tool.ability2].some((a) => (EF.abilityInfo[a] || {}).gadget);
      if (isGadget && (!gadget || gadget.tool !== tool)) continue; // only the selected gadget is carried
      const slot = tool.wear || AUTO[tool.ability] || 'belt';
      if (slot !== 'none') (slots[slot] = slots[slot] || []).push(tool);
    }
    return slots;
  };

  G.drawGear = function (behind, x, y) {
    const g = this.g, p = this.player, f = p.face, slots = this.gearSlots();
    const bob = p.ground && Math.abs(p.vx) > 10 ? Math.floor(p.anim) % 2 : 0;
    const put = (tool, px, py) => {
      const art = this.wornArt(tool);
      if (!art) return;
      const c = art.canvas(f < 0), w = c.width * art.k, h = c.height * art.k;
      g.drawImage(c, Math.round(px - w / 2), Math.round(py - h / 2), w, h);
    };
    const last = (name, n) => (slots[name] || []).slice(-(n || 1));
    if (behind) {
      for (const t of last('back')) put(t, x - f * 5, y - 6 - bob);
      if (p.climbing || p.wall) this.drawWeapon(x - f * 2, y - 7, f, true);
      return;
    }
    for (const t of last('feet')) { put(t, x - 3, y - 1); put(t, x + 2, y - 1); }
    for (const t of last('head')) put(t, x - f * 2, y - 16 - bob);
    last('belt', 3).forEach((t, i) => put(t, x - f * (i * 4 - 2), y - 3));
    last('orbit', 3).forEach((t, i) => put(t, x + Math.cos(this.time * 2 + i * 2.1) * 11, y - 11 + Math.sin(this.time * 2 + i * 2.1) * 4));
    for (const t of last('offhand')) if (!p.shield) put(t, x - f * 6, y - 5 - bob);
    if (!p.climbing && !p.wall) this.drawWeapon(x + f * 4, y - 5 - bob, f, false);
    for (const t of last('hand')) put(t, x + f * 5, y - 4 - bob);
  };

  /* Weapon icons point up and to the right with the grip bottom-left, so they can be swung. */
  G.drawWeapon = function (hx, hy, face, stowed) {
    const g = this.g, p = this.player, wp = this.weapon;
    if (!wp || p.healing > 0) return;
    const c = EF.frameCanvas(this.data, wp.sprite, 0);
    const hold = wp.hold || (wp.type === 'projectile' ? 'upright' : 'swing');
    if (hold === 'upright') { g.drawImage(c, Math.round(hx - 4 + face * 2), Math.round(hy - 6), c.width / 2, c.height / 2); return; }
    let angle = face > 0 ? -1.05 : Math.PI + 1.05; // resting: up and forward
    if (stowed) angle = face > 0 ? -2.1 : -1.04;
    else if (p.swing) {
      const s = p.swing, k = Math.min(1, s.t / 0.1), spread = Math.min(1.5, s.wp.size / s.reach * 1.3);
      angle = Math.atan2(s.aim.y, s.aim.x) + (face > 0 || s.aim.y ? 1 : -1) * spread * (2 * k - 1);
      hx += s.aim.x * 2 - (s.aim.y ? face * 3 : 0); hy += s.aim.y * 5;
    } else if (p.dash > 0) angle = face > 0 ? Math.PI - 0.3 : 0.3;
    g.save();
    g.translate(Math.round(hx), Math.round(hy));
    g.rotate(angle + Math.PI / 4);
    g.drawImage(c, -c.width * 0.2, -c.height * 0.8);
    g.restore();
  };
})(window.EF);
