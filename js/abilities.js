/* Tool abilities. Each can define:
 *   label        shown in the editor
 *   gadget       true if it is triggered with the USE key (G)
 *   use(game, player)                 when G is pressed
 *   update(game, player, dt, input)   every frame the player owns it (or has it selected, for gadgets)
 * Add your own in custom.js with EF.ability('id', {...}).
 */
(function (EF) {
  'use strict';
  EF.abilityInfo = {};
  EF.ability = function (id, def) {
    EF.abilityInfo[id] = def;
    if (!EF.ABILITIES.includes(id)) EF.ABILITIES.push(id);
  };
  const T = EF.TILE;

  // built into the movement code in engine.js
  EF.ability('dash', { label: 'Dash (Shift)' });
  EF.ability('walljump', { label: 'Wall slide and wall jump' });
  EF.ability('doublejump', { label: 'Double jump' });
  EF.ability('glide', { label: 'Glide (hold Jump)' });
  EF.ability('groundpound', { label: 'Ground pound (Down + Jump)' });
  EF.ability('light', { label: 'Lantern light' });
  EF.ability('key', { label: 'Opens locked gates' });
  EF.ability('none', { label: 'None (stat bonuses only)' });

  EF.ability('grapple', {
    label: 'Grapple to rings (G)', gadget: true,
    use(game, p) {
      let best = null, dist = 120;
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      for (let ty = 0; ty < game.H; ty++) for (let tx = 0; tx < game.W; tx++) {
        const t = game.tileByChar[game.tiles[ty][tx]];
        if (!t || !t.anchor) continue;
        const d = Math.hypot(tx * T + 8 - cx, ty * T + 8 - cy);
        if (d < dist) { dist = d; best = { x: tx * T + 8, y: ty * T + 8 }; }
      }
      if (!best) { game.toast('No ring in range'); return false; }
      p.grapple = Object.assign(best, { time: 0.7 });
      EF.sfx('shoot');
    }
  });

  EF.ability('blink', {
    label: 'Blink forward (G)', gadget: true,
    use(game, p) {
      if (p.gadgetCd > 0) return false;
      for (let d = 56; d >= 16; d -= 4) {
        const x = p.x + p.face * d;
        if (game.boxHitsSolid(x, p.y, p.w, p.h)) continue;
        game.spark(p.x + 4, p.y + 7, '#6fd6b0', 12, 80);
        p.x = x; p.vy = 0; p.gadgetCd = 0.7;
        game.spark(p.x + 4, p.y + 7, '#a8ecf2', 12, 80);
        EF.sfx('dash');
        return true;
      }
      return false;
    }
  });

  EF.ability('bomb', {
    label: 'Drop bombs (G)', gadget: true,
    use(game, p) {
      if (game.bombs.length) return false;
      game.bombs.push({ x: p.x, y: p.y + p.h - 8, w: 8, h: 8, vx: p.face * 30, vy: -60, fuse: 1.3 });
      EF.sfx('talk');
    }
  });

  EF.ability('shield', {
    label: 'Raise a shield (hold G)', gadget: true,
    update(game, p, dt, input) { p.shield = !!input.held.use; }
  });
})(window.EF);
