/* Form editors for tiles, enemies, weapons, tools, NPCs, text and game settings. */
(function (EF) {
  'use strict';
  const ed = EF.editor, h = ed.h;
  const selected = {};
  const spriteIds = () => Object.keys(ed.data.sprites);

  /* field spec: [key, label, type, extra] */
  const SCHEMAS = {
    Tiles: { coll: 'tiles', fields: [['name', 'Name', 'text'], ['group', 'Palette group', 'text'], ['sprite', 'Art', 'art'], ['solid', 'Solid', 'bool'], ['oneway', 'One-way platform', 'bool'],
      ['hazard', 'Hurts on touch', 'bool'], ['breakable', 'Breaks when struck', 'bool'], ['locked', 'Locked (opening uses up one key)', 'bool'], ['light', 'Light radius', 'num'], ['ice', 'Slippery', 'bool'], ['bounce', 'Bounce strength (0 = none)', 'num'], ['conveyor', 'Conveyor speed (negative = left)', 'num'],
      ['climb', 'Climbable', 'bool'], ['liquid', 'Swimmable', 'bool'], ['crumble', 'Crumbles underfoot', 'bool'], ['anchor', 'Grapple point', 'bool'], ['needs', 'Gate: opens only with', 'need'], ['keeps', 'Gate does NOT use up the key or items', 'bool']] },
    Enemies: { coll: 'enemies', fresh: { name: 'New enemy', sprite: 'crawler', behavior: 'custom', move: 'ground', gravity: true, pattern: 'patrol', attacks: [], hp: 10, damage: 1, speed: 30, coins: 3, w: 12, h: 12, sight: 110, jump: 230, fireDelay: 2, shotSpeed: 100, weight: 1, dropChance: 100, movement: 'walk', order: 'random', phaseAt: 50, rage: 1.4 },
      fields: [['name', 'Name', 'text'], ['sprite', 'Sprite', 'art'], ['attackSprite', 'Attack animation (optional)', 'optart'], ['animFps', 'Animation frames per second (0 = standard)', 'num'], ['smooth', 'Squash, stretch and lean', 'yes'], ['behavior', 'Behaviour', 'choice', EF.BEHAVIORS],
        ['move', 'Kind', 'choice', [['ground', 'Ground'], ['fly', 'Flying'], ['still', 'Stationary']]], ['gravity', 'Affected by gravity', 'bool'],
        ['pattern', 'Movement', 'choice', [['patrol', 'Patrol'], ['chase', 'Chase the player'], ['keep', 'Keep its distance'], ['flee', 'Run away'], ['wander', 'Wander'], ['none', 'Hold position']]], ['hp', 'Health', 'num'], ['damage', 'Contact damage (hearts)', 'num'],
        ['speed', 'Move speed', 'num'], ['coins', 'Coins dropped', 'num'], ['hitbox', 'Where it can be hit', 'choice', [['', 'Match the sprite art'], ['manual', 'Only the body size below']]], ['w', 'Body width (walls and floors)', 'num'], ['h', 'Body height (walls and floors)', 'num'], ['sight', 'Sight range (pixels)', 'num'],
        ['jump', 'Jump strength (hopper, boss)', 'num'], ['fireDelay', 'Seconds between actions', 'num'], ['shotSpeed', 'Projectile speed', 'num'], ['weight', 'Knockback taken (0 to 1)', 'num'], ['drop', 'Also drops', 'reward'], ['dropChance', 'Drop chance (%)', 'num'], ['dropOnce', 'Drops that item only once (per placed enemy)', 'bool'], ['reward', 'Boss reward', 'reward'], ['defeatText', 'Boss defeat message (blank line = new page; empty = default on Game tab)', 'pages'], ['music', 'Boss music', 'music'], ['movement', 'Boss: moves between attacks by', 'choice', [['walk', 'Walking'], ['float', 'Flying'], ['still', 'Standing still']]],
        ['order', 'Attack order', 'choice', [['random', 'Random (by weight)'], ['sequence', 'In list order']]], ['phaseAt', 'Boss: second phase below this % health', 'num'],
        ['rage', 'Boss: speed-up in second phase (1 = none)', 'num'], ['attacks', 'Attacks', 'attacks'], ['sound', 'Death sound', 'sfx']] },
    Weapons: { coll: 'weapons', fresh: { name: 'New weapon', sprite: 'sword', type: 'melee', damage: 5, reach: 22, size: 16, cooldown: 0.35, knockback: 120, cost: 0, speed: 200, color: '6' },
      fields: [['name', 'Name', 'text'], ['sprite', 'Icon sprite', 'sprite'], ['type', 'Type', 'choice', ['melee', 'projectile']], ['damage', 'Damage', 'num'], ['reach', 'Reach / range (pixels)', 'num'],
        ['size', 'Swing width', 'num'], ['cooldown', 'Cooldown (seconds)', 'num'], ['knockback', 'Knockback', 'num'], ['cost', 'Ember cost (projectile)', 'num'], ['speed', 'Projectile speed', 'num'], ['color', 'Swing colour', 'color'], ['hold', 'How it is held', 'choice', [['', 'Automatic'], ['swing', 'Swung (icon points up-right)'], ['upright', 'Small, upright']]], ['sound', 'Attack sound', 'sfx']] },
    Tools: { coll: 'tools', fresh: { name: 'New tool', sprite: 'key', ability: 'none', description: '' },
      fields: [['name', 'Name', 'text'], ['sprite', 'Icon sprite', 'sprite'], ['ability', 'Ability', 'ability'], ['ability2', 'Second ability', 'ability'], ['description', 'Pickup message', 'long'], ['cooldown', 'Cooldown in seconds (0 = standard)', 'num'],
      ['speedBonus', 'Run speed bonus (%)', 'num'], ['jumpBonus', 'Jump bonus (%)', 'num'], ['damageBonus', 'Extra damage', 'num'], ['reachBonus', 'Extra reach (pixels)', 'num'],
      ['extraHearts', 'Extra hearts', 'num'], ['magnet', 'Coin magnet range (pixels)', 'num'], ['lightRadius', 'Extra light radius', 'num'], ['hazardProof', 'Immune to spikes and lava', 'bool'], ['wear', 'Where it shows on the hero', 'choice', EF.WEAR], ['wornSprite', 'Worn art (optional)', 'worn']] },
    Items: { coll: 'items', fresh: { name: 'New item', sprite: 'shard', effect: 'none', amount: 1, description: '', hud: true, popup: false },
      fields: [['name', 'Name', 'text'], ['sprite', 'Art', 'art'], ['effect', 'When picked up', 'choice', [['none', 'Just collect and count it'], ['heal', 'Heal hearts'], ['ember', 'Refill ember'], ['coins', 'Give coins'],
        ['maxheart', 'Add max hearts'], ['damage', 'Permanent extra damage'], ['speed', 'Permanent speed (%)'], ['jump', 'Permanent jump (%)'], ['lootbox', 'Loot box: smash it and spin']]], ['amount', 'Amount', 'num'],
        ['hud', 'Show count on screen', 'bool'], ['popup', 'Show a message box', 'bool'], ['description', 'Message', 'long'], ['sound', 'Pickup sound', 'sfx'], ['loot', 'Prizes (higher weight = more likely)', 'loot']] },
    NPCs: { coll: 'npcs', fresh: { name: 'Stranger', sprite: 'npc_sage', text: '', shop: [], roam: false, roamRange: 3, roamSpeed: 22 },
      fields: [['name', 'Name', 'text'], ['sprite', 'Sprite', 'sprite'], ['text', 'Dialogue (from Text tab)', 'textref'], ['shop', 'Shop stock (leave empty for no shop)', 'shop'], ['roam', 'Wanders around', 'bool'], ['roamRange', 'Wander distance (tiles each way)', 'num'], ['roamSpeed', 'Walk speed', 'num'], ['sound', 'Greeting sound', 'sfx'],
      ['question', 'Yes/No question, asked after the dialogue (empty = none)', 'long'], ['yesLabel', 'Text for the Yes choice', 'text'], ['noLabel', 'Text for the No choice', 'text'],
      ['yesReply', 'Reply to Yes (blank line = new page)', 'long'], ['noReply', 'Reply to No', 'long'], ['yesCost', 'Yes costs coins', 'num'], ['yesNeeds', 'Yes requires (items and keys are handed over)', 'need'],
      ['yesGive', 'Yes gives', 'reward'], ['once', 'Only ask until accepted', 'bool'], ['doneReply', 'What they say afterwards', 'long']] },
    Text: { coll: 'texts', fresh: { speaker: '', pages: ['...'] },
      fields: [['speaker', 'Speaker name', 'text'], ['pages', 'Pages (separate pages with a blank line)', 'pages']] }
  };

  const BOSS_ONLY = ['reward', 'defeatText', 'music', 'movement', 'phaseAt', 'rage'];
  const CUSTOM_ONLY = ['move', 'gravity', 'pattern'];
  const shows = (item, key) => (!BOSS_ONLY.includes(key) || item.behavior === 'boss') && (!CUSTOM_ONLY.includes(key) || item.behavior === 'custom') &&
    (!['attacks', 'order'].includes(key) || item.behavior === 'boss' || item.behavior === 'custom');

  function attackList(obj, key) {
    const list = obj[key] || [];
    const change = (fn) => ed.edit(() => { const next = list.slice(); fn(next); obj[key] = next; });
    const num = (entry, i, name, label, value) => h('label', { class: 'mini' }, h('span', {}, label),
      h('input', { type: 'number', step: 'any', value, onchange: (ev) => change((n) => { n[i] = Object.assign({}, entry, { [name]: Number(ev.target.value) || 0 }); }) }));
    const pickRow = (entry, i, name, label, options, value) => h('label', { class: 'mini' }, h('span', {}, label),
      ed.select(options, value, (v) => change((n) => { n[i] = Object.assign({}, entry, { [name]: v }); })));
    const types = Object.entries(EF.bossAttacks).map(([id, d]) => [id, d.label]);
    return h('div', {},
      list.length ? null : h('p', { class: 'hint' }, obj.behavior === 'boss' ? 'No attacks listed: the boss uses Leap, Charge and Spread shot.' : 'No attacks yet: it only hurts on touch.'),
      list.map((entry, i) => {
        const def = EF.bossAttacks[entry.type] || { uses: [] }, a = EF.attackSettings(entry);
        const swap = (j) => change((n) => { [n[i], n[j]] = [n[j], n[i]]; });
        return h('div', { class: 'card' },
          h('div', { class: 'row' }, h('b', {}, i + 1 + '.'),
            ed.select(types, entry.type, (v) => change((n) => { n[i] = { type: v }; for (const k of ['phase', 'weight', 'windup']) if (entry[k] !== undefined) n[i][k] = entry[k]; })),
            ed.button('\u25B2', () => { if (i > 0) swap(i - 1); }), ed.button('\u25BC', () => { if (i < list.length - 1) swap(i + 1); }),
            ed.button('Remove', () => change((n) => { n.splice(i, 1); }))),
          h('div', { class: 'row' },
            pickRow(entry, i, 'phase', 'Used in', [['any', 'Whole fight'], ['first', 'First phase'], ['second', 'Second phase']], a.phase),
            num(entry, i, 'weight', 'Weight', a.weight), num(entry, i, 'windup', 'Warning (s)', a.windup),
            (def.uses || []).map((f) => num(entry, i, f, EF.ATTACK_FIELDS[f] || f, a[f])),
            obj.behavior === 'custom' ? num(entry, i, 'range', 'Only within (px, 0 = sight)', a.range || 0) : null,
            def.picksTarget ? pickRow(entry, i, 'target', 'Appears', [['front', 'In your way'], ['above', 'Above you'], ['under', 'Under your feet']], a.target) : null,
            def.picksEnemy ? pickRow(entry, i, 'enemy', 'Minion', ed.names('enemies').filter(([id]) => ed.data.enemies[id].behavior !== 'boss'), a.enemy || 'crawler') : null,
            def.art === false ? null : pickRow(entry, i, 'sprite', def.artLabel || 'Shot art', [['', '(default)'], ...spriteIds()], a.sprite || ''),
            def.art === false ? null : ed.button('Draw new art', () => {
              let id = 'art_' + entry.type, n = 2;
              while (ed.data.sprites[id]) id = 'art_' + entry.type + '_' + n++;
              const from = ed.data.sprites[a.sprite || (entry.type === 'block' ? 'conjured_block' : entry.type === 'mine' || entry.type === 'orbit' ? 'mine' : 'seed')];
              change((n2) => { n2[i] = Object.assign({}, entry, { sprite: id }); ed.data.sprites[id] = EF.clone(from); });
              ed.openSprite(id);
            })));
      }),
      ed.button('+ Add attack', () => change((n) => { n.push({ type: 'leap' }); })));
  }

  function control(obj, [key, , type, extra]) {
    const v = obj[key];
    const set = (val) => ed.edit(() => { obj[key] = val; if (key === 'move') obj.gravity = val !== 'fly'; });
    if (type === 'text') return h('input', { value: v || '', onchange: (e) => set(e.target.value) });
    if (type === 'num') return h('input', { type: 'number', step: 'any', value: v === undefined ? 0 : v, onchange: (e) => set(Number(e.target.value) || 0) });
    if (type === 'bool') return h('input', { type: 'checkbox', checked: !!v, onchange: (e) => set(e.target.checked) });
    if (type === 'long') return h('textarea', { rows: 3, value: v || '', onchange: (e) => set(e.target.value) });
    if (type === 'pages') return h('textarea', { rows: 12, value: (v || []).join('\n\n'), onchange: (e) => set(e.target.value.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)) });
    if (type === 'choice') return ed.select(extra, v, set);
    if (type === 'attacks') return attackList(obj, key);
    if (type === 'worn') return h('div', { class: 'row' }, v ? ed.thumb(v) : null, ed.select([['', '(automatic)'], ...spriteIds()], v || '', set));
    if (type === 'loot') {
      const list = v || [];
      const total = list.reduce((s, e) => s + (Number(e.weight) || 0), 0) || 1;
      const options = (cur) => [['nothing', 'Nothing'], ...ed.giveOptions(cur).filter(([g]) => !(g.startsWith('item:') && ed.data.items[g.slice(5)].effect === 'lootbox'))];
      return h('div', {},
        list.map((e, i) => h('div', { class: 'row' },
          ed.select(options(e.give), e.give, (val) => ed.edit(() => { e.give = val; })),
          h('input', { type: 'number', min: 0, style: 'width:70px', value: e.weight, title: 'weight', onchange: (ev) => ed.edit(() => { e.weight = Math.max(0, +ev.target.value || 0); }) }),
          h('span', { class: 'hint', style: 'width:38px' }, Math.round((Number(e.weight) || 0) / total * 100) + '%'),
          ed.button('x', () => ed.edit(() => { list.splice(i, 1); })))),
        ed.button('+ Prize', () => ed.edit(() => { obj[key] = list.concat({ give: 'coins:10', weight: 10 }); })),
        h('p', { class: 'hint' }, 'Weapons and tools the player already owns drop off the wheel.'));
    }
    if (type === 'music') return ed.audioSelect('music', v, set, '(level music)');
    if (type === 'sfx') return ed.audioSelect('sfx', v, set, '(default)');
    if (type === 'ability') return ed.select(EF.ABILITIES.map((a) => [a, (EF.abilityInfo[a] || {}).label || a]), v || 'none', set);
    if (type === 'need') {
      const [kind, id, n] = String(v || '').split(':');
      const opts = [['', '(nothing extra)'], ...ed.names('items').map(([k, name]) => ['item:' + k, 'Item: ' + name]), ...ed.names('tools').map(([k, name]) => ['tool:' + k, 'Tool: ' + name])];
      return h('div', { class: 'row' },
        ed.select(opts, v ? kind + ':' + id : '', (val) => set(!val ? '' : val.startsWith('item:') ? val + ':' + (n || 1) : val)),
        kind === 'item' ? h('input', { type: 'number', min: 1, value: n || 1, style: 'width:70px', title: 'how many', onchange: (e) => set('item:' + id + ':' + Math.max(1, +e.target.value || 1)) }) : null);
    }
    if (type === 'art') return h('div', { class: 'row' }, ed.thumb(v), ed.select(spriteIds(), v, set),
      ed.button('Draw new art', () => {
        const base = 'art_' + String(obj.name || 'new').toLowerCase().replace(/[^a-z0-9]+/g, '_');
        let id = base, i = 2;
        while (ed.data.sprites[id]) id = base + '_' + i++;
        ed.checkpoint();
        ed.data.sprites[id] = ed.data.sprites[v] ? EF.clone(ed.data.sprites[v]) : { w: 16, h: 16, frames: [Array(16).fill('.'.repeat(16))] };
        obj[key] = id; ed.changed(); ed.openSprite(id);
      }, false, 'Make your own copy of this art and open the pixel editor'));
    if (type === 'yes') return h('input', { type: 'checkbox', checked: v !== false, onchange: (e) => set(e.target.checked) }); // on unless unticked
    if (type === 'optart') return h('div', { class: 'row' }, v ? ed.thumb(v) : null, ed.select([['', '(none)'], ...spriteIds()], v || '', set),
      ed.button('Draw new art', () => {
        let id = 'art_attack', n = 2;
        while (ed.data.sprites[id]) id = 'art_attack_' + n++;
        const from = ed.data.sprites[v || obj.sprite];
        ed.checkpoint();
        ed.data.sprites[id] = from ? EF.clone(from) : { w: 16, h: 16, frames: [Array(16).fill('.'.repeat(16))] };
        obj[key] = id; ed.changed(); ed.openSprite(id);
      }));
    if (type === 'sprite') return h('div', { class: 'row' }, ed.thumb(v), ed.select(spriteIds(), v, set));
    if (type === 'textref') return ed.select([['', '(none)'], ...Object.keys(ed.data.texts)], v || '', set);
    if (type === 'reward') return ed.select([['', '(none)'], ...ed.giveOptions(v)], v || '', set);
    if (type === 'color') return h('div', { class: 'swatches' }, ed.data.palette.map((c, i) => h('button', { type: 'button', style: 'background:' + c, class: v === EF.CHARS[i] ? 'on' : '', onclick: () => set(EF.CHARS[i]) })));
    if (type === 'shop') {
      const list = v || [];
      const tick = (item, key, label) => h('label', {}, h('input', { type: 'checkbox', checked: !!item[key], onchange: (e) => ed.edit(() => { item[key] = e.target.checked; }) }), ' ' + label);
      const amount = (item, key, title) => h('input', { type: 'number', min: 0, style: 'width:70px', value: item[key] || 0, title, onchange: (e) => ed.edit(() => { item[key] = Math.max(0, +e.target.value || 0); }) });
      return h('div', {},
        list.map((item, i) => {
          const [kind, id] = String(item.give).split(':');
          const box = kind === 'item' && (ed.data.items[id] || {}).effect === 'lootbox'; // always repeatable
          const tool = kind === 'tool' && ed.data.tools[id];
          const single = kind === 'weapon' || (tool && ![tool.ability, tool.ability2].includes('key'));
          return h('div', { class: 'card' },
            h('div', { class: 'row' },
              ed.select(ed.giveOptions(item.give), item.give, (val) => ed.edit(() => { item.give = val; })),
              amount(item, 'price', 'price'),
              ed.button('x', () => ed.edit(() => { list.splice(i, 1); }))),
            h('div', { class: 'row' },
              box ? h('span', { class: 'hint' }, 'Loot boxes can always be bought again')
                : single ? h('span', { class: 'hint' }, 'Sells once: the player can only own one')
                  : tick(item, 'repeat', 'Can buy many times'),
              box || (item.repeat && !single) ? tick(item, 'rises', 'Price rises') : null),
            (box || (item.repeat && !single)) && item.rises ? h('div', { class: 'row' }, h('span', {}, 'Each purchase adds'), amount(item, 'step', 'increase'),
              ed.select([['coins', 'coins'], ['percent', '% (compounds)']], item.stepType || 'coins', (val) => ed.edit(() => { item.stepType = val; }))) : null);
        }),
        ed.button('+ Item', () => ed.edit(() => { obj[key] = list.concat({ give: 'heart', price: 20 }); })));
    }
    return h('span', {}, String(v));
  }

  function collectionTab(name) {
    const sc = SCHEMAS[name];
    ed.tabs.push({ name, render(main) {
      const coll = ed.data[sc.coll], isTiles = Array.isArray(coll);
      const keys = Object.keys(coll);
      if (!keys.includes(selected[name])) selected[name] = keys[0];
      const key = selected[name], item = coll[key];
      if (item && item.behavior === 'boss') EF.bossDefaults(item);
      if (item && item.behavior === 'custom') EF.customDefaults(item); // show real values, not blanks
      const label = (k) => coll[k].name || (coll[k].speaker ? k + ' (' + coll[k].speaker + ')' : k);

      const create = (copy) => {
        if (isTiles) {
          const used = new Set(coll.map((t) => t.char));
          const char = EF.freeTileChar(used.add('.'));
          const base = copy ? EF.clone(item) : { name: 'New tile', group: 'Mine', sprite: 't_stone', solid: true, oneway: false, hazard: false, breakable: false, locked: false, light: 0 };
          ed.edit(() => { coll.push(Object.assign(base, { char, id: 'tile_' + char, group: 'Mine' })); selected[name] = String(coll.length - 1); });
        } else {
          const id = ed.askId(sc.coll, copy ? key + '_copy' : '');
          if (id) ed.edit(() => { coll[id] = EF.clone(copy ? item : sc.fresh); selected[name] = id; });
        }
      };
      const remove = () => {
        if (!confirm('Delete "' + label(key) + '"?' + (isTiles ? ' It will be removed from every level.' : ' Levels that use it will skip it.'))) return;
        ed.edit(() => {
          if (isTiles) {
            const ch = item.char;
            for (const L of Object.values(ed.data.levels)) for (const layer of ['tiles', 'back', 'front']) if (L[layer]) L[layer] = L[layer].map((r) => r.split(ch).join('.'));
            coll.splice(+key, 1);
          } else delete coll[key];
        });
      };

      main.append(
        h('aside', {},
          h('div', { class: 'row' }, ed.button('New', () => create(false)), item && ed.button('Copy', () => create(true)), item && ed.button('Delete', remove)),
          h('div', { class: 'list' }, keys.map((k) => ed.button([coll[k].sprite ? ed.thumb(coll[k].sprite) : null, label(k)], () => { selected[name] = k; ed.render(); }, k === key)))),
        h('section', { class: 'stage' }, item
          ? h('div', { class: 'form' }, h('h3', {}, isTiles ? 'Tile' : 'id: ' + key),
            sc.fields.filter((f) => (f[2] !== 'loot' || item.effect === 'lootbox') && (sc.coll !== 'enemies' || shows(item, f[0]))).map((f) => (['shop', 'color', 'art', 'optart', 'need', 'loot', 'worn', 'attacks'].includes(f[2]) ? h('div', { class: 'field' }, h('span', {}, f[1]), control(item, f)) : ed.field(f[1], control(item, f)))))
          : h('p', { class: 'hint' }, 'Nothing here yet. Press New.')));
    } });
  }
  Object.keys(SCHEMAS).forEach(collectionTab);

  ed.tabs.push({ name: 'Game', render(main) {
    const d = ed.data, m = d.meta, p = d.player;
    const f = (obj, key, label, type, extra) => ed.field(label, control(obj, [key, label, type, extra]));
    const spawns = d.levels[m.startLevel] ? d.levels[m.startLevel].entities.filter((e) => e.type === 'spawn').map((e) => e.name) : [];
    main.append(h('section', { class: 'stage' }, h('div', { class: 'form' },
      h('h3', {}, 'Story'),
      f(m, 'title', 'Game title (also names the save slot)', 'text'), f(m, 'subtitle', 'Subtitle', 'text'),
      ed.field('Start level', ed.select(ed.names('levels'), m.startLevel, (v) => ed.edit(() => { m.startLevel = v; }))),
      ed.field('Start spawn point', ed.select(spawns, m.startSpawn, (v) => ed.edit(() => { m.startSpawn = v; }))),
      f(m, 'winText', 'Default boss defeat message (used when a boss has none)', 'long'),
      h('h3', {}, 'Coin farming limit'),
      f(m, 'farmPercent', 'Each repeat kill pays this % of the previous one (100 = no limit)', 'num'),
      f(m, 'farmMinutes', 'Minutes of play to recover one step (0 = never limit)', 'num'),
      f(m, 'farmFloor', 'Never pay less than this %', 'num'),
      ed.field('Title screen music', ed.audioSelect('music', m.music, (v) => ed.edit(() => { m.music = v; }))),
      h('h3', {}, 'Hero'),
      f(p, 'hearts', 'Hearts', 'num'), f(p, 'speed', 'Run speed', 'num'), f(p, 'jump', 'Jump strength', 'num'), f(p, 'gravity', 'Gravity', 'num'),
      f(p, 'dashSpeed', 'Dash speed', 'num'), f(p, 'emberPerHit', 'Ember gained per hit (max 99)', 'num'), f(p, 'healCost', 'Ember to heal one heart', 'num'), f(p, 'coins', 'Starting coins', 'num'),
      ed.field('Starting weapon', ed.select([['', '(none: start unarmed)'], ...ed.names('weapons')], p.weapon || '', (v) => ed.edit(() => { p.weapon = v; }))),
      h('div', { class: 'field' }, h('span', {}, 'Starting tools'), ed.names('tools').map(([id, n]) => h('label', { style: 'display:block' },
        h('input', { type: 'checkbox', checked: p.tools.includes(id), onchange: (e) => ed.edit(() => { p.tools = p.tools.filter((t) => t !== id); if (e.target.checked) p.tools.push(id); }) }), ' ' + n))),
      h('h3', {}, 'Hero animations'),
      Object.keys(p.sprites).map((k) => f(p.sprites, k, k, 'sprite')),
      h('h3', {}, 'Palette (' + d.palette.length + ' colours)'),
      h('div', { class: 'row' }, d.palette.map((c, i) => h('input', { type: 'color', value: c, style: 'width:36px;padding:0', onchange: (e) => ed.edit(() => { d.palette[i] = e.target.value; }) }))))));
  } });
})(window.EF);
