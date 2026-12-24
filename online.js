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

  let client = null, timer = null, current = null;

  function connectTo(url) {
    return new Promise((resolve, reject) => {
      const u = new URL(url), login = u.username ? { username: u.username, password: u.password } : {};
      u.username = u.password = '';
      const c = window.mqtt.connect(u.href, { ...login, connectTimeout: 7000, reconnectPeriod: 2000, keepalive: 30, clean: true, clientId: 'satranc-' + random(10) });
      const fail = () => { clearTimeout(t); c.end(true); reject(new Error('bağlanılamadı')); };
      const t = setTimeout(fail, 8000);
      c.once('connect', () => { clearTimeout(t); resolve(c); });
    });
  }

  function leave() {
    clearInterval(timer);
    if (client) client.end(true);
    client = null; current = null;
  }

  // Kod: ilk karakter hangi aktarıcıda olduğunu söyler.
  // Hepsi aynı anda denenir, ilk bağlanan kullanılır.
  async function newCode() {
    const tries = BROKERS.map(async (url, i) => { (await connectTo(url)).end(true); return i; });
    try {
      const i = await Promise.any(tries);
      return String(i + 1) + random(5);
    } catch (e) {
      throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
    }
  }

  // handlers: message(msg), status(bağlıMı), beat() -> gönderilecek nesne
  async function join(code, handlers) {
    leave();
    const url = BROKERS[+code[0] - 1];
    if (!url || code.length !== 6) throw new Error('Kod 6 karakter olmalı.');
    const token = current = {};
    const c = await connectTo(url);
    if (token !== current) { c.end(true); return; }
    client = c;
    const send = () => {
      if (client === c && c.connected) c.publish(topic(code), JSON.stringify(handlers.beat()), { qos: 1 });
    };
    c.on('message', (t, payload) => {
      if (client !== c || payload.length > 20000) return;
      let msg;
      try { msg = JSON.parse(payload.toString()); } catch (e) { return; }
      if (msg && msg.v === 1) handlers.message(msg);
    });
    c.on('connect', () => { c.subscribe(topic(code), { qos: 1 }, send); handlers.status(true); });
    c.on('close', () => handlers.status(false));
    c.subscribe(topic(code), { qos: 1 }, send);
    handlers.status(true);
    timer = setInterval(send, 2500);
    Online.send = send;
  }

  const Online = { newCode, join, leave, send() { }, id: () => random(8), get active() { return !!client; } };
  window.Online = Online;
})();
