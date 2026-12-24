// İki cihaz arasında maç (uygulama, telefon tarayıcısı, bilgisayar): ücretsiz, herkese açık MQTT aktarıcıları üzerinden.
// Her iki taraf birkaç saniyede bir maçın tamamını yollar; bağlantı kopsa da geri gelince eşitlenir.
(() => {
  const BROKERS = window.SATRANC_BROKERS || [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://public:public@public.cloud.shiftr.io', // 443: okul / iş yeri ağlarında da açık olur
  ];
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => ABC[x % ABC.length]).join('');
  const topic = code => 'satranc-oyunu/v1/' + code;

  const options = url => {
    const u = new URL(url), login = u.username ? { username: u.username, password: u.password } : {};
    u.username = u.password = '';
    return [u.href, { ...login, connectTimeout: 7000, reconnectPeriod: 0, keepalive: 20, clean: true, clientId: 'satranc-' + random(10) }];
  };

  // Sunucu ayakta mı? (oda kurarken)
  function probe(url) {
    return new Promise((resolve, reject) => {
      const c = window.mqtt.connect(...options(url));
      const done = ok => { clearTimeout(t); c.end(true); ok ? resolve() : reject(new Error('bağlanılamadı')); };
      const t = setTimeout(done, 8000, false);
      c.once('connect', () => done(true));
      c.on('error', () => { });
    });
  }

  // Kodun ilk karakteri, ulaşılabilen bir aktarıcıyı gösterir (eski sürümler yalnızca ona bağlanır).
  async function newCode() {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const i = await Promise.any(BROKERS.map((url, k) => probe(url).then(() => k)));
        return String(i + 1) + random(5);
      } catch (e) { /* bir kez daha dene */ }
    }
    throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
  }

  let room = null; // { code, handlers, links, timer, seen, stamp }

  // Bir aktarıcıya giden, kopunca kendini yenileyen bağlantı
  class Link {
    constructor(url, r) { this.url = url; this.r = r; this.fails = 0; this.open(); }
    open() {
      this.shut();
      const c = this.c = window.mqtt.connect(...options(this.url));
      c.on('error', () => { });
      c.on('connect', () => {
        if (this.c !== c) return;
        const base = topic(this.r.code);
        c.subscribe([base, base + '/host', base + '/guest'], { qos: 1 }, err => {
          if (this.c !== c || err) return;
          this.up = true; this.fails = 0; this.kept = '';
          changed(this.r); send();
        });
      });
      c.on('message', (t, payload) => {
        if (this.c !== c) return;
        this.waiting = 0; // kendi mesajımızın geri gelmesi bile hattın canlı olduğunu gösterir
        receive(this.r, payload);
      });
      c.on('close', () => { if (this.c === c) this.retry(); });
    }
    retry() {
      this.shut();
      this.timer = setTimeout(() => this.open(), Math.min(15000, 1000 * 2 ** this.fails++));
    }
    shut() {
      clearTimeout(this.timer);
      const c = this.c, was = this.up;
      this.c = null; this.up = false; this.waiting = 0;
      if (c) c.end(true);
      if (was) changed(this.r);
    }
    // Son durum aktarıcıda da saklanır: ekranı kapalı olan oyuncu dönünce hemen alır
    keep(role, key, text) {
      if (!this.up || this.kept === key) return;
      this.kept = key;
      this.c.publish(topic(this.r.code) + '/' + role, text, { qos: 1, retain: true });
    }
    publish(text) {
      if (!this.up) return;
      this.c.publish(topic(this.r.code), text, { qos: 0 });
      if (!this.waiting) this.waiting = Date.now();
    }
    // limit ms içinde yanıt gelmediyse hat ölü sayılır
    check(limit) { if (this.up && this.waiting && Date.now() - this.waiting > limit) { this.fails = 0; this.open(); } }
  }

  function changed(r) { if (room === r) r.handlers.status(r.links.some(l => l.up)); }

  function receive(r, payload) {
    if (room !== r || payload.length > 20000) return;
    let msg;
    try { msg = JSON.parse(payload.toString()); } catch (e) { return; }
    if (!msg || msg.v !== 1) return;
    // Aynı mesaj birkaç aktarıcıdan gelir: yalnızca daha yenisi işlenir
    if (typeof msg.t === 'number') {
      const stamp = msg.kept ? msg.t - 0.5 : msg.t;
      if (r.seen[msg.from] >= stamp) return;
      r.seen[msg.from] = stamp;
    }
    r.handlers.message(msg);
  }

  function send() {
    if (!room) return;
    room.stamp = Math.max(Date.now(), room.stamp + 1);
    const state = room.handlers.beat(), key = JSON.stringify({ ...state, away: 0 });
    const text = JSON.stringify({ ...state, t: room.stamp }), kept = JSON.stringify({ ...state, t: room.stamp, kept: true });
    room.links.forEach(l => { l.keep(state.role, key, kept); l.publish(text); });
  }

  // forget: saklanan son durumu da sil (karşı taraf zaten gördüyse)
  function leave(forget) {
    if (!room) return;
    const r = room, role = forget && r.handlers.beat().role;
    room = null;
    clearInterval(r.timer);
    r.links.forEach(l => {
      const c = l.up && forget ? l.c : null;
      if (c) { l.c = null; c.publish(topic(r.code) + '/' + role, '', { qos: 1, retain: true }, () => c.end()); }
      l.shut();
    });
  }

  // handlers: message(msg), status(en az bir hat açık mı), beat() -> gönderilecek nesne
  // Bütün aktarıcılara birden bağlanılır; ortak tek bir aktarıcı bile maçı sürdürür.
  function join(code, handlers) {
    leave();
    const r = room = { code, handlers, links: [], seen: {}, stamp: 0 };
    r.links = BROKERS.map(url => new Link(url, r));
    r.timer = setInterval(() => { r.links.forEach(l => l.check(8000)); send(); }, 2500);
  }

  // Ekrana dönünce ya da ağ değişince beklemeden yokla
  function wake() {
    if (!room) return;
    const r = room;
    r.links.forEach(l => { if (!l.up) { l.fails = 0; l.open(); } l.waiting = 0; });
    send();
    setTimeout(() => { if (room === r) r.links.forEach(l => l.check(2000)); }, 2500);
  }
  addEventListener('online', wake);
  addEventListener('pageshow', e => { if (e.persisted) wake(); });
  document.addEventListener('visibilitychange', () => document.hidden ? send() : wake());

  window.Online = { newCode, join, leave, send, id: () => random(8), get active() { return !!room; } };
})();
