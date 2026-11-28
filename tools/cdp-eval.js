/* 在指定 CDP target 上跑一段表达式：node cdp-eval.js <wsUrl> "<expr>"
   复用 cdp-check 的握手逻辑，简化版，不重载页面。 */

const net = require('net');
const crypto = require('crypto');

const wsUrl = process.argv[2];
const expr = process.argv[3] || '1+1';
if (!wsUrl) { console.error('缺 wsUrl'); process.exit(2); }
const u = new URL(wsUrl);
const sock = net.connect(Number(u.port), u.hostname, () => {
  sock.write('GET ' + u.pathname + ' HTTP/1.1\r\nHost: ' + u.host +
    '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' +
    crypto.randomBytes(16).toString('base64') + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
});

let buf = Buffer.alloc(0), ready = false, id = 0;
const waiting = {};

function send(str) {
  const p = Buffer.from(str, 'utf8');
  let h;
  if (p.length < 126) h = Buffer.from([0x81, 0x80 | p.length]);
  else { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 0x80 | 126; h.writeUInt16BE(p.length, 2); }
  const mask = crypto.randomBytes(4);
  const m = Buffer.alloc(p.length);
  for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i % 4];
  sock.write(Buffer.concat([h, mask, m]));
}

function call(method, params) {
  const n = ++id;
  return new Promise((res) => {
    waiting[n] = res;
    send(JSON.stringify({ id: n, method, params: params || {} }));
  });
}

sock.on('data', (c) => {
  buf = Buffer.concat([buf, c]);
  if (!ready) {
    const e = buf.indexOf('\r\n\r\n');
    if (e < 0) return;
    buf = buf.slice(e + 4);
    ready = true;
    (async () => {
      await call('Runtime.enable');
      const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) { console.log('EXCEPTION: ' + JSON.stringify(r.exceptionDetails).slice(0, 900)); sock.end(); process.exit(0); }
      console.log(JSON.stringify(r.result && r.result.value));
      sock.end();
      process.exit(0);
    })();
    return;
  }
  while (buf.length >= 2) {
    let len = buf[1] & 0x7f, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    if (buf.length < off + len) return;
    const data = buf.slice(off, off + len);
    buf = buf.slice(off + len);
    try {
      const m = JSON.parse(data.toString('utf8'));
      if (m.id && waiting[m.id]) { waiting[m.id](m.result); delete waiting[m.id]; }
    } catch (e) { /* 忽略非 JSON 帧 */ }
  }
});
setTimeout(() => { console.error('timeout'); process.exit(2); }, 15000);
