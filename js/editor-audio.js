/* Audio tab: find files in audio/music and audio/sfx, and assign them. */
(function (EF) {
  'use strict';
  const ed = EF.editor, h = ed.h;
  const FILE = /\.(mp3|ogg|wav|m4a)$/i;
  let preview = null, note = '';

  const play = (folder, file) => {
    if (preview) preview.pause();
    preview = new Audio(EF.audioURL(folder, file));
    preview.play().catch(() => ed.status('Could not play audio/' + folder + '/' + file, true));
  };
  const stop = () => { if (preview) preview.pause(); };

  /* A web page cannot browse folders by itself. Try the server's folder listing
     (most local servers), then GitHub's public API (for *.github.io sites). */
  async function list(folder) {
    try {
      const res = await fetch('audio/' + folder + '/');
      if (res.ok) {
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        const files = Array.from(doc.querySelectorAll('a[href]'), (a) => decodeURIComponent(a.getAttribute('href').split('/').pop())).filter((f) => FILE.test(f));
        if (files.length) return files;
      }
    } catch (e) { /* not available */ }
    const host = location.hostname;
    if (!host.endsWith('.github.io')) return null;
    const user = host.split('.')[0];
    const parts = location.pathname.split('/').slice(1, -1).filter(Boolean);
    const repo = parts.length ? parts.shift() : host;
    const path = parts.concat('audio', folder).join('/');
    try {
      const res = await fetch('https://api.github.com/repos/' + user + '/' + repo + '/contents/' + path);
      if (!res.ok) return null;
      return (await res.json()).map((f) => f.name).filter((f) => FILE.test(f));
    } catch (e) { return null; }
  }

  async function scan() {
    note = 'Scanning...'; ed.render();
    const music = await list('music'), sfx = await list('sfx');
    if (!music && !sfx) note = 'Could not read the folders from here. This works on your github.io site (public repository) or a local web server. You can also add file names by hand.';
    else {
      ed.checkpoint();
      for (const [folder, files] of [['music', music], ['sfx', sfx]]) {
        if (files) ed.data.audio[folder] = Array.from(new Set(ed.data.audio[folder].concat(files))).sort();
      }
      ed.changed();
      note = 'Found ' + (music || []).length + ' music and ' + (sfx || []).length + ' sound files.';
    }
    if (ed.tab === 'Audio') ed.render();
  }

  function addByName(folder) {
    const name = (prompt('File name inside audio/' + folder + '/ (for example theme.mp3):') || '').trim();
    if (!name) return;
    if (!FILE.test(name)) return alert('Use an .mp3, .ogg, .wav or .m4a file.');
    if (!ed.data.audio[folder].includes(name)) ed.edit(() => { ed.data.audio[folder].push(name); });
  }

  function fileList(folder) {
    const files = ed.data.audio[folder];
    return h('div', {},
      h('h3', {}, 'audio/' + folder),
      files.length ? files.map((f, i) => h('div', { class: 'row' },
        ed.button('\u25B6', () => play(folder, f)), h('span', {}, f),
        ed.button('x', () => ed.edit(() => { files.splice(i, 1); }), false, 'Remove from the list (the file stays)')))
        : h('p', { class: 'hint' }, 'No files listed.'),
      ed.button('Add by name', () => addByName(folder)));
  }

  ed.tabs.push({ name: 'Audio', render(main) {
    const d = ed.data;
    main.append(
      h('aside', { class: 'right', style: 'border-left:0' },
        h('div', { class: 'row' }, ed.button('Scan audio folders', scan), ed.button('Stop', stop)),
        h('p', { class: 'hint' }, note),
        fileList('music'), fileList('sfx')),
      h('section', { class: 'stage' }, h('div', { class: 'form' },
        h('h3', {}, 'Replace built-in sounds'),
        h('p', { class: 'hint' }, 'A listed file named like the sound (jump.wav) replaces it. Scan, then export game.js to publish the list. Or choose any file here.'),
        EF.SOUND_NAMES.map((name) => h('div', { class: 'row' },
          h('span', { style: 'width:60px' }, name),
          ed.audioSelect('sfx', d.sounds[name], (v) => ed.edit(() => { if (v) d.sounds[name] = v; else delete d.sounds[name]; }), '(automatic)'),
          ed.button('\u25B6', () => {
            if (d.sounds[name]) play('sfx', d.sounds[name]);
            else if (EF.matchSound(d, name)) play('sfx', EF.matchSound(d, name));
            else EF.sfx(name);
          }))),
        h('p', { class: 'hint' }, 'Music: pick it per level (Levels tab), for the title screen (Game tab) or for a boss (Enemies tab).'))));
  } });
})(window.EF);
