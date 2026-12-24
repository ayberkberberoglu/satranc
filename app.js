// Arayüz: tahta, oyun akışı, temalar ve maç sonu analizi.
(() => {
  'use strict';
  const { Chess, uci, sqName, replay, MATE } = window.Satranc;
  const $ = s => document.querySelector(s);
  const KEY = 'satranc-v1';
  const NAMES = ['', 'Piyon', 'At', 'Fil', 'Kale', 'Vezir', 'Şah'];
  const LEVELS = ['', 'Kolay', 'Orta', 'Zor'];
  const CATS = [
    { name: 'En iyi', mark: '★' }, { name: 'Çok iyi', mark: '✓' }, { name: 'İyi', mark: '•' },
    { name: 'Küçük hata', mark: '?!' }, { name: 'Hata', mark: '?' }, { name: 'Ciddi hata', mark: '??' }, { name: 'Tek hamle', mark: '□' },
  ];
  const { THEMES, Ses, Online, SatrancFactory } = window;

  let S = { mode: 'ai', color: 1, level: 2, moves: [], flip: false, theme: 'ceviz', sound: true, end: null, online: null };
  const net = { connected: false, lastSeen: 0, peerOffer: null, peerRematch: false, error: '', full: false };
  let game, sans, legal;
  let sel = -1, thinking = false, reqId = 0;
  let items = [], cursor = 0, showBest = false, overlayClosed = false;

  const pieceSvg = (p, cls = '') => `<svg class="pc ${p > 0 ? 'w' : 'b'} ${cls}" viewBox="0 0 45 45"><use href="#p${Math.abs(p)}"/></svg>`;
  const human = () => S.mode === 'pvp' || (game.turn === S.color && (S.mode !== 'online' || joined()));
  // Online: karşı taraf odaya girdi mi?
  const joined = () => !!S.online && (S.online.role === 'host' ? !!S.online.peer : S.online.game > 0);
  const peerHere = () => net.connected && !net.peerAway && Date.now() - net.lastSeen < 12000;

  // ---------- Motor bağlantısı (Worker, olmazsa sayfanın içinde) ----------
  let worker = null, inline = false, lastMsg = null;
  function send(msg) {
    lastMsg = msg;
    if (!inline) {
      try {
        if (!worker) {
          worker = new Worker(URL.createObjectURL(new Blob([`(${SatrancFactory.toString()})(self)`], { type: 'text/javascript' })));
          worker.onmessage = e => onEngine(e.data);
          worker.onerror = () => { inline = true; worker = null; send(lastMsg); };
        }
        worker.postMessage(msg);
        return;
      } catch (e) { inline = true; }
    }
    setTimeout(() => { if (msg.id === reqId) window.Satranc.handle(msg, onEngine); }, 40);
  }
  function cancel() {
    reqId++;
    thinking = false;
    if (worker) { worker.terminate(); worker = null; }
    window.Satranc.handle({ type: 'stop' }, () => { });
  }
  function onEngine(d) {
    if (d.id !== reqId) return;
    if (d.uci) {
      const id = reqId;
      setTimeout(() => { if (id === reqId) { thinking = false; play(game.find(d.uci)); } }, 250);
    } else {
      items[d.i] = grade(d.result);
      renderPanel();
      if (cursor === d.i + 1 || cursor === d.i) renderBoard();
    }
  }

  // ---------- Oyun akışı ----------
  function load() {
    game = new Chess(); sans = [];
    for (const u of S.moves) { const m = game.find(u); sans.push(game.san(m)); game.make(m); }
    legal = game.moves(); sel = -1; cursor = S.moves.length; showBest = false;
  }

  function play(m, animate = true) {
    sans.push(game.san(m, legal));
    game.make(m);
    S.moves.push(uci(m));
    legal = game.moves(); sel = -1; cursor = S.moves.length;
    Ses.move({ piece: Math.abs(m.p), capture: !!m.cap, castle: m.flag === 3 || m.flag === 4, check: game.inCheck(), promo: !!m.promo });
    const end = game.status();
    if (end) finish(end); else { save(); render(); askAI(); }
    if (S.mode === 'online') Online.send();
    if (animate) slide(m);
  }

  function askAI() {
    if (S.end || S.mode !== 'ai' || human()) return;
    thinking = true;
    render();
    send({ type: 'move', id: ++reqId, moves: S.moves, level: S.level });
  }

  function finish(end) {
    cancel();
    S.end = end; sel = -1; overlayClosed = false;
    save();
    analyze();
    render();
    Ses.end(!end.winner ? 'draw' : S.mode !== 'pvp' && end.winner !== S.color ? 'lose' : 'win');
    if (S.mode === 'online') Online.send();
  }

  function analyze() {
    items = [];
    if (S.moves.length) send({ type: 'analyze', id: ++reqId, moves: S.moves, time: 350 });
  }

  function newGame(opts) {
    cancel();
    if (S.online) Online.leave(!joined() || peerHere());
    S.online = null;
    Object.assign(S, opts, { moves: [], end: null });
    S.flip = S.mode === 'ai' && S.color === -1;
    items = [];
    load(); save(); render(); askAI();
  }

  function undo() {
    if (S.end || !S.moves.length) return;
    const wasThinking = thinking;
    cancel();
    let n = 1;
    if (S.mode === 'ai' && !wasThinking && game.turn === S.color) n = 2;
    if (S.moves.length < n) return askAI();
    S.moves.length -= n;
    load(); save(); render(); askAI();
  }

  // ---------- Arkadaşınla (internetten) ----------
  const beat = () => ({
    v: 1, from: S.online.me, role: S.online.role, guest: S.online.role === 'host' ? S.online.peer : S.online.me,
    game: S.online.game, hostColor: S.online.role === 'host' ? S.color : -S.color,
    moves: S.moves, end: S.end, offer: S.online.offer, rematch: S.online.rematch, away: document.hidden,
  });

  function connect() {
    Object.assign(net, { connected: false, downSince: Date.now(), error: '', full: false, lastSeen: 0, peerAway: false, peerOffer: null, peerRematch: false });
    render();
    Online.join(S.online.code, {
      beat,
      message: onPeer,
      status: ok => { if (net.connected && !ok) net.downSince = Date.now(); net.connected = ok; renderRoom(); },
    });
  }

  async function hostRoom(color) {
    newGame({ mode: 'online', color });
    const room = S.online = { role: 'host', code: '', me: Online.id(), peer: null, game: 1, rematch: false, offer: null };
    render();
    try {
      const code = await Online.newCode();
      if (S.online !== room) return;
      room.code = code;
      save(); connect();
    } catch (e) {
      if (S.online === room) { net.error = e.message; renderPanel(); }
    }
  }

  function joinRoom(code) {
    newGame({ mode: 'online', color: -1 });
    S.online = { role: 'guest', code, me: Online.id(), peer: null, game: 0, rematch: false, offer: null };
    S.flip = true;
    save(); connect();
  }

  const validMoves = list => Array.isArray(list) && list.length < 1200 && list.every(u => typeof u === 'string' && /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(u));
  const cleanEnd = e => e && [1, 0, -1].includes(e.winner) ? { winner: e.winner, type: e.type, ply: e.ply,
    reason: e.type === 'resign' ? (e.winner > 0 ? 'Siyah pes etti' : 'Beyaz pes etti') : e.type === 'agreed' ? 'Anlaşmalı beraberlik' : String(e.reason).replace(/[<>&]/g, '').slice(0, 40) } : null;

  // Karşıdan gelen maçın tamamını benimse (ilk katılış, rövanş)
  function adopt(msg) {
    let pos;
    try { pos = replay(msg.moves); } catch (e) { return; }
    cancel();
    S.moves = msg.moves.slice();
    S.color = msg.hostColor > 0 ? -1 : 1;
    S.flip = S.color < 0;
    Object.assign(S.online, { game: msg.game, rematch: false, offer: null });
    S.end = pos.status() || cleanEnd(msg.end);
    items = []; overlayClosed = false;
    load(); save();
    if (S.end) analyze();
    render();
  }

  function rematch() {
    cancel();
    S.color = -S.color;
    S.moves = []; S.end = null; S.flip = S.color < 0;
    Object.assign(S.online, { game: S.online.game + 1, rematch: false, offer: null });
    net.peerRematch = false; net.peerOffer = null;
    items = [];
    load(); save(); render(); Online.send();
  }

  let lastReply = 0;
  function onPeer(msg) {
    const O = S.online;
    if (S.mode !== 'online' || !O || msg.from === O.me || msg.role === O.role || typeof msg.from !== 'string') return;
    let fresh = false;
    if (O.role === 'host') {
      if (O.peer && msg.from !== O.peer && (msg.kept || peerHere())) return;
      if (O.peer !== msg.from) { O.peer = msg.from; fresh = true; save(); }
    } else {
      if (msg.guest && msg.guest !== O.me && msg.kept) return;
      if (msg.guest && msg.guest !== O.me) { net.full = true; renderPanel(); return; }
      net.full = false;
    }
    const wasHere = peerHere();
    if (!msg.kept) { net.lastSeen = Date.now(); net.peerAway = !!msg.away; }
    if (!validMoves(msg.moves) || !Number.isInteger(msg.game)) return;

    if (msg.game > O.game) {
      if (O.role === 'guest') adopt(msg);
    } else if (msg.game === O.game) {
      const n = S.moves.length;
      if (!S.end && msg.moves.length > n && S.moves.every((u, i) => u === msg.moves[i])) {
        if (msg.moves.length === n + 1 && game.turn !== S.color) {
          const m = game.find(msg.moves[n]);
          if (m) play(m);
        } else adopt(msg);
      }
      const end = cleanEnd(msg.end);
      if (!S.end && end) {
        if (end.type === 'resign' && end.winner === S.color) finish(end);
        else if (end.type === 'agreed' && O.offer !== null && end.ply === O.offer) finish(end);
      }
    }
    const changed = net.peerOffer !== msg.offer || net.peerRematch !== !!msg.rematch;
    net.peerOffer = msg.offer; net.peerRematch = !!msg.rematch && msg.game === S.online.game;
    if (O.role === 'host' && S.end && O.rematch && net.peerRematch) return rematch();
    // Karşı taraf geride kaldıysa kalp atışını beklemeden son durumu yolla
    const behind = msg.game < S.online.game || (msg.game === S.online.game && (msg.moves.length < S.moves.length || (S.end && !msg.end)));
    if ((fresh || behind || !wasHere) && Date.now() - lastReply > 400) { lastReply = Date.now(); Online.send(); }
    if (fresh || changed) render();
    else if (wasHere !== peerHere()) renderRoom();
  }

  const siteUrl = () => window.SATRANC_URL || (location.protocol.startsWith('http') && location.hostname !== 'appassets.androidplatform.net' ? location.origin + location.pathname : '');
  async function invite(button) {
    const url = siteUrl(), code = S.online.code;
    const text = url ? `Satranç oynayalım! ${url}#oda=${code}` : `Satranç oynayalım! Oda kodu: ${code}`;
    if (window.Android) return window.Android.share(text);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); button.textContent = 'Kopyalandı'; }
    catch (e) { button.textContent = 'Kodu elle gönder'; }
  }

  let roomHtml = '';
  function renderRoom() {
    const box = $('#room'), O = S.online;
    box.hidden = S.mode !== 'online' || !O;
    if (box.hidden) { roomHtml = ''; return; }
    let html = '';
    if (net.error) html = `<p>${net.error}</p><div class="row"><button type="button" data-room="retry">Tekrar dene</button></div>`;
    else if (!O.code) html = '<p>Oda kuruluyor…</p>';
    else {
      const here = peerHere();
      const state = net.full ? 'Bu odada başka bir oyuncu var. O çıkarsa sen girersin.'
        : !net.connected && Date.now() - net.downSince > 12000 ? 'İnternete ulaşılamıyor, denemeye devam ediliyor. Hamleler kayıtlı.'
        : !net.connected && Date.now() - net.downSince > 3000 ? 'Bağlanılıyor…'
        : here ? 'Arkadaşın bağlı' : joined() ? (net.peerAway ? 'Arkadaşın oyundan çıktı ya da ekranı kapalı. Dönünce kaldığı yerden devam eder.' : 'Arkadaşının bağlantısı bekleniyor. Hamleler kayıtlı.') : O.role === 'host' ? 'Arkadaşın bekleniyor…' : 'Oda aranıyor… Arkadaşının oyunu açık olmalı.';
      html = `<p><span class="led ${here ? 'ok' : ''}"></span>${state}</p>`;
      if (!joined() && O.role === 'host') html += `<div class="codebig">${O.code}</div><div class="row"><button type="button" class="primary" data-room="invite">Davet gönder</button></div><p>${siteUrl() ? 'Arkadaşın davet linkine dokunsun, telefondan ya da bilgisayardan hemen katılır. Uygulaması varsa kodu da yazabilir.' : 'Arkadaşın “Yeni oyun → Arkadaşınla → Koda katıl” ile bu kodu yazsın.'}</p>`;
      else html += `<p>Oda kodu: <b>${O.code}</b></p>`;
      const offer = net.peerOffer;
      if (!S.end && Number.isInteger(offer) && offer >= S.moves.length - 1 && offer !== O.declined) html += '<p>Arkadaşın beraberlik teklif ediyor.</p><div class="row"><button type="button" class="primary" data-room="accept">Kabul et</button><button type="button" data-room="decline">Reddet</button></div>';
      if (!S.end && O.offer === S.moves.length) html += '<p>Beraberlik teklifin gönderildi.</p>';
      if (S.end && net.peerRematch && !O.rematch) html += '<p>Arkadaşın rövanş istiyor.</p>';
      if (S.end && O.rematch) html += '<p>Rövanş için arkadaşın bekleniyor…</p>';
    }
    // Aynı içerik yeniden yazılmaz: düğmeler basılırken yenilenmesin
    if (html !== roomHtml) box.innerHTML = roomHtml = html;
  }
  setInterval(() => { if (S.mode === 'online') renderRoom(); keepAwake(); }, 2000);

  // Online maç sürerken telefon ekranı kendiliğinden kapanmasın (kapanınca bağlantı kopar)
  let lock = null, awake = false;
  async function keepAwake() {
    const want = S.mode === 'online' && joined() && !S.end && !document.hidden;
    if (window.Android?.keepOn) { if (want !== awake) window.Android.keepOn(awake = want); return; }
    if (!want) { if (lock) { const l = lock; lock = null; l.release().catch(() => { }); } return; }
    if (lock || awake || !navigator.wakeLock) return;
    awake = true;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) { }
    awake = false;
  }

  // ---------- Analiz hesapları ----------
  const winPct = cp => cp > MATE - 1000 ? 100 : cp < 1000 - MATE ? 0 : 100 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp))));
  function grade(r) {
    const drop = r.isBest ? 0 : Math.max(0, winPct(r.bestScore) - winPct(r.playedScore));
    r.cat = r.forced ? 6 : r.isBest ? 0 : drop < 2 ? 1 : drop < 5 ? 2 : drop < 10 ? 3 : drop < 20 ? 4 : 5;
    r.drop = drop;
    r.acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
    return r;
  }
  // Beyazın gözünden skor; i = kaç hamle oynandığı
  function evalAt(i) {
    if (i === 0) return items[0] ? items[0].bestScore * items[0].turn : null;
    const it = items[i - 1];
    return it ? it.playedScore * it.turn : null;
  }
  function fmt(cp) {
    if (cp === null) return '';
    if (Math.abs(cp) > MATE - 1000) return (cp > 0 ? 'Beyaz' : 'Siyah') + ' mat ediyor';
    const v = (cp / 100).toFixed(1).replace('.', ',');
    return cp > 0 ? '+' + v : v;
  }
  const moveLabel = i => `${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${sans[i]}`;

  // ---------- Çizim ----------
  const board = $('#board');
  const cells = [];
  for (let i = 0; i < 64; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    board.appendChild(b);
    cells.push(b);
  }
  const flipped = () => S.flip;
  const cellToSq = i => { const j = flipped() ? 63 - i : i; return (j >> 3) * 16 + (j & 7); };
  const sqToCell = s => { const j = (s >> 4) * 8 + (s & 7); return flipped() ? 63 - j : j; };

  // Ekranda gösterilen konum
  function shown() {
    if (!S.end) return { pos: game, last: S.moves.length ? game.stack[game.stack.length - 1].m : null };
    const before = showBest && cursor > 0;
    const pos = replay(S.moves.slice(0, before ? cursor - 1 : cursor));
    return { pos, last: !before && cursor ? pos.stack[pos.stack.length - 1].m : null };
  }

  function renderBoard() {
    const { pos, last } = shown();
    const targets = sel >= 0 ? legal.filter(m => m.from === sel) : [];
    const checkSq = pos.inCheck() ? (pos.turn > 0 ? pos.kw : pos.kb) : -1;
    cells.forEach((el, i) => {
      const s = cellToSq(i), p = pos.b[s], r = s >> 4, f = s & 7;
      const t = targets.find(m => m.to === s);
      const rook = targets.some(m => (m.flag === 3 || m.flag === 4) && rookSquare(m) === s);
      el.className = 'sq' + ((r + f) % 2 ? ' d' : '')
        + (last && (last.from === s || last.to === s) ? ' last' : '')
        + (s === sel ? ' sel' : '') + (s === checkSq ? ' check' : '')
        + (t ? (t.cap ? '' : ' to') /* alınabilecek taş işaretlenmez, oyuncu kendisi görsün */ : rook ? ' to rook' : '')
        + (!S.end && human() && !thinking && p * pos.turn > 0 ? ' own' : '');
      el.innerHTML = (p ? pieceSvg(p) : '')
        + (i % 8 === 0 ? `<span class="c r">${8 - r}</span>` : '')
        + (i >= 56 ? `<span class="c f">${'abcdefgh'[f]}</span>` : '');
      el.setAttribute('aria-label', sqName(s) + (p ? `, ${p > 0 ? 'beyaz' : 'siyah'} ${NAMES[Math.abs(p)]}` : ''));
    });
    drawArrows();
    renderPlayers(pos);
    renderHint();
    const bar = $('#evalbar');
    bar.hidden = !S.end;
    if (S.end) {
      const v = evalAt(showBest ? cursor - 1 : cursor);
      bar.firstElementChild.style.height = (v === null ? 50 : winPct(v)) + '%';
      bar.classList.toggle('flip', S.flip);
      bar.title = fmt(v);
    }
  }

  // Şah seçiliyken rok yapılamıyorsa nedenini söyle
  function castleProblem(side) {
    const w = game.turn > 0, home = w ? 0x74 : 0x04, short = side === 3, dir = short ? 1 : -1;
    if (!(game.castle & (w ? (short ? 1 : 2) : (short ? 4 : 8)))) return 'şah ya da bu kale daha önce oynadı (veya kale alındı)';
    for (let k = 1; k <= (short ? 2 : 3); k++) if (game.b[home + k * dir]) return 'arada taş var';
    if (game.inCheck()) return 'şah çekiliyken yapılamaz';
    if (game.attacked(home + dir, -game.turn) || game.attacked(home + 2 * dir, -game.turn)) return 'şahın geçeceği ya da varacağı kare tehdit altında';
    return '';
  }
  function hintText() {
    if (sel >= 0 && Math.abs(game.b[sel]) === 6) {
      const text = [[3, 'Kısa rok'], [4, 'Uzun rok']].map(([side, name]) => {
        const why = castleProblem(side);
        return `${name}: ${why || 'yapabilirsin, kaleye dokun'}.`;
      }).join(' ');
      return (game.inCheck() ? 'Şah çekildi! ' : '') + text;
    }
    return game.inCheck() ? 'Şah çekildi!' : 'Maç bitince bütün hamleler incelenecek.';
  }
  function renderHint() {
    const box = $('#castle');
    const mine = !S.end && !thinking && human();
    box.hidden = !mine || !(castling(3) || castling(4));
    box.querySelector('[data-side="3"]').hidden = !mine || !castling(3);
    box.querySelector('[data-side="4"]').hidden = !mine || !castling(4);
    const p = $('#hint');
    if (p && !S.end) p.textContent = hintText();
  }

  function arrow(u, color) {
    const at = n => {
      const c = sqToCell((8 - +n[1]) * 16 + 'abcdefgh'.indexOf(n[0]));
      return [c % 8 + .5, (c >> 3) + .5];
    };
    const [x1, y1] = at(u.slice(0, 2)), [x2, y2] = at(u.slice(2, 4));
    const a = Math.atan2(y2 - y1, x2 - x1), c = Math.cos(a), s = Math.sin(a);
    const bx = x2 - c * .38, by = y2 - s * .38;
    return `<g fill="${color}" opacity=".85"><line x1="${x1}" y1="${y1}" x2="${bx}" y2="${by}" stroke="${color}" stroke-width=".16" stroke-linecap="round"/><polygon points="${x2},${y2} ${bx - s * .24},${by + c * .24} ${bx + s * .24},${by - c * .24}"/></g>`;
  }
  function drawArrows() {
    const it = items[cursor - 1];
    $('#arrows').innerHTML = S.end && showBest && it
      ? (it.isBest ? '' : arrow(S.moves[cursor - 1], '#e0453a')) + arrow(it.bestUci, '#17a673')
      : '';
  }

  function renderPlayers(pos) {
    const VAL = [0, 1, 3, 3, 5, 9, 0];
    const have = { 1: [0, 0, 0, 0, 0, 0, 0], '-1': [0, 0, 0, 0, 0, 0, 0] };
    let diff = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && pos.b[s]) {
      const p = pos.b[s];
      have[Math.sign(p)][Math.abs(p)]++;
      diff += Math.sign(p) * VAL[Math.abs(p)];
    }
    const full = [0, 8, 2, 2, 2, 1, 1];
    const row = color => {
      const name = S.mode === 'pvp' ? (color > 0 ? 'Beyaz' : 'Siyah') : color === S.color ? 'Sen' : S.mode === 'online' ? 'Arkadaşın' : `Bilgisayar (${LEVELS[S.level]})`;
      let taken = '';
      for (let t = 1; t <= 5; t++) taken += pieceSvg(-color * t).repeat(Math.max(0, full[t] - have[-color][t]));
      const lead = diff * color > 0 ? `<span>+${diff * color}</span>` : '';
      const note = !S.end && pos.turn === color ? (thinking ? 'düşünüyor…' : 'sıra burada') : '';
      return `<b>${name}</b><span class="taken">${taken}${lead}</span><em>${note}</em>`;
    };
    const topColor = S.flip ? 1 : -1;
    $('#top').innerHTML = row(topColor);
    $('#bottom').innerHTML = row(-topColor);
  }

  function resultText() {
    const e = S.end;
    if (!e.winner) return ['Berabere', e.reason];
    const side = e.winner > 0 ? 'Beyaz' : 'Siyah';
    const title = S.mode === 'pvp' ? `${side} kazandı` : e.winner === S.color ? 'Kazandın' : S.mode === 'ai' ? 'Bilgisayar kazandı' : 'Arkadaşın kazandı';
    return [title, `${e.reason}. ${side} üstün geldi.`];
  }

  function renderPanel() {
    const ended = !!S.end;
    if (ended) {
      const [t, why] = resultText();
      $('#status').innerHTML = `<h2>${t}</h2><p>${why}</p>`;
    } else {
      const title = S.mode === 'online' ? (!joined() ? 'Arkadaşın bekleniyor' : game.turn === S.color ? 'Sıra sende' : 'Sıra arkadaşında') : thinking ? 'Bilgisayar düşünüyor' : S.mode === 'ai' ? 'Sıra sende' : `Sıra ${game.turn > 0 ? 'beyazda' : 'siyahta'}`;
      $('#status').innerHTML = `<h2>${title}</h2><p id="hint">${hintText()}</p>`;
    }
    renderRoom();
    $('#review').hidden = !ended;
    $('#counts').hidden = !ended || !items.length;
    if (ended) renderReview();

    let html = '';
    for (let i = 0; i < sans.length; i += 2) {
      html += `<li><span>${i / 2 + 1}.</span>`;
      for (let k = i; k < i + 2; k++) {
        if (k >= sans.length) continue;
        const it = ended && items[k];
        html += `<button type="button" data-ply="${k + 1}" ${ended ? '' : 'tabindex="-1"'} class="${ended && cursor === k + 1 ? 'cur' : ''}">${sans[k]}${it ? `<span class="tag k${it.cat}" title="${CATS[it.cat].name}">${CATS[it.cat].mark}</span>` : ''}</button>`;
      }
      html += '</li>';
    }
    const list = $('#moves');
    list.innerHTML = html || '<li class="empty">Hamleler burada yazılacak.</li>';
    const cur = list.querySelector('.cur');
    if (!ended) list.scrollTop = list.scrollHeight;
    else if (cur) list.scrollTop = cur.parentElement.offsetTop - list.offsetTop - list.clientHeight / 2;

    const online = S.mode === 'online';
    $('#undo').hidden = online;
    $('#rematch').hidden = !online || !ended;
    $('#rematch').disabled = !!S.online?.rematch;
    $('#rematch').textContent = net.peerRematch ? 'Rövanşı kabul et' : 'Rövanş';
    $('#undo').disabled = ended || !S.moves.length || (S.mode === 'ai' && S.color === -1 && S.moves.length < 2);
    $('#resign').hidden = ended;
    $('#resign').disabled = !S.moves.length;
    $('#draw').hidden = ended || S.mode === 'ai';
    $('#draw').disabled = !S.moves.length || (online && (!joined() || S.online.offer === S.moves.length));
    if (!$('#draw').classList.contains('armed')) $('#draw').textContent = online ? 'Beraberlik teklif et' : 'Berabere bitir';
    $('#resign').disabled = !S.moves.length || (online && !joined());
  }

  function renderReview() {
    const total = S.moves.length, done = items.length;
    const prog = $('#progress');
    prog.hidden = done >= total;
    prog.firstElementChild.style.width = (total ? done / total * 100 : 0) + '%';
    prog.lastElementChild.textContent = `Hamleler inceleniyor: ${done} / ${total}`;

    const acc = side => {
      const a = items.filter(it => it.turn === side);
      return a.length ? '%' + Math.round(a.reduce((x, it) => x + it.acc, 0) / a.length) : '–';
    };
    $('#scores').innerHTML = `<div><strong>${acc(1)}</strong><span>Beyazın isabeti</span></div><div><strong>${acc(-1)}</strong><span>Siyahın isabeti</span></div>`;

    // Grafik: açık alan beyazın kazanma şansı
    const n = Math.max(total, 1), X = i => i / n * 300;
    const pts = [];
    for (let i = 0; i <= total; i++) { const v = evalAt(i); if (v === null) break; pts.push([X(i), 80 - winPct(v) * .8]); }
    let g = '';
    if (pts.length > 1) g += `<path fill="#f1eee6" d="M0 80 ${pts.map(p => 'L' + p.join(' ')).join(' ')} L${pts[pts.length - 1][0]} 80 Z"/>`;
    g += '<line x1="0" x2="300" y1="40" y2="40" stroke="#888" stroke-width="1" vector-effect="non-scaling-stroke" stroke-dasharray="3 3"/>';
    items.forEach((it, i) => {
      if (it.cat >= 4 && it.cat <= 5 && pts[i + 1]) g += `<line x1="${X(i + 1)}" x2="${X(i + 1)}" y1="0" y2="80" stroke="${it.cat === 5 ? '#e0342f' : '#e8801f'}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    });
    g += `<line x1="${X(cursor)}" x2="${X(cursor)}" y1="0" y2="80" stroke="#2f8cff" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
    $('#graph').innerHTML = g;

    renderComment();

    let rows = '<tr><th></th><th>Beyaz</th><th>Siyah</th></tr>';
    CATS.forEach((c, k) => {
      const count = side => items.filter(it => it.turn === side && it.cat === k).length;
      rows += `<tr><td><span class="tag k${k}">${c.mark}</span> ${c.name}</td><td>${count(1)}</td><td>${count(-1)}</td></tr>`;
    });
    $('#counts table').innerHTML = rows;
  }

  function renderComment() {
    const box = $('#comment');
    if (!S.moves.length) { box.innerHTML = '<p class="muted">Hamle oynanmadan bitti, incelenecek bir şey yok.</p>'; return; }
    if (!cursor) {
      let worst = -1;
      items.forEach((it, i) => { if (it.drop >= 10 && (worst < 0 || it.drop > items[worst].drop)) worst = i; });
      box.innerHTML = '<h3>Başlangıç konumu</h3><p class="muted">Oklarla ya da listeden hamlelerde gezin.</p>'
        + (worst >= 0 ? `<p>Maçın en pahalı hamlesi: <b>${moveLabel(worst)}</b></p><button type="button" data-go="${worst + 1}">O hamleye git</button>` : '');
      return;
    }
    const i = cursor - 1, it = items[i];
    if (!it) { box.innerHTML = `<h3>${moveLabel(i)}</h3><p class="muted">Bu hamle henüz inceleniyor.</p>`; return; }
    let html = `<h3>${moveLabel(i)} <span class="tag k${it.cat}">${CATS[it.cat].name}</span></h3>`;
    if (it.cat === 6) html += '<p>Kurallara uygun tek hamle buydu.</p>';
    else if (it.isBest) html += '<p>Bu konumda bulunan en güçlü hamle.</p>';
    else {
      html += `<p>En iyisi <b>${it.bestSan}</b> olurdu.</p>`;
      if (it.bestScore > MATE - 1000 && it.playedScore <= MATE - 1000) html += '<p>Burada zorunlu mat vardı ve kaçtı.</p>';
      if (it.playedScore < 1000 - MATE) html += '<p>Bu hamle rakibe zorunlu mat yolu açıyor.</p>';
      if (it.line.length > 1) html += `<p class="muted">Önerilen devam: ${it.line.join(' ')}</p>`;
      const next = items[i + 1];
      if (it.drop >= 10 && next) html += `<p>Rakibin buna en güçlü cevabı: <b>${next.bestSan}</b></p>`;
    }
    const after = fmt(evalAt(cursor));
    html += `<p class="muted">Değerlendirme: ${fmt(evalAt(i))} → ${after}</p>`;
    if (!it.forced) html += `<button type="button" data-best>${showBest ? 'Oynanan hamleye dön' : 'En iyi hamleyi tahtada göster'}</button>`;
    box.innerHTML = html;
  }

  function renderOverlay() {
    const o = $('#overlay');
    o.hidden = !S.end || overlayClosed;
    if (!o.hidden) {
      const [t, why] = resultText();
      o.innerHTML = `<div><h2>${t}</h2><p>${why}</p><div class="actions"><button type="button" class="primary" data-ov="review">Hamleleri incele</button><button type="button" data-ov="${S.mode === 'online' ? 'rematch' : 'new'}">${S.mode === 'online' ? 'Rövanş' : 'Yeni oyun'}</button></div></div>`;
    }
  }

  function render() { renderBoard(); renderPanel(); renderOverlay(); }

  function slide(m) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = cells[sqToCell(m.from)].getBoundingClientRect(), to = cells[sqToCell(m.to)];
    const b = to.getBoundingClientRect(), svg = to.querySelector('.pc');
    if (svg && svg.animate) svg.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: 'none' }], { duration: 170, easing: 'ease-out' });
  }

  // ---------- Girdi ----------
  // Rok hamlesi: side 3 = kısa (h kalesi), 4 = uzun (a kalesi)
  const castling = side => legal.find(m => m.flag === side);
  const rookSquare = m => m.flag === 3 ? m.to + 1 : m.to - 2;
  function tryMove(from, to, animate) {
    let list = legal.filter(m => m.from === from && m.to === to);
    // Şahı kendi kalesinin üstüne götürmek de roktur
    if (!list.length) list = legal.filter(m => m.from === from && (m.flag === 3 || m.flag === 4) && rookSquare(m) === to);
    if (!list.length) return false;
    if (list.length === 1) { play(list[0], animate); return true; }
    const d = $('#promo'), box = d.querySelector('.promos');
    box.innerHTML = list.map((m, i) => `<button type="button" data-i="${i}" aria-label="${NAMES[m.promo]}">${pieceSvg(m.promo * game.turn)}</button>`).join('');
    box.onclick = e => { const b = e.target.closest('button'); if (b) { d.close(); play(list[+b.dataset.i], animate); } };
    d.showModal();
    return true;
  }

  const canPlay = () => !S.end && !thinking && human();
  $('#castle').onclick = e => {
    const b = e.target.closest('button'), m = b && canPlay() && castling(+b.dataset.side);
    if (m) play(m);
  };
  let drag = null;

  function press(s) {
    if (!canPlay()) return false;
    if (sel >= 0 && tryMove(sel, s, true)) return false;
    const own = game.b[s] * game.turn > 0;
    sel = own && sel !== s ? s : -1;
    if (sel >= 0) Ses.select();
    renderBoard();
    return sel >= 0;
  }

  board.addEventListener('pointerdown', e => {
    const el = e.target.closest('.sq');
    if (!el || e.button) return;
    const s = cellToSq(cells.indexOf(el));
    if (press(s)) drag = { from: s, x: e.clientX, y: e.clientY, ghost: null };
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const el = cells[sqToCell(drag.from)], size = el.offsetWidth;
      const g = el.querySelector('.pc').cloneNode(true);
      g.classList.add('ghost');
      g.style.width = g.style.height = size + 'px';
      document.body.appendChild(g);
      el.classList.add('lift');
      drag.ghost = g;
    }
    drag.ghost.style.left = e.clientX - drag.ghost.clientWidth / 2 + 'px';
    drag.ghost.style.top = e.clientY - drag.ghost.clientHeight / 2 + 'px';
  });
  const drop = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.ghost) return;
    d.ghost.remove();
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
    if (e.type === 'pointerup' && el && canPlay() && tryMove(d.from, cellToSq(cells.indexOf(el)), false)) return;
    renderBoard();
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  // Klavye ile oynama (Enter / boşluk)
  board.addEventListener('click', e => {
    const el = e.target.closest('.sq');
    if (el && e.detail === 0) press(cellToSq(cells.indexOf(el)));
  });

  function go(i) {
    if (!S.end) return;
    cursor = Math.max(0, Math.min(S.moves.length, i));
    showBest = false; overlayClosed = true;
    render();
  }
  function nav(what) {
    if (what === 'mistake') {
      const n = items.length;
      for (let k = 0; k < n; k++) {
        const i = (cursor + k) % n;
        if (items[i] && items[i].drop >= 10) return go(i + 1);
      }
      return;
    }
    go({ first: 0, prev: cursor - 1, next: cursor + 1, last: S.moves.length }[what]);
  }

  $('.nav').onclick = e => { const b = e.target.closest('button'); if (b) nav(b.dataset.nav); };
  $('#moves').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.ply); };
  $('#comment').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.go) return go(+b.dataset.go);
    showBest = !showBest; overlayClosed = true; render();
  };
  $('#graph').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    go(Math.round((e.clientX - r.left) / r.width * S.moves.length));
  };
  $('#overlay').onclick = e => {
    const b = e.target.closest('button');
    if (b && b.dataset.ov === 'new') return openSetup();
    if (b && b.dataset.ov === 'rematch') { overlayClosed = true; askRematch(); return; }
    if (b || e.target.id === 'overlay') {
      overlayClosed = true;
      if (b) { go(0); if (innerWidth <= 860) $('aside').scrollIntoView({ behavior: 'smooth' }); } else renderOverlay();
    }
  };
  addEventListener('keydown', e => {
    if (!S.end || document.querySelector('dialog[open]')) return;
    const what = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[e.key];
    if (what) { e.preventDefault(); nav(what); }
  });

  // İki aşamalı onay: yanlışlıkla pes etmeyi önler
  function confirmButton(el, action) {
    let timer, label;
    const reset = () => { clearTimeout(timer); el.classList.remove('armed'); el.textContent = label; };
    el.onclick = () => {
      if (el.classList.contains('armed')) { reset(); action(); return; }
      label = el.textContent;
      el.classList.add('armed');
      el.textContent = 'Emin misin?';
      timer = setTimeout(reset, 2500);
    };
  }
  confirmButton($('#resign'), () => {
    if (S.end) return;
    const loser = S.mode === 'pvp' ? game.turn : S.color;
    finish({ winner: -loser, type: 'resign', reason: `${loser > 0 ? 'Beyaz' : 'Siyah'} pes etti` });
  });
  confirmButton($('#draw'), () => {
    if (S.end) return;
    if (S.mode !== 'online') return finish({ winner: 0, reason: 'Anlaşmalı beraberlik' });
    S.online.offer = S.moves.length;
    save(); Online.send(); renderPanel();
  });
  function askRematch() {
    if (!S.end || S.mode !== 'online') return;
    S.online.rematch = true;
    if (S.online.role === 'host' && net.peerRematch) return rematch();
    save(); Online.send(); render();
  }
  $('#rematch').onclick = askRematch;
  $('#room').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const what = b.dataset.room;
    if (what === 'invite') invite(b);
    if (what === 'retry') S.online.code ? connect() : hostRoom(S.color);
    if (what === 'decline') { S.online.declined = net.peerOffer; save(); renderPanel(); }
    if (what === 'accept' && !S.end) finish({ winner: 0, type: 'agreed', ply: net.peerOffer, reason: 'Anlaşmalı beraberlik' });
  };
  $('#undo').onclick = undo;
  $('#flip').onclick = () => { S.flip = !S.flip; save(); render(); };

  // Kod kutusuna 6 karakterlik kod da davet linki de (mesajın tamamı bile) yapıştırılabilir.
  function readCode(text) {
    const m = /#oda=([a-z0-9]{6})/i.exec(text) || /^\s*([a-z0-9]{6})\s*$/i.exec(text);
    return m ? m[1].toUpperCase() : '';
  }
  function openSetup() {
    const d = $('#setup'), f = d.querySelector('form');
    d.returnValue = '';
    f.elements.mode.value = S.mode;
    f.elements.level.value = String(S.level);
    f.elements.code.value = '';
    syncSetup();
    d.showModal();
  }
  function syncSetup() {
    const f = $('#setup form').elements;
    const mode = f.mode.value, guest = mode === 'online' && f.role.value === 'guest';
    document.querySelectorAll('.aionly').forEach(x => x.hidden = mode !== 'ai');
    document.querySelectorAll('.onlineonly').forEach(x => x.hidden = mode !== 'online');
    document.querySelectorAll('.guestonly').forEach(x => x.hidden = !guest);
    document.querySelector('.colorrow').hidden = mode === 'pvp' || guest;
    $('#startBtn').textContent = guest ? 'Odaya katıl' : mode === 'online' ? 'Oda kur' : 'Oyuna başla';
    $('#startBtn').disabled = guest && !readCode(f.code.value);
  }
  $('#new').onclick = openSetup;
  $('#setupCancel').onclick = () => $('#setup').close();
  $('#setup').onchange = syncSetup;
  $('#setup').oninput = syncSetup;
  $('#setup').onclose = () => {
    const d = $('#setup');
    if (d.returnValue !== 'start') return;
    const f = d.querySelector('form').elements;
    const color = +f.color.value || (Math.random() < .5 ? 1 : -1);
    if (f.mode.value !== 'online') newGame({ mode: f.mode.value, level: +f.level.value, color });
    else if (f.role.value === 'host') hostRoom(color);
    else joinRoom(readCode(f.code.value));
  };

  // ---------- Temalar ----------
  const styleOf = t => Object.entries(t.vars).map(([k, v]) => `--${k}:${v}`).join(';').replace(/"/g, '&quot;');
  function setTheme(id) {
    const t = THEMES.find(x => x.id === id) || THEMES[0];
    S.theme = t.id;
    for (const [k, v] of Object.entries(t.vars)) document.documentElement.style.setProperty('--' + k, v);
    document.querySelector('meta[name="theme-color"]').content = t.vars.bg;
    document.querySelectorAll('#themes button').forEach(b => b.setAttribute('aria-checked', b.dataset.t === t.id));
    save();
  }
  function miniBoard() {
    const pieces = { 1: -2, 3: -5, 4: 6, 6: 1 };
    return '<span class="mini">' + Array.from({ length: 8 }, (_, i) => `<i class="${((i >> 2) + i) % 2 ? 'd' : ''}">${pieces[i] ? pieceSvg(pieces[i]) : ''}</i>`).join('') + '</span>';
  }
  $('#themes').innerHTML = THEMES.map(t => `<button type="button" role="radio" data-t="${t.id}" style="${styleOf(t)};--tbg:${t.vars.bg};--tink:${t.vars.ink}">${miniBoard()}${t.name}</button>`).join('');
  $('#themes').onclick = e => { const b = e.target.closest('button'); if (b) setTheme(b.dataset.t); };
  $('#rulesBtn').onclick = () => $('#rulesDlg').showModal();
  $('#rulesClose').onclick = () => $('#rulesDlg').close();
  $('#rulesDlg').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };
  $('#themeBtn').onclick = () => $('#themeDlg').showModal();
  $('#themeClose').onclick = () => $('#themeDlg').close();
  $('#themeDlg').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };

  function setSound(on) {
    S.sound = Ses.enabled = on;
    $('#soundBtn').textContent = on ? 'Ses açık' : 'Ses kapalı';
    $('#soundBtn').setAttribute('aria-pressed', on);
    save();
  }
  $('#soundBtn').onclick = () => { setSound(!S.sound); Ses.select(); };
  addEventListener('pointerdown', () => Ses.unlock());

  // ---------- Kayıt ----------
  function save() { if (game) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } } }

  function start() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    if (saved) S = Object.assign(S, saved);
    try { load(); } catch (e) { S.moves = []; S.end = null; load(); }
    setTheme(S.theme);
    setSound(S.sound !== false);
    if (S.end) { overlayClosed = true; cursor = 0; analyze(); render(); }
    else { render(); askAI(); }
    if (S.mode === 'online' && S.online?.code) connect();
    else if (S.mode === 'online') { S.mode = 'ai'; S.online = null; load(); render(); }
    fromLink();
  }
  // Davet linki: …#oda=KOD
  function fromLink() {
    const code = /^#oda=([A-Za-z0-9]{6})$/.exec(location.hash)?.[1].toUpperCase();
    if (!code) return;
    history.replaceState(null, '', location.pathname);
    if (S.online?.code !== code) joinRoom(code);
  }
  addEventListener('hashchange', fromLink);
  if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname !== 'appassets.androidplatform.net') navigator.serviceWorker.register('sw.js').catch(() => { });
  start();
})();
