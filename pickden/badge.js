/* PickDen 猫窝 · 会甩脱手的工牌
   合并自：PickScribe 4.3.0 的「工牌：能甩出去，能响，还能挂小鱼干」、Pickcat Plus PRO 的「工牌背面切主题」。
   物理是自己算的单摆：绳子挂在上边，拖慢了松手会摆回去；甩过 1500px/s 就脱手飞出去，
   带重力、空气阻力、撞墙反弹，停下后角落浮出「挂回」，拖回圈里绳子重新接上。 */

(function () {
  'use strict';
  if (window.__pickdenBadgeLoaded) return;
  window.__pickdenBadgeLoaded = true;

  var HOST_ID = 'pickden-badge-host';
  var STATE_KEY = 'pickdenBadge';
  var UID_KEY = 'pickdenUid';

  var settings = { badgeOn: true, badgeSound: false };
  var host = null;
  var wrap = null;
  var card = null;
  var rope = null;
  var backBtn = null;
  var statsEl = null;
  var streakEl = null;
  var hideBtn = null;

  var ANCHOR_X = 26;
  /* 绳子从顶栏下沿开始挂，不去压站点 logo；ANCHOR_Y 是挂点高度 */
  var ANCHOR_Y = 72;
  var ROPE_VIS = 36;
  var ROPE_LEN = 96;
  var THROW_SPEED = 1500;

  /* 单摆状态 */
  var theta = 0.06;
  var omega = 0;
  var raf = 0;
  var lastT = 0;
  var mode = 'swing'; /* swing | drag | fly | parked */

  /* 甩飞状态 */
  var fx = 0;
  var fy = 0;
  var vx = 0;
  var vy = 0;

  var drag = null;
  var samples = [];
  var lastWind = 0;
  var audioCtx = null;
  var unread = 0;
  var streak = 0;

  function read(key) {
    return new Promise(function (r) { chrome.storage.local.get(key, function (g) { r(g && g[key]); }); });
  }

  function store(key, v) {
    var o = {};
    o[key] = v;
    return new Promise(function (r) { chrome.storage.local.set(o, r); });
  }

  function api(path) {
    return fetch(path, {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function dayKey(d) {
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  /* ---------- 主题 ---------- */

  function pageLight() {
    var cands = [document.body, document.documentElement];
    for (var i = 0; i < cands.length; i++) {
      if (!cands[i]) continue;
      var m = String(getComputedStyle(cands[i]).backgroundColor).match(/[\d.]+/g);
      if (!m || m.length < 3) continue;
      var a = m.length > 3 ? Number(m[3]) : 1;
      if (a <= 0.02) continue;
      var lum = (0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2])) / 255;
      return lum > 0.55;
    }
    return !document.documentElement.classList.contains('dark');
  }

  function paintTheme() {
    if (!host) return;
    var want = '';
    try { want = localStorage.getItem('pd-theme') || ''; } catch (e) { want = ''; }
    if (want !== 'light' && want !== 'dark') want = pageLight() ? 'light' : 'dark';
    host.setAttribute('data-pd-theme', want);
  }

  /* ---------- 甩动风声：WebAudio 现场合成，不塞音频文件 ---------- */

  function wind() {
    if (!settings.badgeSound) return;
    var now = Date.now();
    if (now - lastWind < 220) return;
    lastWind = now;
    try {
      if (!audioCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var t = audioCtx.currentTime;
      var len = 0.16;
      var buf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * len), audioCtx.sampleRate);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < ch.length; i++) {
        var k = 1 - i / ch.length;
        ch[i] = (Math.random() * 2 - 1) * k * k * 0.5;
      }
      var src = audioCtx.createBufferSource();
      var bp = audioCtx.createBiquadFilter();
      var gain = audioCtx.createGain();
      src.buffer = buf;
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 0.7;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(audioCtx.destination);
      src.start(t);
    } catch (e) { /* 没声不影响功能 */ }
  }

  /* ---------- 物理 ---------- */

  function renderSwing() {
    if (!wrap) return;
    wrap.style.transform = 'rotate(' + (theta * 57.2958).toFixed(3) + 'deg)';
    wrap.style.left = ANCHOR_X + 'px';
    wrap.style.top = ANCHOR_Y + 'px';
    wrap.style.position = 'fixed';
    wrap.style.width = '';
  }

  function tick(now) {
    raf = window.requestAnimationFrame(tick);
    if (!lastT) lastT = now;
    var dt = Math.min(0.032, (now - lastT) / 1000);
    lastT = now;
    if (dt <= 0) return;

    if (mode === 'swing') {
      /* 单摆：θ'' = -(g/L)·sinθ - 阻尼·ω */
      var g = 620;
      var damping = 0.9;
      omega += (-(g / ROPE_LEN) * Math.sin(theta) - damping * omega) * dt;
      theta += omega * dt;
      if (Math.abs(omega) > 18) wind();
      renderSwing();
    } else if (mode === 'fly') {
      vy += 900 * dt;
      vx *= (1 - 0.45 * dt);
      vy *= (1 - 0.05 * dt);
      fx += vx * dt;
      fy += vy * dt;
      var w = window.innerWidth;
      var h = window.innerHeight;
      var cw = card ? card.offsetWidth : 132;
      var chh = card ? card.offsetHeight : 180;
      if (fx < 8) { fx = 8; vx = Math.abs(vx) * 0.55; }
      if (fx + cw > w - 8) { fx = w - 8 - cw; vx = -Math.abs(vx) * 0.55; }
      if (fy < 4) { fy = 4; vy = Math.abs(vy) * 0.5; }
      if (fy + chh > h - 6) {
        fy = h - 6 - chh;
        vy = -Math.abs(vy) * 0.5;
        vx *= 0.9;
        if (Math.abs(vy) < 40 && Math.abs(vx) < 40) {
          mode = 'parked';
          showBack();
        }
      }
      if (wrap) {
        wrap.style.left = '0px';
        wrap.style.top = '0px';
        wrap.style.transform = 'translate3d(' + fx.toFixed(1) + 'px,' + fy.toFixed(1) + 'px,0) rotate(' + (fx % 24 - 12).toFixed(1) + 'deg)';
      }
    }
  }

  function startRaf() {
    if (raf) return;
    lastT = 0;
    raf = window.requestAnimationFrame(tick);
  }

  /* ---------- 拖拽 / 甩出 ---------- */

  function onDown(e) {
    if (mode === 'parked' || mode === 'fly') return;
    if (e.button != null && e.button !== 0) return;
    drag = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      ox: 0,
      oy: 0,
      rect: card ? card.getBoundingClientRect() : null
    };
    samples = [{ t: Date.now(), x: e.clientX, y: e.clientY }];
    mode = 'drag';
    omega = 0;
    if (card) card.classList.add('pd-badge-grab');
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    try { card.setPointerCapture(e.pointerId); } catch (err) { /* 拿不到也能拖 */ }
  }

  function onMove(e) {
    if (!drag) return;
    var dx = e.clientX - drag.x;
    var dy = e.clientY - drag.y;
    if (!drag.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) drag.moved = true;
    if (!drag.moved) return;
    samples.push({ t: Date.now(), x: e.clientX, y: e.clientY });
    if (samples.length > 6) samples.shift();
    if (wrap) {
      var baseY = ANCHOR_Y + ROPE_VIS;
      wrap.style.left = (ANCHOR_X + dx - 66) + 'px';
      wrap.style.top = (baseY + dy - 10) + 'px';
      wrap.style.transform = 'rotate(' + Math.max(-46, Math.min(46, dx / 7)).toFixed(1) + 'deg)';
    }
    e.preventDefault();
  }

  function speedOf() {
    if (samples.length < 2) return 0;
    var a = samples[samples.length - 2];
    var b = samples[samples.length - 1];
    var dt = (b.t - a.t) / 1000;
    if (dt <= 0) return 0;
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy) / dt;
  }

  function onUp(e) {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    if (card) card.classList.remove('pd-badge-grab');
    if (!drag) return;
    var moved = drag.moved;
    var dx = e.clientX - drag.x;
    var speed = speedOf();
    drag = null;
    if (!moved) {
      mode = 'swing';
      theta = 0.06;
      omega = 0;
      renderSwing();
      return;
    }
    if (speed >= THROW_SPEED && wrap) {
      mode = 'fly';
      var r = card ? card.getBoundingClientRect() : { left: 0, top: 0 };
      fx = r.left - dx * 0.02;
      fy = r.top;
      vx = (e.clientX - (samples[0] ? samples[0].x : e.clientX)) * 2.2;
      vy = -Math.abs(speed) * 0.12;
      if (!isFinite(fx)) fx = 20;
      if (!isFinite(fy)) fy = 120;
      if (!isFinite(vx)) vx = 0;
      if (!isFinite(vy)) vy = -80;
      wrap.style.transform = 'translate3d(' + fx + 'px,' + fy + 'px,0)';
      if (rope) rope.style.display = 'none';
      wind();
      return;
    }
    /* 慢放：摆回原位，摆两下就停 */
    mode = 'swing';
    theta = Math.max(-0.7, Math.min(0.7, dx / 200));
    omega = -Math.sign(theta) * 0.6;
    renderSwing();
  }

  /* ---------- 挂回 ---------- */

  function showBack() {
    if (!backBtn) return;
    backBtn.classList.add('pd-show');
  }

  function rehang() {
    mode = 'swing';
    theta = 0.06;
    omega = 0;
    fx = 0;
    fy = 0;
    vx = 0;
    vy = 0;
    if (rope) rope.style.display = '';
    if (backBtn) backBtn.classList.remove('pd-show');
    renderSwing();
  }

  /* ---------- 数据 ---------- */

  function paintStats() {
    if (statsEl) {
      statsEl.textContent = unread > 0 ? String(unread) : '0';
      statsEl.classList.toggle('pd-badge-hot', unread > 0);
    }
    if (streakEl) {
      streakEl.textContent = streak >= 7 ? '连签 ' + streak + ' 天' : '连签 ' + streak + ' 天 / 7';
      var fish = host ? host.querySelector('.pd-fish') : null;
      if (fish) fish.classList.toggle('pd-fish-on', streak >= 7);
    }
  }

  function loadUnread() {
    return api('/api/v1/notification-summary').then(function (j) {
      unread = Number(j && j.unreadCount) || 0;
      paintStats();
    }).catch(function () { /* 未登录就保持原样 */ });
  }

  function loadStreak() {
    return read(UID_KEY).then(function (cached) {
      var uid = sniffUid() || cached || '';
      if (!uid) return;
      if (uid !== cached) store(UID_KEY, uid);
      return api('/api/v1/users/' + uid + '/topics?limit=100').then(function (j) {
        var items = (j && (j.items || (j.data && j.data.items))) || [];
        var days = {};
        items.forEach(function (t) {
          var raw = t && (t.createdAt || t.created_at || t.publishTime || t.publishedAt || t.date);
          var d = raw ? new Date(raw) : null;
          if (d && !isNaN(d.getTime())) days[dayKey(d)] = 1;
        });
        var n = 0;
        var cur = new Date();
        cur.setHours(0, 0, 0, 0);
        /* 今天还没发不算断签：先看今天，没有就从昨天开始数 */
        if (!days[dayKey(cur)]) cur.setDate(cur.getDate() - 1);
        while (days[dayKey(cur)]) {
          n += 1;
          cur.setDate(cur.getDate() - 1);
          if (n > 400) break;
        }
        streak = n;
        paintStats();
      });
    }).catch(function () { /* 读不到就不挂小鱼干 */ });
  }

  function sniffUid() {
    var rx = /\/profile\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
    var links = document.querySelectorAll('a[href*="/profile/"]');
    for (var i = 0; i < links.length; i++) {
      var m = String(links[i].getAttribute('href') || '').match(rx);
      if (m) return m[1];
    }
    return '';
  }

  /* ---------- 骨架 ---------- */

  function buildCard() {
    card = el('div', 'pd-badge-card');
    card.setAttribute('data-face', 'front');

    var front = el('div', 'pd-badge-face pd-badge-front');

    var top = el('div', 'pd-badge-top');
    var brand = el('div', 'pd-badge-brand', 'PickDen');
    var close = el('button', 'pd-badge-x', '×');
    close.type = 'button';
    close.title = '先收起来';
    top.appendChild(brand);
    top.appendChild(close);
    front.appendChild(top);

    var name = el('div', 'pd-badge-name', '猫窝');
    front.appendChild(name);

    var big = el('div', 'pd-badge-num', '0');
    statsEl = big;
    front.appendChild(big);
    front.appendChild(el('div', 'pd-badge-cap', '条未读'));

    streakEl = el('div', 'pd-badge-streak', '连签 0 天 / 7');
    front.appendChild(streakEl);

    var flip = el('button', 'pd-badge-flip', '翻面');
    flip.type = 'button';
    front.appendChild(flip);

    var back = el('div', 'pd-badge-face pd-badge-back');
    back.appendChild(el('div', 'pd-badge-back-title', '只换工牌这一块'));
    var btns = el('div', 'pd-badge-theme');
    [['light', '亮色'], ['dark', '暗色'], ['', '跟随系统']].forEach(function (pair) {
      var b = el('button', 'pd-badge-tbtn', pair[1]);
      b.type = 'button';
      b.setAttribute('data-v', pair[0]);
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        try {
          if (pair[0]) localStorage.setItem('pd-theme', pair[0]);
          else localStorage.removeItem('pd-theme');
        } catch (err) { /* 存不了就只在这次生效 */ }
        paintTheme();
      });
      btns.appendChild(b);
    });
    back.appendChild(btns);
    var backTip = el('div', 'pd-badge-back-tip', '主题只作用于猫窝自己的面板，不改站点配色');
    back.appendChild(backTip);
    var flipBack = el('button', 'pd-badge-flip', '翻回去');
    flipBack.type = 'button';
    back.appendChild(flipBack);

    card.appendChild(front);
    card.appendChild(back);

    flip.addEventListener('click', function (e) {
      e.stopPropagation();
      card.setAttribute('data-face', 'back');
    });
    flipBack.addEventListener('click', function (e) {
      e.stopPropagation();
      card.setAttribute('data-face', 'front');
    });
    close.addEventListener('click', function (e) {
      e.stopPropagation();
      if (host) host.classList.add('pd-badge-off');
    });

    card.addEventListener('pointerdown', onDown);
    return card;
  }

  function build() {
    if (host) return;
    host = el('div', 'pd-badge-host');
    host.id = HOST_ID;

    wrap = el('div', 'pd-badge-wrap');
    rope = el('div', 'pd-badge-rope');
    var fish = el('span', 'pd-fish', '🐟');
    rope.appendChild(fish);
    var knot = el('span', 'pd-badge-knot', '');
    rope.appendChild(knot);
    wrap.appendChild(rope);
    wrap.appendChild(buildCard());

    backBtn = el('button', 'pd-badge-rehang', '挂回');
    backBtn.type = 'button';
    backBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      rehang();
    });

    host.appendChild(wrap);
    host.appendChild(backBtn);
    document.body.appendChild(host);

    paintTheme();
    renderSwing();
    startRaf();
    loadUnread();
    loadStreak();
    window.setInterval(loadUnread, 60 * 1000);
    window.setInterval(loadStreak, 10 * 60 * 1000);
  }

  function destroy() {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
    wrap = null;
    card = null;
    rope = null;
  }

  function apply() {
    if (!host) return;
    host.classList.toggle('pd-badge-off', settings.badgeOn === false);
  }

  function boot() {
    read('settings').then(function (s) {
      s = (s && typeof s === 'object') ? s : {};
      settings.badgeOn = s.badgeOn !== false;
      settings.badgeSound = !!s.badgeSound;
      build();
      apply();
    });

    chrome.storage.onChanged.addListener(function (ch) {
      if (!ch.settings || !ch.settings.newValue) return;
      var s = ch.settings.newValue;
      settings.badgeOn = s.badgeOn !== false;
      settings.badgeSound = !!s.badgeSound;
      apply();
    });
  }

  /* 站点换页重建 body 时把挂件补回来 */
  window.setInterval(function () {
    if (!host) return;
    if (!document.body.contains(host) && settings.badgeOn !== false) {
      destroy();
      build();
      apply();
    }
    paintTheme();
  }, 5000);

  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot, { once: true });
})();
