/* 极简 CDP 客户端（不装依赖）：连上 Chrome 调试口，抓报错、查 DOM、截图
   用法：node cdp-check.js <wsUrl> [shot.png] */

const net = require('net');
const crypto = require('crypto');
const fs = require('fs');

const wsUrl = process.argv[2];
const shotPath = process.argv[3] || '';
if (!wsUrl) { console.error('缺 wsUrl'); process.exit(2); }

const u = new URL(wsUrl);
const key = crypto.randomBytes(16).toString('base64');

const sock = net.connect(Number(u.port), u.hostname, () => {
  sock.write(
    'GET ' + u.pathname + ' HTTP/1.1\r\n' +
    'Host: ' + u.host + '\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n'
  );
});

let handshaked = false;
let buf = Buffer.alloc(0);
let waiters = [];
let nextId = 1;
const events = [];

function sendText(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, 0x80 | len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 0x80 | 127;
    header.writeUInt32BE(0, 2); header.writeUInt32BE(len, 6);
  }
  const mask = crypto.randomBytes(4);
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i % 4];
  sock.write(Buffer.concat([header, mask, masked]));
}

function request(method, params) {
  const id = nextId++;
  const msg = JSON.stringify({ id, method, params: params || {} });
  return new Promise((resolve, reject) => {
    waiters.push({ id, resolve, reject });
    sendText(msg);
    setTimeout(() => reject(new Error('timeout ' + method)), 12000);
  });
}

function parseFrames() {
  while (buf.length >= 2) {
    const b1 = buf[1];
    const masked = !!(b1 & 0x80);
    let len = b1 & 0x7f;
    let off = 2;
    if (len === 126) {
      if (buf.length < 4) return;
      len = buf.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (buf.length < 10) return;
      len = Number(buf.readBigUInt64BE(2)); off = 10;
    }
    const maskOff = off;
    if (masked) off += 4;
    if (buf.length < off + len) return;
    let data = buf.slice(off, off + len);
    if (masked) {
      const mask = buf.slice(maskOff, maskOff + 4);
      const out = Buffer.alloc(len);
      for (let i = 0; i < len; i++) out[i] = data[i] ^ mask[i % 4];
      data = out;
    }
    buf = buf.slice(off + len);
    if (b1 & 0x7f) { /* 分片不管，扩展不会发 */ }
    handle(JSON.parse(data.toString('utf8')));
  }
}

function handle(m) {
  if (m.id && waiters.length) {
    const idx = waiters.findIndex(w => w.id === m.id);
    if (idx >= 0) {
      const w = waiters.splice(idx, 1)[0];
      if (m.error) w.reject(new Error(JSON.stringify(m.error)));
      else w.resolve(m.result);
      return;
    }
  }
  events.push(m);
}

sock.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  if (!handshaked) {
    const end = buf.indexOf('\r\n\r\n');
    if (end < 0) return;
    const head = buf.slice(0, end).toString('utf8');
    buf = buf.slice(end + 4);
    if (!/101/.test(head)) { console.error('握手失败:\n' + head); process.exit(2); }
    handshaked = true;
    main();
    return;
  }
  parseFrames();
});

sock.on('error', (e) => { console.error('socket error', e.message); process.exit(2); });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  await request('Runtime.enable');
  await request('Log.enable');
  await request('Page.enable');
  await request('Page.reload', { ignoreCache: true });
  await sleep(7000);

  const expr = `(() => {
    const dock = document.getElementById('pickden-dock');
    const host = document.getElementById('pickden-badge-host');
    const cards = dock ? dock.querySelectorAll('.pd-card').length : 0;
    const badge = document.querySelector('.pd-badge-card');
    return JSON.stringify({
      url: location.href,
      dock: !!dock,
      dockHidden: dock ? getComputedStyle(dock).display === 'none' : null,
      cards,
      badge: !!badge,
      badgeSize: badge ? (badge.offsetWidth + 'x' + badge.offsetHeight) : null,
      skin: document.documentElement.className,
      width: innerWidth,
      errors: window.__pdErrors || []
    });
  })()`;

  const r = await request('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  console.log('DOM: ' + (r.result && r.result.value));
  await request('Runtime.evaluate', { expression: 'window.scrollTo(0,0)' });

  const bad = events.filter(e =>
    e.method === 'Runtime.exceptionThrown' ||
    (e.method === 'Log.entryAdded' && e.params && e.params.entry && e.params.entry.level === 'error') ||
    (e.method === 'Runtime.consoleAPICalled' && e.params && e.params.type === 'error')
  ).map(e => {
    if (e.method === 'Runtime.exceptionThrown') {
      const d = e.params.exceptionDetails || {};
      return 'exception: ' + (d.text || '') + ' ' + ((d.exception && d.exception.description) || '').slice(0, 400);
    }
    if (e.method === 'Log.entryAdded') {
      return 'log: ' + e.params.entry.text.slice(0, 400);
    }
    return 'console: ' + (e.params.args || []).map(a => a.value || a.description || '').join(' ').slice(0, 400);
  });
  console.log('ERRORS(' + bad.length + '):');
  bad.slice(0, 20).forEach(s => console.log('  ' + s));

  if (shotPath) {
    try {
      const s = await request('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(shotPath, Buffer.from(s.data, 'base64'));
      console.log('shot: ' + shotPath);
    } catch (e) { console.log('shot fail: ' + e.message); }
  }
  sock.end();
  process.exit(0);
}
