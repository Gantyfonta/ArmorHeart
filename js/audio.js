/* Sound: built-in synth, with your own files taking over when present.
 *   audio/sfx/<sound>.mp3|ogg|wav   replaces that built-in sound automatically
 *   audio/music/<file>              chosen per level / title / boss in the editor */
(function (EF) {
  'use strict';
  let ctx = null;
  let muted = false;
  function ac() {
    if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (A) ctx = new A(); }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(from, to, dur, type, vol, delay) {
    const a = ac(); if (!a || muted) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  const SOUNDS = {
    jump: () => tone(220, 520, 0.12),
    slash: () => tone(900, 180, 0.08, 'sawtooth', 0.035),
    hit: () => tone(200, 60, 0.12, 'square', 0.08),
    hurt: () => { tone(300, 50, 0.3, 'sawtooth', 0.09); },
    coin: () => { tone(988, 988, 0.05); tone(1319, 1319, 0.12, 'square', 0.05, 0.05); },
    dash: () => tone(120, 600, 0.14, 'triangle', 0.12),
    heal: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.1, i * 0.07)),
    get: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, 'square', 0.05, i * 0.08)),
    talk: () => tone(440, 420, 0.03, 'square', 0.025),
    break: () => tone(110, 30, 0.35, 'sawtooth', 0.1),
    shoot: () => tone(600, 200, 0.15, 'square', 0.04),
    die: () => [392, 311, 233, 155].forEach((f, i) => tone(f, f * 0.9, 0.25, 'square', 0.06, i * 0.18))
  };
  const EXT = ['mp3', 'ogg', 'wav'];
  const found = {};   // built-in sound name -> file discovered in audio/sfx
  const bad = {};     // files that failed to load
  let overrides = {};
  let track = null, trackName = '';

  EF.SOUND_NAMES = Object.keys(SOUNDS);
  EF.audioURL = (folder, file) => 'audio/' + folder + '/' + file.split('/').map(encodeURIComponent).join('/');

  /* Look for audio/sfx/<name>.<ext> and use the first one that loads. */
  EF.findSound = function (name, done) {
    let i = 0;
    const next = () => {
      if (i >= EXT.length) return done && done(null);
      const file = name + '.' + EXT[i++];
      const probe = new Audio();
      probe.onloadedmetadata = () => done && done(file);
      probe.onerror = next;
      probe.preload = 'metadata';
      probe.src = EF.audioURL('sfx', file);
    };
    next();
  };
  EF.initAudio = function (data) {
    overrides = data.sounds || {};
    for (const name of EF.SOUND_NAMES) if (!overrides[name]) EF.findSound(name, (file) => { if (file) found[name] = file; });
  };

  function playFile(file, fallback) {
    const a = new Audio(EF.audioURL('sfx', file));
    a.volume = 0.6;
    a.onerror = () => { bad[file] = true; fallback(); };
    const p = a.play();
    if (p) p.catch(() => {});
  }
  /* name: a built-in sound. file: optional per-object file from audio/sfx. */
  EF.sfx = function (name, file) {
    if (muted) return;
    const synth = () => { if (SOUNDS[name]) SOUNDS[name](); };
    const use = file || overrides[name] || found[name];
    if (use && !bad[use]) playFile(use, synth); else synth();
  };

  /* Call every frame with the wanted file ('' for silence). */
  EF.music = function (file) {
    file = file || '';
    if (file !== trackName) {
      if (track) track.pause();
      trackName = file;
      track = null;
      if (file) { track = new Audio(EF.audioURL('music', file)); track.loop = true; track.volume = 0.45; }
    }
    if (track && !muted && track.paused && !track.error && !track.starting) {
      const t = track, p = t.play();
      t.starting = true; // browsers block audio until the first key or tap; retry quietly
      if (p) p.then(() => { t.starting = false; }, () => setTimeout(() => { t.starting = false; }, 500));
    }
  };
  EF.toggleMute = () => { muted = !muted; if (track && muted) track.pause(); return muted; };
})(window.EF = window.EF || {});
