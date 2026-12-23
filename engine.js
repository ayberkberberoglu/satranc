// Satranç motoru: kurallar, gösterim, arama. Hem sayfada hem Web Worker içinde çalışır.
function SatrancFactory(root) {
  'use strict';
  const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  // 0x88 tahta: kare = satır*16 + sütun, satır 0 = 8. yatay. Beyaz taş +, siyah taş -.
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const DIRS = { 2: [-33, -31, -18, -14, 14, 18, 31, 33], 3: [-17, -15, 15, 17], 4: [-16, -1, 1, 16], 5: [-17, -16, -15, -1, 1, 15, 16, 17], 6: [-17, -16, -15, -1, 1, 15, 16, 17] };
  const CASTLE_MASK = new Array(128).fill(15);
  CASTLE_MASK[0x74] = 12; CASTLE_MASK[0x77] = 14; CASTLE_MASK[0x70] = 13;
  CASTLE_MASK[0x04] = 3; CASTLE_MASK[0x07] = 11; CASTLE_MASK[0x00] = 7;

  let seed = 0x2545f491;
  const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const Z = [], Z2 = [];
  for (let i = 0; i < 13 * 128; i++) { Z.push(rand()); Z2.push(rand()); }
  const ZS = [rand(), rand()], ZC = [], ZE = [];
  for (let i = 0; i < 16; i++) ZC.push([rand(), rand()]);
  for (let i = 0; i < 8; i++) ZE.push([rand(), rand()]);

  const sqName = s => 'abcdefgh'[s & 7] + (8 - (s >> 4));
  const uci = m => sqName(m.from) + sqName(m.to) + (m.promo ? '  nbrq'[m.promo] : '');

  class Chess {
    constructor(fen) { this.load(fen || START); }

    load(fen) {
      const [pos, turn, castle, ep, half, full] = fen.split(' ');
      this.b = new Int8Array(128);
      let s = 0;
      for (const c of pos) {
        if (c === '/') s = (s & 0x70) + 16;
        else if (c >= '1' && c <= '8') s += +c;
        else {
          const t = 'pnbrqk'.indexOf(c.toLowerCase()) + 1;
          const piece = c === c.toLowerCase() ? -t : t;
          this.b[s] = piece;
          if (t === KING) this['k' + (piece > 0 ? 'w' : 'b')] = s;
          s++;
        }
      }
      this.turn = turn === 'b' ? -1 : 1;
      this.castle = 0;
      for (const c of castle || '-') { const i = 'KQkq'.indexOf(c); if (i >= 0) this.castle |= 1 << i; }
      this.ep = ep && ep !== '-' ? (8 - +ep[1]) * 16 + 'abcdefgh'.indexOf(ep[0]) : -1;
      this.half = +half || 0;
      this.full = +full || 1;
      this.stack = [];
      this.computeKey();
    }

    computeKey() {
      let a = 0, c = 0;
      for (let s = 0; s < 128; s++) {
        if (s & 0x88) { s += 7; continue; }
        const p = this.b[s];
        if (p) { const i = (p + 6) * 128 + s; a ^= Z[i]; c ^= Z2[i]; }
      }
      a ^= ZC[this.castle][0]; c ^= ZC[this.castle][1];
      if (this.ep >= 0 && this.epUsable()) { a ^= ZE[this.ep & 7][0]; c ^= ZE[this.ep & 7][1]; }
      if (this.turn < 0) { a ^= ZS[0]; c ^= ZS[1]; }
      this.h1 = a | 0; this.h2 = c | 0;
    }

    // Geçerken alma karesi yalnızca gerçekten alınabiliyorsa konumu değiştirir.
    epUsable() {
      const from = this.ep + (this.turn > 0 ? 16 : -16);
      return [from - 1, from + 1].some(s => !(s & 0x88) && this.b[s] === PAWN * this.turn);
    }

    attacked(sq, by) {
      const b = this.b;
      const pr = sq + (by > 0 ? 16 : -16);
      if (!((pr - 1) & 0x88) && b[pr - 1] === by) return true;
      if (!((pr + 1) & 0x88) && b[pr + 1] === by) return true;
      for (const d of DIRS[2]) { const t = sq + d; if (!(t & 0x88) && b[t] === KNIGHT * by) return true; }
      for (const d of DIRS[6]) {
        let t = sq + d;
        if (!(t & 0x88) && b[t] === KING * by) return true;
        const diag = d === -17 || d === -15 || d === 15 || d === 17;
        while (!(t & 0x88)) {
          const p = b[t];
          if (p) {
            if (p === QUEEN * by || p === (diag ? BISHOP : ROOK) * by) return true;
            break;
          }
          t += d;
        }
      }
      return false;
    }

    inCheck(side = this.turn) { return this.attacked(side > 0 ? this.kw : this.kb, -side); }

    pseudo(noisyOnly) {
      const out = [], b = this.b, us = this.turn;
      const add = (from, to, flag, promo) => out.push({ from, to, p: b[from], cap: flag === 2 ? -us : b[to], promo: promo || 0, flag: flag || 0 });
      for (let s = 0; s < 128; s++) {
        if (s & 0x88) { s += 7; continue; }
        const p = b[s];
        if (p * us <= 0) continue;
        const t = p * us;
        if (t === PAWN) {
          const f = -16 * us, one = s + f, last = us > 0 ? 0 : 7, startRow = us > 0 ? 6 : 1;
          if (!b[one]) {
            if ((one >> 4) === last) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) add(s, one, 0, pr);
            else if (!noisyOnly) {
              add(s, one);
              if ((s >> 4) === startRow && !b[one + f]) add(s, one + f, 1);
            }
          }
          for (const to of [one - 1, one + 1]) {
            if (to & 0x88) continue;
            if (b[to] * us < 0) {
              if ((to >> 4) === last) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) add(s, to, 0, pr);
              else add(s, to);
            } else if (to === this.ep) add(s, to, 2);
          }
          continue;
        }
        const slide = t === BISHOP || t === ROOK || t === QUEEN;
        for (const d of DIRS[t]) {
          let to = s + d;
          while (!(to & 0x88)) {
            const q = b[to];
            if (q * us > 0) break;
            if (q) { add(s, to); break; }
            if (!noisyOnly) add(s, to);
            if (!slide) break;
            to += d;
          }
        }
        if (t === KING && !noisyOnly) {
          const home = us > 0 ? 0x74 : 0x04, ks = us > 0 ? 1 : 4, qs = us > 0 ? 2 : 8;
          if (s === home && !this.attacked(home, -us)) {
            if ((this.castle & ks) && !b[home + 1] && !b[home + 2] && b[home + 3] === ROOK * us &&
              !this.attacked(home + 1, -us) && !this.attacked(home + 2, -us)) add(s, home + 2, 3);
            if ((this.castle & qs) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === ROOK * us &&
              !this.attacked(home - 1, -us) && !this.attacked(home - 2, -us)) add(s, home - 2, 4);
          }
        }
      }
      return out;
    }

    make(m) {
      const b = this.b, us = this.turn;
      this.stack.push({ m, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
      let a = this.h1, c = this.h2;
      const x = (p, s) => { const i = (p + 6) * 128 + s; a ^= Z[i]; c ^= Z2[i]; };
      if (this.ep >= 0 && this.epUsable()) { a ^= ZE[this.ep & 7][0]; c ^= ZE[this.ep & 7][1]; }
      a ^= ZC[this.castle][0]; c ^= ZC[this.castle][1];
      this.ep = -1;
      if (m) {
        this.half = (m.cap || m.p * us === PAWN) ? 0 : this.half + 1;
        x(m.p, m.from); b[m.from] = 0;
        if (m.flag === 2) { const s = m.to + 16 * us; x(-us, s); b[s] = 0; }
        else if (m.cap) x(m.cap, m.to);
        const placed = m.promo ? m.promo * us : m.p;
        b[m.to] = placed; x(placed, m.to);
        if (m.flag === 3 || m.flag === 4) {
          const rf = m.flag === 3 ? m.to + 1 : m.to - 2, rt = m.flag === 3 ? m.to - 1 : m.to + 1;
          x(b[rf], rf); x(b[rf], rt); b[rt] = b[rf]; b[rf] = 0;
        }
        if (m.p === KING) this.kw = m.to; else if (m.p === -KING) this.kb = m.to;
        this.castle &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
        if (m.flag === 1) this.ep = (m.from + m.to) >> 1;
      } else this.half = 0; // boş hamle (yalnızca aramada)
      this.turn = -us;
      a ^= ZC[this.castle][0]; c ^= ZC[this.castle][1];
      a ^= ZS[0]; c ^= ZS[1];
      if (this.ep >= 0 && this.epUsable()) { a ^= ZE[this.ep & 7][0]; c ^= ZE[this.ep & 7][1]; }
      this.h1 = a | 0; this.h2 = c | 0;
      if (us < 0) this.full++;
    }

    unmake() {
      const u = this.stack.pop(), m = u.m, b = this.b;
      this.turn = -this.turn;
      const us = this.turn;
      if (us < 0) this.full--;
      this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.h1 = u.h1; this.h2 = u.h2;
      if (!m) return;
      b[m.from] = m.p;
      b[m.to] = 0;
      if (m.flag === 2) b[m.to + 16 * us] = -us;
      else b[m.to] = m.cap;
      if (m.flag === 3 || m.flag === 4) {
        const rf = m.flag === 3 ? m.to + 1 : m.to - 2, rt = m.flag === 3 ? m.to - 1 : m.to + 1;
        b[rf] = b[rt]; b[rt] = 0;
      }
      if (m.p === KING) this.kw = m.from; else if (m.p === -KING) this.kb = m.from;
    }

    moves() {
      const us = this.turn;
      return this.pseudo().filter(m => { this.make(m); const ok = !this.inCheck(us); this.unmake(); return ok; });
    }

    find(u) { return this.moves().find(m => uci(m) === u); }

    repetitions() {
      let n = 1;
      for (let i = this.stack.length - 2, k = 2; i >= 0 && k <= this.half; i -= 2, k += 2)
        if (this.stack[i].h1 === this.h1 && this.stack[i].h2 === this.h2) n++;
      return n;
    }

    insufficient() {
      const minor = [];
      for (let s = 0; s < 128; s++) {
        if (s & 0x88) { s += 7; continue; }
        const t = Math.abs(this.b[s]);
        if (!t || t === KING) continue;
        if (t === PAWN || t === ROOK || t === QUEEN) return false;
        minor.push({ t, color: ((s >> 4) + (s & 7)) & 1 });
      }
      if (minor.length <= 1) return true;
      return minor.every(x => x.t === BISHOP && x.color === minor[0].color);
    }

    // Oyun bitti mi? winner: 1 beyaz, -1 siyah, 0 berabere
    status() {
      if (!this.moves().length) return this.inCheck() ? { winner: -this.turn, reason: 'Şah mat' } : { winner: 0, reason: 'Pat' };
      if (this.insufficient()) return { winner: 0, reason: 'Yetersiz taş' };
      if (this.repetitions() >= 3) return { winner: 0, reason: 'Üç kez tekrar' };
      if (this.half >= 100) return { winner: 0, reason: '50 hamle kuralı' };
      return null;
    }

    // Türkçe cebirsel gösterim: Ş V K F A
    san(m, legal) {
      let s;
      if (m.flag === 3) s = 'O-O';
      else if (m.flag === 4) s = 'O-O-O';
      else {
        const t = Math.abs(m.p), L = ['', '', 'A', 'F', 'K', 'V', 'Ş'];
        s = L[t];
        if (t !== PAWN) {
          const same = (legal || this.moves()).filter(o => o.p === m.p && o.to === m.to && o.from !== m.from);
          if (same.length) {
            if (!same.some(o => (o.from & 7) === (m.from & 7))) s += sqName(m.from)[0];
            else if (!same.some(o => (o.from >> 4) === (m.from >> 4))) s += sqName(m.from)[1];
            else s += sqName(m.from);
          }
        }
        if (m.cap) s += (t === PAWN ? sqName(m.from)[0] : '') + 'x';
        s += sqName(m.to);
        if (m.promo) s += '=' + L[m.promo];
      }
      this.make(m);
      if (this.inCheck()) s += this.moves().length ? '+' : '#';
      this.unmake();
      return s;
    }
  }

  // ---------- Değerlendirme ----------
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const T = s => s.trim().split(/\s+/).map(Number);
  const PST = [null,
    T(`0 0 0 0 0 0 0 0  50 50 50 50 50 50 50 50  10 10 20 30 30 20 10 10  5 5 10 25 25 10 5 5
       0 0 0 20 20 0 0 0  5 -5 -10 0 0 -10 -5 5  5 10 10 -20 -20 10 10 5  0 0 0 0 0 0 0 0`),
    T(`-50 -40 -30 -30 -30 -30 -40 -50  -40 -20 0 0 0 0 -20 -40  -30 0 10 15 15 10 0 -30  -30 5 15 20 20 15 5 -30
       -30 0 15 20 20 15 0 -30  -30 5 10 15 15 10 5 -30  -40 -20 0 5 5 0 -20 -40  -50 -40 -30 -30 -30 -30 -40 -50`),
    T(`-20 -10 -10 -10 -10 -10 -10 -20  -10 0 0 0 0 0 0 -10  -10 0 5 10 10 5 0 -10  -10 5 5 10 10 5 5 -10
       -10 0 10 10 10 10 0 -10  -10 10 10 10 10 10 10 -10  -10 5 0 0 0 0 5 -10  -20 -10 -10 -10 -10 -10 -10 -20`),
    T(`0 0 0 0 0 0 0 0  5 10 10 10 10 10 10 5  -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5
       -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5  -5 0 0 0 0 0 0 -5  0 0 0 5 5 0 0 0`),
    T(`-20 -10 -10 -5 -5 -10 -10 -20  -10 0 0 0 0 0 0 -10  -10 0 5 5 5 5 0 -10  -5 0 5 5 5 5 0 -5
       0 0 5 5 5 5 0 -5  -10 5 5 5 5 5 0 -10  -10 0 5 0 0 0 0 -10  -20 -10 -10 -5 -5 -10 -10 -20`),
    T(`-30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30  -30 -40 -40 -50 -50 -40 -40 -30
       -20 -30 -30 -40 -40 -30 -30 -20  -10 -20 -20 -20 -20 -20 -20 -10  20 20 0 0 0 0 20 20  20 30 10 0 0 10 30 20`)];
  const KING_END = T(`-50 -40 -30 -20 -20 -30 -40 -50  -30 -20 -10 0 0 -10 -20 -30  -30 -10 20 30 30 20 -10 -30  -30 -10 30 40 40 30 -10 -30
    -30 -10 30 40 40 30 -10 -30  -30 -10 20 30 30 20 -10 -30  -30 -30 0 0 0 0 -30 -30  -50 -30 -30 -30 -30 -30 -30 -50`);
  const PASSED = [0, 10, 15, 25, 45, 75, 120, 0];

  function evaluate(g) {
    const b = g.b;
    let score = 0, phase = 0, wb = 0, bb = 0;
    const pawns = [[], []], rooks = [];
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (!p) continue;
      const c = p > 0 ? 1 : -1, t = p * c;
      const i = ((c > 0 ? s : s ^ 0x70) >> 4) * 8 + (s & 7);
      if (t !== KING) score += c * (VAL[t] + PST[t][i]);
      if (t === KNIGHT) phase += 1;
      else if (t === BISHOP) { phase += 1; c > 0 ? wb++ : bb++; }
      else if (t === ROOK) { phase += 2; rooks.push([c, s & 7]); }
      else if (t === QUEEN) phase += 4;
      else if (t === PAWN) pawns[c > 0 ? 0 : 1].push(s);
    }
    phase = Math.min(phase, 24);
    for (const [c, s] of [[1, g.kw], [-1, g.kb]]) {
      const i = ((c > 0 ? s : s ^ 0x70) >> 4) * 8 + (s & 7);
      score += c * Math.round((PST[KING][i] * phase + KING_END[i] * (24 - phase)) / 24);
    }
    for (let side = 0; side < 2; side++) {
      const c = side ? -1 : 1;
      for (const s of pawns[side]) {
        const f = s & 7, r = s >> 4;
        if (pawns[side].some(o => o !== s && (o & 7) === f)) score -= c * 8;
        if (!pawns[side].some(o => Math.abs((o & 7) - f) === 1)) score -= c * 10;
        if (!pawns[1 - side].some(o => Math.abs((o & 7) - f) <= 1 && (c > 0 ? (o >> 4) < r : (o >> 4) > r)))
          score += c * PASSED[c > 0 ? 7 - r : r];
      }
    }
    for (const [c, f] of rooks) {
      if (!pawns[c > 0 ? 0 : 1].some(o => (o & 7) === f)) score += c * (pawns[c > 0 ? 1 : 0].some(o => (o & 7) === f) ? 10 : 22);
    }
    if (wb > 1) score += 30;
    if (bb > 1) score -= 30;
    return score * g.turn + 10;
  }

  // ---------- Arama ----------
  const MATE = 100000, INF = 1000000;
  const TIMEOUT = {};

  class Searcher {
    constructor() { this.tt = new Map(); this.killers = []; this.deadline = Infinity; this.nodes = 0; }

    order(g, moves, best, ply) {
      const k = this.killers[ply] || [];
      for (const m of moves) {
        const id = m.from * 128 + m.to;
        m.s = id === best ? 1e7
          : m.cap ? 1e6 + VAL[Math.abs(m.cap)] * 10 - Math.abs(m.p)
          : m.promo === QUEEN ? 9e5
          : id === k[0] ? 8e5 : id === k[1] ? 7e5 : 0;
      }
      return moves.sort((a, b) => b.s - a.s);
    }

    tick() {
      if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) throw TIMEOUT;
    }

    quiet(g, alpha, beta, ply) {
      this.tick();
      const stand = evaluate(g);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (ply > 40) return alpha;
      const us = g.turn;
      for (const m of this.order(g, g.pseudo(true), -1, ply)) {
        if (!m.promo && stand + VAL[Math.abs(m.cap)] + 200 < alpha) continue;
        g.make(m);
        if (g.inCheck(us)) { g.unmake(); continue; }
        const v = -this.quiet(g, -beta, -alpha, ply + 1);
        g.unmake();
        if (v >= beta) return v;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }

    search(g, depth, alpha, beta, ply, allowNull) {
      if (g.half >= 100 || g.repetitions() > 1 || (g.half === 0 && g.insufficient())) return 0;
      const check = g.inCheck();
      if (check && ply < 30) depth++;
      if (depth <= 0) return this.quiet(g, alpha, beta, ply);
      this.tick();
      const key = g.h1, e = this.tt.get(key);
      let best = -1;
      if (e && e.h2 === g.h2) {
        best = e.move;
        if (e.depth >= depth) {
          let v = e.value;
          if (v > MATE - 1000) v -= ply; else if (v < -MATE + 1000) v += ply;
          if (e.flag === 0 || (e.flag === 1 && v >= beta) || (e.flag === 2 && v <= alpha)) return v;
        }
      }
      const us = g.turn;
      if (allowNull && !check && depth >= 3 && beta < MATE - 1000 && g.b.some((p, s) => !(s & 0x88) && p * us > PAWN && p * us < KING)) {
        g.make(null);
        const v = -this.search(g, depth - 3, -beta, -beta + 1, ply + 1, false);
        g.unmake();
        if (v >= beta) return beta;
      }
      const a0 = alpha;
      let value = -INF, bestId = -1, legal = 0;
      for (const m of this.order(g, g.pseudo(), best, ply)) {
        g.make(m);
        if (g.inCheck(us)) { g.unmake(); continue; }
        legal++;
        let v;
        if (legal === 1) v = -this.search(g, depth - 1, -beta, -alpha, ply + 1, true);
        else {
          const reduce = legal > 4 && depth >= 3 && !check && !m.cap && !m.promo && !g.inCheck() ? 1 : 0;
          v = -this.search(g, depth - 1 - reduce, -alpha - 1, -alpha, ply + 1, true);
          if (v > alpha && (reduce || v < beta)) v = -this.search(g, depth - 1, -beta, -alpha, ply + 1, true);
        }
        g.unmake();
        if (v > value) { value = v; bestId = m.from * 128 + m.to; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) {
          if (!m.cap) { const k = this.killers[ply] || []; this.killers[ply] = [bestId, k[0]]; }
          break;
        }
      }
      if (!legal) return check ? -MATE + ply : 0;
      let stored = value;
      if (stored > MATE - 1000) stored += ply; else if (stored < -MATE + 1000) stored -= ply;
      if (this.tt.size > 400000) this.tt.clear();
      this.tt.set(key, { h2: g.h2, depth, value: stored, move: bestId, flag: value <= a0 ? 2 : value >= beta ? 1 : 0 });
      return value;
    }

    // Yinelemeli derinleştirme. { move, score, depth }
    best(g, time, maxDepth = 30) {
      const base = g.stack.length;
      let moves = this.order(g, g.moves(), -1, 0);
      let result = { move: moves[0], score: 0, depth: 0 };
      const start = Date.now();
      try {
        for (let d = 1; d <= maxDepth; d++) {
          this.deadline = d <= 2 ? Infinity : start + time;
          let alpha = -INF, bm = null;
          for (const m of moves) {
            g.make(m);
            let v;
            if (!bm) v = -this.search(g, d - 1, -INF, INF, 1, true);
            else {
              v = -this.search(g, d - 1, -alpha - 1, -alpha, 1, true);
              if (v > alpha) v = -this.search(g, d - 1, -INF, -alpha, 1, true);
            }
            g.unmake();
            if (v > alpha) { alpha = v; bm = m; }
          }
          result = { move: bm, score: alpha, depth: d };
          moves = [bm, ...moves.filter(m => m !== bm)];
          if (Math.abs(alpha) > MATE - 1000 || Date.now() - start > time * 0.6) break;
        }
      } catch (err) {
        if (err !== TIMEOUT) throw err;
        while (g.stack.length > base) g.unmake();
      }
      this.deadline = Infinity;
      return result;
    }

    scoreMove(g, m, depth) {
      g.make(m);
      const v = -this.search(g, Math.max(depth - 1, 0), -INF, INF, 1, true);
      g.unmake();
      return v;
    }

    // En iyi devam yolu (gösterim için)
    line(g, first, max) {
      const out = [];
      let m = first, n = 0;
      while (m && n < max) {
        out.push(g.san(m));
        g.make(m); n++;
        const e = this.tt.get(g.h1);
        m = e && e.h2 === g.h2 && g.repetitions() < 2 ? g.moves().find(o => o.from * 128 + o.to === e.move) : null;
      }
      while (n--) g.unmake();
      return out;
    }
  }

  function replay(list) {
    const g = new Chess();
    for (const u of list) g.make(g.find(u));
    return g;
  }

  function chooseMove(g, level) {
    const s = new Searcher();
    if (level >= 3) return s.best(g, 2200).move;
    // Kolay ve orta: sığ arama + rastgelelik, böylece insan gibi kaçırır
    const depth = level === 1 ? 1 : 3, noise = level === 1 ? 170 : 35;
    let best = null, top = -INF;
    for (const m of g.moves()) {
      let v = s.scoreMove(g, m, depth);
      if (v < MATE - 1000) v += (Math.random() - 0.5) * noise;
      if (v > top) { top = v; best = m; }
    }
    return best;
  }

  function analyzePly(searcher, g, played, time) {
    const legal = g.moves();
    const best = searcher.best(g, time);
    const playedIsBest = uci(best.move) === uci(played);
    let playedScore = best.score;
    if (!playedIsBest) playedScore = searcher.scoreMove(g, played, best.depth);
    // Sığ aramada oynanan hamle daha iyi çıkarsa onu en iyi say
    const isBest = playedIsBest || playedScore >= best.score;
    const move = isBest ? played : best.move;
    return {
      bestUci: uci(move),
      bestSan: g.san(move, legal),
      line: searcher.line(g, move, 5),
      bestScore: isBest ? playedScore : best.score,
      playedScore,
      isBest,
      forced: legal.length === 1,
      turn: g.turn,
      depth: best.depth,
    };
  }

  // Sayfa da Worker da aynı işleyiciyi kullanır.
  let job = 0;
  function handle(msg, post) {
    const mine = ++job;
    if (msg.type === 'move') {
      const g = replay(msg.moves);
      post({ id: msg.id, uci: uci(chooseMove(g, msg.level)) });
    } else if (msg.type === 'analyze') {
      const g = new Chess(), s = new Searcher();
      let i = 0;
      const step = () => {
        if (mine !== job || i >= msg.moves.length) return;
        const m = g.find(msg.moves[i]);
        post({ id: msg.id, i, result: analyzePly(s, g, m, msg.time) });
        g.make(m); i++;
        setTimeout(step, 0);
      };
      step();
    }
  }

  root.Satranc = { Chess, Searcher, evaluate, uci, sqName, replay, handle, analyzePly, chooseMove, MATE, START };
  if (typeof window === 'undefined' && typeof root.postMessage === 'function') {
    root.onmessage = e => handle(e.data, d => root.postMessage(d));
  }
}
SatrancFactory(typeof self !== 'undefined' ? self : globalThis);
