/* 通用 CDP 调用：node cdp-call.js <wsUrl> <method> '<jsonParams>'
   例：node cdp-call.js ws://127.0.0.1:9333/devtools/browser/xxx Extensions.loadUnpacked '{"path":"C:\\x"}' */

const net = require('net');
const crypto = require('crypto');
const fs = require('fs');

const wsUrl = process.argv[2];
const method = process.argv[3];
const params = process.argv[4] ? JSON.parse(process.argv[4]) : {};
if (!wsUrl || !method) { console.error('用法: cdp-call.js <wsUrl> <method> <json>'); process.exit(2); }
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
  else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 0x80 | 126; h.writeUInt16BE(p.length, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
  const mask = crypto.randomBytes(4);
  const m = Buffer.alloc(p.length);
  for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i % 4];
  sock.write(Buffer.concat([h, mask, m]));
}

function call(m, p) {
  const n = ++id;
  return new Promise((res) => { waiting[n] = res; send(JSON.stringify({ id: n, method: m, params: p || {} })); });
}

sock.on('data', (c) => {
  buf = Buffer.concat([buf, c]);
  if (!ready) {
    const e = buf.indexOf('\r\n\r\n');
    if (e < 0) return;
    buf = buf.slice(e + 4);
    ready = true;
    (async () => {
      const r = await call(method, params);
      console.log(JSON.stringify(r));
      sock.end();
      process.exit(0);
    })();
    return;
  }
  while (buf.length >= 2) {
    let len = buf[1] & 0x7f, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
    if (buf.length < off + len) return;
    const data = buf.slice(off, off + len);
    buf = buf.slice(off + len);
    try {
      const m = JSON.parse(data.toString('utf8'));
      if (m.id && waiting[m.id]) { waiting[m.id](m.error ? { error: m.error } : m.result); delete waiting[m.id]; }
    } catch (e) { /* skip */ }
  }
});
setTimeout(() => { console.error('timeout'); process.exit(2); }, 20000);
