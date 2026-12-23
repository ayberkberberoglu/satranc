// Taş sesleri: hazır dosya yok, hepsi WebAudio ile üretilir. Her taşın kendi tınısı var.
(() => {
  let ctx = null, noiseBuf = null, on = true;

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function env(at, dur, vol) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(ctx.destination);
    return g;
  }
  function tone(freq, at, dur, vol, type = 'sine', to) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    o.connect(env(at, dur, vol));
    o.start(at); o.stop(at + dur + 0.02);
  }
  function noise(freq, at, dur, vol, q = 1.2) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noiseBuf;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(env(at, dur, vol));
    s.start(at); s.stop(at + dur + 0.02);
  }
  // Tahtaya konan taş: kısa vuruş gürültüsü + gövde tonu
  function knock(freq, at, vol = 0.5, dur = 0.11) {
    tone(freq, at, dur, vol, 'sine', freq * 0.6);
    noise(freq * 5, at, 0.035, vol * 0.7);
  }

  const PIECE = [null,
    t => knock(430, t, 0.45, 0.08),                                             // piyon: kısa tık
    t => { knock(300, t, 0.35, 0.07); knock(370, t + 0.085, 0.5); },            // at: çifte nal
    t => { noise(2400, t, 0.12, 0.12, 4); knock(520, t + 0.08, 0.4, 0.09); },   // fil: kayıp konma
    t => { knock(180, t, 0.75, 0.17); noise(500, t, 0.09, 0.3); },              // kale: ağır vuruş
    t => { knock(330, t, 0.45); tone(988, t, 0.35, 0.09, 'triangle'); tone(1480, t + 0.03, 0.3, 0.05); }, // vezir: çınlama
    t => { knock(150, t, 0.7, 0.2); knock(105, t + 0.1, 0.5, 0.22); },          // şah: derin çift ses
  ];

  function play(fn) {
    if (!on || !init()) return;
    fn(ctx.currentTime + 0.01);
  }

  window.Ses = {
    set enabled(v) { on = v; },
    get enabled() { return on; },
    unlock() { if (on) init(); },
    select() { play(t => tone(700, t, 0.04, 0.08, 'triangle')); },
    move({ piece, capture, castle, check, promo }) {
      play(t => {
        if (castle) { PIECE[6](t); PIECE[4](t + 0.19); }
        else {
          if (capture) { noise(1700, t, 0.07, 0.65, 0.8); knock(140, t + 0.01, 0.5, 0.12); t += 0.08; }
          PIECE[piece](t);
        }
        if (promo) [523, 659, 784, 1047].forEach((f, i) => tone(f, t + 0.12 + i * 0.07, 0.18, 0.14, 'triangle'));
        if (check) { tone(880, t + 0.16, 0.12, 0.18, 'square'); tone(1175, t + 0.3, 0.16, 0.14, 'square'); }
      });
    },
    end(result) { // 'win' | 'lose' | 'draw'
      const notes = { win: [523, 659, 784, 1047], lose: [392, 330, 262, 196], draw: [440, 440] }[result];
      play(t => notes.forEach((f, i) => tone(f, t + 0.45 + i * 0.14, 0.3, 0.2, 'triangle')));
    },
  };
})();
