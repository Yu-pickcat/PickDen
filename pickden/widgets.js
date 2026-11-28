/* PickDen 猫窝 · 右侧小组件栏
   合并自：PickScribe 4.3.0 的「信息流右栏小组件」、Pickcat Plus PRO 的「组件抽屉 + 天气 / 木鱼」。
   做法上刻意不往站点 DOM 里塞节点：整栏挂在自己的 fixed 容器里，
   站点怎么重渲染都不会跟我们抢节点；关掉开关就把整栏摘掉，页面回到原样。 */

(function () {
  'use strict';
  if (window.__pickdenWidgetsLoaded) return;
  window.__pickdenWidgetsLoaded = true;

  var DOCK_ID = 'pickden-dock';
  var TAB_ID = 'pickden-dock-tab';
  var BOARD_KEY = 'pickdenBoard';
  var GEO_KEY = 'pickdenGeo';
  var UID_KEY = 'pickdenUid';
  var NOTE_KEY = 'pickdenNote';
  var TODO_KEY = 'pickdenTodo';
  var COUNT_KEY = 'pickdenCountdown';
  var FISH_KEY = 'pickdenWoodfish';

  var DEFAULT_IDS = ['weather', 'unread', 'feed', 'countdown', 'note', 'todo', 'woodfish', 'heatmap', 'mine', 'quick'];
  var DEFAULT_HIDDEN = [];

  var board = { ids: DEFAULT_IDS.slice(), hidden: DEFAULT_HIDDEN.slice(), cols: 2, collapsed: false };
  var settings = { widgetsOn: true, widgetCols: 2 };
  var uid = '';
  var dock = null;
  var grid = null;
  var tab = null;
  var cards = {};
  var timers = [];
  var mounted = false;
  var boardReady = false;

  /* ---------- 小工具 ---------- */

  function store(key, value) {
    var o = {};
    o[key] = value;
    return new Promise(function (r) { chrome.storage.local.set(o, r); });
  }

  function read(key, fallback) {
    return new Promise(function (r) {
      chrome.storage.local.get(key, function (got) { r(got && got[key] != null ? got[key] : fallback); });
    });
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

  /* ---------- 主题色：只换猫窝自己的强调色，站点配色不碰 ---------- */

  var ACCENTS = {
    red: '#fa322d',
    orange: '#f58220',
    cyan: '#0aa6a6',
    violet: '#7a5cff'
  };

  function rgba(hex, a) {
    var v = hex.replace('#', '');
    return 'rgba(' + parseInt(v.slice(0, 2), 16) + ', ' + parseInt(v.slice(2, 4), 16) + ', ' + parseInt(v.slice(4, 6), 16) + ', ' + a + ')';
  }

  function applyAccent(token) {
    var c = ACCENTS[token] || ACCENTS.red;
    var r = document.documentElement.style;
    r.setProperty('--pd-brand', c);
    r.setProperty('--pd-brand-soft', rgba(c, .10));
    r.setProperty('--pd-b-brand', c);
    r.setProperty('--pd-b-soft', rgba(c, .10));
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dayKey(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  /* 页面现在是亮底还是暗底：跟内容脚本判皮肤用的是同一套办法 */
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
    if (!dock) return;
    var want = 'light';
    try {
      var forced = localStorage.getItem('pd-theme');
      if (forced === 'light' || forced === 'dark') want = forced;
      else want = pageLight() ? 'light' : 'dark';
    } catch (e) { want = pageLight() ? 'light' : 'dark'; }
    dock.setAttribute('data-pd-theme', want);
  }

  /* ---------- 当前用户 ---------- */

  /* 站点没有 /api/v1/me 这种接口，就从页面里带 uuid 的链接认人：
   个人主页、账号菜单里的链接都是 /profile/<uuid>，认到一次就落盘，后面不用再猜。 */
  function sniffUid() {
    var rx = /\/profile\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
    var links = document.querySelectorAll('a[href*="/profile/"]');
    for (var i = 0; i < links.length; i++) {
      var m = String(links[i].getAttribute('href') || '').match(rx);
      if (m) return m[1];
    }
    var html = '';
    try { html = document.body ? document.body.innerHTML : ''; } catch (e) { html = ''; }
    var m2 = html.match(rx);
    return m2 ? m2[1] : '';
  }

  function ensureUid() {
    if (uid) return Promise.resolve(uid);
    return read(UID_KEY, '').then(function (cached) {
      if (cached) { uid = cached; return uid; }
      var got = sniffUid();
      if (got) {
        uid = got;
        store(UID_KEY, got);
      }
      return uid;
    });
  }

  /* ---------- 天气 ---------- */

  var WMO = [
    [0, '晴', '☀️'], [1, '大致晴', '🌤️'], [2, '局部多云', '⛅'], [3, '阴', '☁️'],
    [45, '有雾', '🌫️'], [48, '冻雾', '🌫️'],
    [51, '毛毛雨', '🌦️'], [53, '毛毛雨', '🌦️'], [55, '毛毛雨', '🌦️'],
    [56, '冻毛毛雨', '🌧️'], [57, '冻毛毛雨', '🌧️'],
    [61, '小雨', '🌧️'], [63, '中雨', '🌧️'], [65, '大雨', '🌧️'],
    [66, '冻雨', '🌧️'], [67, '冻雨', '🌧️'],
    [71, '小雪', '🌨️'], [73, '中雪', '🌨️'], [75, '大雪', '🌨️'], [77, '米雪', '🌨️'],
    [80, '阵雨', '🌦️'], [81, '阵雨', '🌦️'], [82, '强阵雨', '⛈️'],
    [85, '阵雪', '🌨️'], [86, '强阵雪', '🌨️'],
    [95, '雷阵雨', '⛈️'], [96, '雷阵雨伴冰雹', '⛈️'], [99, '雷阵雨伴冰雹', '⛈️']
  ];

  function wmo(code) {
    var c = Number(code);
    for (var i = 0; i < WMO.length; i++) if (WMO[i][0] === c) return { text: WMO[i][1], icon: WMO[i][2] };
    return { text: '天气 ' + c, icon: '🌡️' };
  }

  function buildWeather(card) {
    var body = el('div', 'pd-w-weather');
    var top = el('div', 'pd-w-row');
    var icon = el('span', 'pd-w-icon', '🌡️');
    var temp = el('span', 'pd-w-temp', '--°');
    top.appendChild(icon);
    top.appendChild(temp);
    var desc = el('div', 'pd-w-desc', '读取中…');
    var sub = el('div', 'pd-w-sub', '温州 · 湿度 --');
    var acts = el('div', 'pd-w-acts');
    var locate = el('button', 'pd-w-mini', '定位');
    locate.type = 'button';
    acts.appendChild(locate);
    body.appendChild(top);
    body.appendChild(desc);
    body.appendChild(sub);
    body.appendChild(acts);
    card.body.appendChild(body);

    function paintPlace(name) {
      read(GEO_KEY, null).then(function (geo) {
        sub.textContent = (name || (geo && geo.name) || '温州') + ' · 湿度 --';
      });
    }

    function load() {
      read(GEO_KEY, null).then(function (geo) {
        var lat = (geo && geo.lat) || 27.98;
        var lon = (geo && geo.lon) || 120.65;
        var name = (geo && geo.name) || '温州';
        var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon
          + '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m'
          + '&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=Asia%2FShanghai';
        return fetch(url, { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (j) {
          var cur = (j && j.current) || {};
          var daily = (j && j.daily) || {};
          var w = wmo(cur.weather_code);
          icon.textContent = w.icon;
          temp.textContent = Math.round(Number(cur.temperature_2m)) + '°';
          desc.textContent = w.text + ' · ' + Math.round(Number(daily.temperature_2m_min && daily.temperature_2m_min[0] || cur.temperature_2m))
            + '° ~ ' + Math.round(Number(daily.temperature_2m_max && daily.temperature_2m_max[0] || cur.temperature_2m)) + '°';
          sub.textContent = name + ' · 湿度 ' + Math.round(Number(cur.relative_humidity_2m) || 0) + '%';
          desc.classList.remove('pd-bad');
        }).catch(function () {
          desc.textContent = '天气读取失败，稍后再试';
          desc.classList.add('pd-bad');
        });
      });
    }

    locate.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!navigator.geolocation) {
        desc.textContent = '这个浏览器不给定位，先按温州算';
        return;
      }
      desc.textContent = '正在定位…';
      navigator.geolocation.getCurrentPosition(function (pos) {
        var geo = { lat: Number(pos.coords.latitude).toFixed(3), lon: Number(pos.coords.longitude).toFixed(3), name: '当前位置' };
        store(GEO_KEY, geo).then(load);
      }, function () {
        desc.textContent = '定位被拒，继续按温州算';
        setTimeout(load, 1800);
      }, { timeout: 8000, maximumAge: 600000 });
    });

    paintPlace(null);
    load();
    timers.push(setInterval(load, 20 * 60 * 1000));
  }

  /* ---------- 未读通知 ---------- */

  function buildUnread(card) {
    var body = el('div', 'pd-w-unread');
    var num = el('div', 'pd-w-big', '—');
    var cap = el('div', 'pd-w-cap', '条未读');
    var types = el('div', 'pd-w-types');
    body.appendChild(num);
    body.appendChild(cap);
    body.appendChild(types);
    card.body.appendChild(body);

    function load() {
      return api('/api/v1/notification-summary').then(function (j) {
        var n = Number(j && j.unreadCount) || 0;
        num.textContent = String(n);
        num.classList.toggle('pd-hot', n > 0);
        cap.textContent = n > 0 ? '条未读等你处理' : '全读完了，清净';
        var by = (j && j.unreadCountByType) || {};
        var names = { mention: '@我', reply: '回复', like: '赞', follow: '关注', system: '系统' };
        clear(types);
        Object.keys(names).forEach(function (k) {
          var v = Number(by[k]) || 0;
          if (v > 0) {
            var chip = el('span', 'pd-chip', names[k] + ' ' + v);
            types.appendChild(chip);
          }
        });
      }).catch(function () {
        num.textContent = '—';
        cap.textContent = '未登录时读不到未读';
      });
    }

    load();
    timers.push(setInterval(load, 60 * 1000));
  }

  /* ---------- 信息流速览 ---------- */

  function topicLink(t) {
    return t && t.id ? '/forum/post/' + t.id : '';
  }

  function buildFeed(card) {
    var body = el('div', 'pd-w-feed');
    var list = el('div', 'pd-w-list');
    body.appendChild(list);
    card.body.appendChild(body);

    function load() {
      return api('/api/v1/topics?limit=6').then(function (j) {
        var items = (j && (j.items || (j.data && j.data.items))) || [];
        clear(list);
        if (!items.length) {
          list.appendChild(el('div', 'pd-w-empty', '这会儿没读到新帖'));
          return;
        }
        items.slice(0, 4).forEach(function (t) {
          var a = el('a', 'pd-w-item');
          a.href = topicLink(t) || '/forum';
          var title = el('div', 'pd-w-item-t', String(t.title || '（无标题）'));
          var meta = el('div', 'pd-w-item-m', ((t.author && t.author.username) || '') + (t.tags && t.tags[0] ? ' · ' + t.tags[0].name : ''));
          a.appendChild(title);
          a.appendChild(meta);
          list.appendChild(a);
        });
      }).catch(function () {
        clear(list);
        list.appendChild(el('div', 'pd-w-empty', '信息流读取失败'));
      });
    }

    load();
    timers.push(setInterval(load, 5 * 60 * 1000));
  }

  /* ---------- 倒数日 ---------- */

  function buildCountdown(card) {
    var body = el('div', 'pd-w-count');
    var list = el('div', 'pd-w-list');
    var form = el('div', 'pd-w-form');
    var nameIn = el('input', 'pd-w-in');
    nameIn.type = 'text';
    nameIn.placeholder = '名称，比如 寒假';
    nameIn.maxLength = 18;
    var dateIn = el('input', 'pd-w-in');
    dateIn.type = 'date';
    var addBtn = el('button', 'pd-w-mini', '加');
    addBtn.type = 'button';
    form.appendChild(nameIn);
    form.appendChild(dateIn);
    form.appendChild(addBtn);
    body.appendChild(list);
    body.appendChild(form);
    card.body.appendChild(body);

    function render(items) {
      clear(list);
      if (!items.length) {
        list.appendChild(el('div', 'pd-w-empty', '还没有倒数日，下面加一个'));
        return;
      }
      var today = new Date();
      today.setHours(0, 0, 0, 0);
      items.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).forEach(function (it, idx) {
        var d = new Date(String(it.date) + 'T00:00:00');
        var days = Math.round((d - today) / 86400000);
        var row = el('div', 'pd-w-item pd-w-keep');
        var txt = el('div', 'pd-w-item-t', String(it.name || '倒数日'));
        var left = el('div', 'pd-w-item-m');
        if (isNaN(days)) left.textContent = '日期没填对';
        else if (days > 0) left.textContent = '还有 ' + days + ' 天 · ' + it.date;
        else if (days === 0) left.textContent = '就是今天 · ' + it.date;
        else left.textContent = '已经过了 ' + (-days) + ' 天 · ' + it.date;
        var del = el('button', 'pd-w-del', '×');
        del.type = 'button';
        del.title = '删掉';
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          items.splice(idx, 1);
          store(COUNT_KEY, items).then(function () { render(items); });
        });
        row.appendChild(txt);
        row.appendChild(left);
        row.appendChild(del);
        list.appendChild(row);
      });
    }

    function add() {
      var name = String(nameIn.value || '').trim();
      var date = String(dateIn.value || '').trim();
      if (!name || !date) {
        nameIn.focus();
        return;
      }
      read(COUNT_KEY, []).then(function (items) {
        var next = (Array.isArray(items) ? items : []).concat([{ name: name, date: date }]).slice(-6);
        store(COUNT_KEY, next).then(function () {
          nameIn.value = '';
          dateIn.value = '';
          render(next);
        });
      });
    }

    addBtn.addEventListener('click', add);
    nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });

    read(COUNT_KEY, []).then(function (items) { render(Array.isArray(items) ? items : []); });
  }

  /* ---------- 便签 ---------- */

  function buildNote(card) {
    var body = el('div', 'pd-w-note');
    var ta = el('textarea', 'pd-w-ta');
    ta.placeholder = '随手记一句，自动保存…';
    ta.rows = 4;
    body.appendChild(ta);
    card.body.appendChild(body);

    read(NOTE_KEY, '').then(function (v) { ta.value = typeof v === 'string' ? v : ''; });

    var t = 0;
    ta.addEventListener('input', function () {
      window.clearTimeout(t);
      t = window.setTimeout(function () { store(NOTE_KEY, ta.value); }, 500);
    });
  }

  /* ---------- 待办 ---------- */

  function buildTodo(card) {
    var body = el('div', 'pd-w-todo');
    var list = el('div', 'pd-w-list');
    var form = el('div', 'pd-w-form');
    var input = el('input', 'pd-w-in pd-w-in-wide');
    input.type = 'text';
    input.placeholder = '要做的事，回车添加';
    input.maxLength = 40;
    form.appendChild(input);
    body.appendChild(list);
    body.appendChild(form);
    card.body.appendChild(body);

    var items = [];

    function save() { store(TODO_KEY, items); }

    function render() {
      clear(list);
      if (!items.length) {
        list.appendChild(el('div', 'pd-w-empty', '今天还没排事'));
        return;
      }
      items.forEach(function (it, idx) {
        var row = el('div', 'pd-w-todo-row' + (it.done ? ' pd-done' : ''));
        var box = el('button', 'pd-w-box', it.done ? '✓' : '');
        box.type = 'button';
        box.addEventListener('click', function (e) {
          e.stopPropagation();
          it.done = !it.done;
          save();
          render();
        });
        var txt = el('div', 'pd-w-item-t', it.text);
        var del = el('button', 'pd-w-del', '×');
        del.type = 'button';
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          items.splice(idx, 1);
          save();
          render();
        });
        row.appendChild(box);
        row.appendChild(txt);
        row.appendChild(del);
        list.appendChild(row);
      });
    }

    function add() {
      var text = String(input.value || '').trim();
      if (!text) return;
      items.push({ text: text, done: false });
      input.value = '';
      save();
      render();
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); add(); }
    });

    read(TODO_KEY, []).then(function (got) {
      items = Array.isArray(got) ? got : [];
      render();
    });
  }

  /* ---------- 木鱼 ---------- */

  var audioCtx = null;

  function tok(freq) {
    try {
      if (!audioCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var t = audioCtx.currentTime;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq || 420, t);
      osc.frequency.exponentialRampToValueAtTime((freq || 420) * 0.55, t + 0.09);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    } catch (e) { /* 没声也不影响功能 */ }
  }

  function buildWoodfish(card) {
    var body = el('div', 'pd-w-fish');
    var pad = el('button', 'pd-w-fish-btn', '木鱼');
    pad.type = 'button';
    var num = el('div', 'pd-w-big pd-w-fish-num', '0');
    var cap = el('div', 'pd-w-cap', '今天敲了 0 下');
    body.appendChild(pad);
    body.appendChild(num);
    body.appendChild(cap);
    card.body.appendChild(body);

    var state = { day: '', count: 0, total: 0 };

    function paint() {
      num.textContent = String(state.count);
      cap.textContent = '今天敲了 ' + state.count + ' 下 · 累计 ' + state.total;
    }

    read(FISH_KEY, null).then(function (got) {
      if (got && typeof got === 'object') {
        state.count = Number(got.count) || 0;
        state.total = Number(got.total) || 0;
        state.day = String(got.day || '');
      }
      var today = dayKey(new Date());
      if (state.day !== today) {
        state.day = today;
        state.count = 0;
      }
      paint();
    });

    pad.addEventListener('click', function (e) {
      e.stopPropagation();
      var today = dayKey(new Date());
      if (state.day !== today) {
        state.day = today;
        state.count = 0;
      }
      state.count += 1;
      state.total += 1;
      paint();
      tok(400 + Math.min(120, state.count));
      pad.classList.remove('pd-hit');
      void pad.offsetWidth;
      pad.classList.add('pd-hit');
      store(FISH_KEY, state);
    });
  }

  /* ---------- 我的数据 ---------- */

  function buildMine(card) {
    var body = el('div', 'pd-w-mine');
    var head = el('div', 'pd-w-mine-head');
    var name = el('div', 'pd-w-mine-name', '我的数据');
    var lv = el('div', 'pd-w-mine-lv', '');
    head.appendChild(name);
    head.appendChild(lv);
    var grid = el('div', 'pd-w-mine-grid');
    body.appendChild(head);
    body.appendChild(grid);
    card.body.appendChild(body);

    var fields = [['topics', '主题'], ['replies', '回复'], ['followers', '粉丝'], ['following', '关注']];

    function cell(k, label) {
      var c = el('div', 'pd-w-mine-cell');
      var v = el('div', 'pd-w-mine-v', '—');
      var l = el('div', 'pd-w-mine-l', label);
      c.appendChild(v);
      c.appendChild(l);
      grid.appendChild(c);
      return { v: v, key: k };
    }

    var cells = fields.map(function (f) { return cell(f[0], f[1]); });

    function load() {
      return ensureUid().then(function (id) {
        if (!id) {
          name.textContent = '还没认出你是谁';
          lv.textContent = '打开个人主页一次即可';
          return null;
        }
        return api('/api/v1/users/' + id).then(function (j) {
          name.textContent = (j && j.username) || '我的数据';
          var level = (j && j.level && (j.level.current || j.level.level)) || 0;
          lv.textContent = level ? 'Lv.' + level : '';
          var stats = (j && j.stats) || {};
          cells.forEach(function (c) {
            var n = Number(stats[c.key]);
            c.v.textContent = isNaN(n) ? '—' : String(n);
          });
          return j;
        });
      }).catch(function () {
        name.textContent = '数据读取失败';
      });
    }

    load();
    timers.push(setInterval(load, 10 * 60 * 1000));
  }

  /* ---------- 发帖热力图 ---------- */

  function topicDate(t) {
    var raw = t && (t.createdAt || t.created_at || t.publishTime || t.publishedAt || t.date);
    var d = raw ? new Date(raw) : null;
    return d && !isNaN(d.getTime()) ? d : null;
  }

  function buildHeatmap(card) {
    var body = el('div', 'pd-w-heat');
    var gridEl = el('div', 'pd-w-heat-grid');
    var foot = el('div', 'pd-w-cap', '最近 12 周 · 每格一天');
    body.appendChild(gridEl);
    body.appendChild(foot);
    card.body.appendChild(body);

    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var start = new Date(today);
    start.setDate(start.getDate() - (12 * 7 - 1));
    /* 对齐到周一，格子按周排 */
    var offset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - offset);

    var cells = [];
    var dayMap = {};
    for (var d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      var k = dayKey(d);
      dayMap[k] = 0;
      cells.push({ key: k, node: null });
    }

    cells.forEach(function (c) {
      var n = el('div', 'pd-w-heat-cell');
      n.title = c.key;
      n.setAttribute('data-lv', '0');
      gridEl.appendChild(n);
      c.node = n;
    });

    function paint() {
      var max = 1;
      Object.keys(dayMap).forEach(function (k) { if (dayMap[k] > max) max = dayMap[k]; });
      cells.forEach(function (c) {
        var v = dayMap[c.key] || 0;
        var lv = v === 0 ? '0' : (max <= 1 ? '4' : String(Math.min(4, Math.ceil(v / max * 4))));
        c.node.setAttribute('data-lv', lv);
        c.node.title = c.key + ' · ' + v + ' 帖';
      });
      var total = 0;
      Object.keys(dayMap).forEach(function (k) { total += dayMap[k]; });
      foot.textContent = '最近 12 周 · 共 ' + total + ' 帖';
    }

    function load() {
      return ensureUid().then(function (id) {
        if (!id) { foot.textContent = '打开一次个人主页，就能读到你的发帖记录'; return; }
        return api('/api/v1/users/' + id + '/topics?limit=100').then(function (j) {
          var items = (j && (j.items || (j.data && j.data.items))) || [];
          items.forEach(function (t) {
            var dd = topicDate(t);
            if (!dd) return;
            var k = dayKey(dd);
            if (k in dayMap) dayMap[k] += 1;
          });
          paint();
        });
      }).catch(function () {
        foot.textContent = '发帖记录读取失败';
      });
    }

    paint();
    load();
    timers.push(setInterval(load, 15 * 60 * 1000));
  }

  /* ---------- 快捷入口 ---------- */

  function buildQuick(card) {
    var body = el('div', 'pd-w-quick');
    card.body.appendChild(body);

    function link(href, text) {
      var a = el('a', 'pd-w-quick-link', text);
      a.href = href;
      return a;
    }

    body.appendChild(link('/forum', '论坛'));
    body.appendChild(link('/works', '作品'));
    body.appendChild(link('/', '首页'));
    ensureUid().then(function (id) {
      if (!id) return;
      body.appendChild(link('/profile/' + id, '我的主页'));
    });
  }

  /* ---------- 组件登记 ---------- */

  var WIDGETS = {
    weather: { name: '天气', hint: '温州起步，可按定位改', size: 'half', build: buildWeather },
    unread: { name: '未读通知', hint: '每分钟读一次', size: 'half', build: buildUnread },
    feed: { name: '信息流速览', hint: '最近 4 条', size: 'half', build: buildFeed },
    countdown: { name: '倒数日', hint: '最多 6 个', size: 'half', build: buildCountdown },
    note: { name: '便签', hint: '自动保存', size: 'half', build: buildNote },
    todo: { name: '待办', hint: '回车添加', size: 'half', build: buildTodo },
    woodfish: { name: '木鱼', hint: '点一下算一下', size: 'half', build: buildWoodfish },
    heatmap: { name: '发帖热力图', hint: '最近 12 周', size: 'full', build: buildHeatmap },
    mine: { name: '我的数据', hint: '主题 / 回复 / 粉丝', size: 'half', build: buildMine },
    quick: { name: '快捷入口', hint: '常去的地方', size: 'half', build: buildQuick }
  };

  /* ---------- 骨架 ---------- */

  function buildCard(id) {
    var meta = WIDGETS[id];
    if (!meta) return null;
    var card = el('div', 'pd-card pd-' + meta.size);
    card.setAttribute('data-id', id);
    card.setAttribute('draggable', 'true');

    var head = el('div', 'pd-card-head');
    var grip = el('span', 'pd-grip', '⋮⋮');
    grip.title = '按住拖动排序';
    var title = el('span', 'pd-card-title', meta.name);
    var hint = el('span', 'pd-card-hint', meta.hint);
    var close = el('button', 'pd-card-x', '×');
    close.type = 'button';
    close.title = '先收起来';
    head.appendChild(grip);
    head.appendChild(title);
    head.appendChild(hint);
    head.appendChild(close);

    var body = el('div', 'pd-card-body');
    card.appendChild(head);
    card.appendChild(body);

    close.addEventListener('click', function (e) {
      e.stopPropagation();
      hideWidget(id);
    });

    var wrap = { el: card, body: body };
    try {
      meta.build(wrap);
    } catch (e) {
      body.appendChild(el('div', 'pd-w-empty', '这个组件没起来：' + String((e && e.message) || e)));
    }
    cards[id] = wrap;
    return card;
  }

  function renderGrid() {
    if (!grid) return;
    clear(grid);
    grid.setAttribute('data-cols', String(board.cols === 1 ? 1 : 2));
    var shown = board.ids.filter(function (id) { return WIDGETS[id] && board.hidden.indexOf(id) < 0; });
    if (!shown.length) {
      grid.appendChild(el('div', 'pd-w-empty', '组件都被收起来了，点右上角「恢复默认」'));
    }
    shown.forEach(function (id) {
      var card = buildCard(id);
      if (card) grid.appendChild(card);
    });
    bindDrag();
  }

  function hideWidget(id) {
    if (board.hidden.indexOf(id) < 0) board.hidden.push(id);
    saveBoard();
    renderGrid();
  }

  function bindDrag() {
    if (!grid) return;
    var dragging = null;

    Array.prototype.forEach.call(grid.querySelectorAll('.pd-card'), function (card) {
      card.addEventListener('dragstart', function (e) {
        dragging = card;
        card.classList.add('pd-dragging');
        try {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', card.getAttribute('data-id') || '');
        } catch (err) { /* 某些浏览器不给 setData，不影响排序 */ }
      });
      card.addEventListener('dragend', function () {
        card.classList.remove('pd-dragging');
        dragging = null;
        var ids = Array.prototype.map.call(grid.querySelectorAll('.pd-card'), function (n) {
          return n.getAttribute('data-id');
        });
        if (ids.length) {
          board.ids = ids;
          saveBoard();
        }
      });
      card.addEventListener('dragover', function (e) {
        if (!dragging || dragging === card) return;
        e.preventDefault();
        var r = card.getBoundingClientRect();
        var after = (e.clientY - r.top) > r.height / 2;
        if (after) card.parentNode.insertBefore(dragging, card.nextSibling);
        else card.parentNode.insertBefore(dragging, card);
      });
    });
  }

  function buildShell() {
    if (dock) return;
    dock = el('div', 'pd-dock');
    dock.id = DOCK_ID;

    var head = el('div', 'pd-head');
    var dot = el('span', 'pd-head-dot', '');
    var title = el('div', 'pd-head-title', '猫窝 · 小组件');
    var acts = el('div', 'pd-head-acts');

    var colsBtn = el('button', 'pd-head-btn', '');
    colsBtn.type = 'button';
    colsBtn.title = '一列 / 两列';

    var resetBtn = el('button', 'pd-head-btn', '恢复默认');
    resetBtn.type = 'button';

    var foldBtn = el('button', 'pd-head-btn pd-head-fold', '收起');
    foldBtn.type = 'button';

    acts.appendChild(colsBtn);
    acts.appendChild(resetBtn);
    acts.appendChild(foldBtn);
    head.appendChild(dot);
    head.appendChild(title);
    head.appendChild(acts);
    dock.appendChild(head);

    grid = el('div', 'pd-grid');
    dock.appendChild(grid);
    document.body.appendChild(dock);

    tab = el('button', 'pd-tab', '小组件');
    tab.id = TAB_ID;
    tab.type = 'button';
    document.body.appendChild(tab);

    colsBtn.addEventListener('click', function () {
      board.cols = board.cols === 1 ? 2 : 1;
      colsBtn.textContent = board.cols === 1 ? '一列' : '两列';
      saveBoard();
      renderGrid();
    });
    resetBtn.addEventListener('click', function () {
      board.ids = DEFAULT_IDS.slice();
      board.hidden = DEFAULT_HIDDEN.slice();
      board.cols = Number(settings.widgetCols) === 1 ? 1 : 2;
      colsBtn.textContent = board.cols === 1 ? '一列' : '两列';
      saveBoard();
      renderGrid();
    });
    foldBtn.addEventListener('click', function () { setCollapsed(true); });
    tab.addEventListener('click', function () { setCollapsed(false); });

    colsBtn.textContent = board.cols === 1 ? '一列' : '两列';
    mounted = true;
  }

  function setCollapsed(v) {
    board.collapsed = !!v;
    if (!dock) return;
    dock.classList.toggle('pd-collapsed', board.collapsed);
    if (tab) tab.classList.toggle('pd-show', board.collapsed);
    saveBoard();
  }

  function saveBoard() { store(BOARD_KEY, board); }

  function applyVisibility() {
    if (!dock) return;
    var narrow = window.innerWidth < 1024;
    var on = settings.widgetsOn !== false && !narrow;
    dock.classList.toggle('pd-hidden', !on);
    if (tab) tab.classList.toggle('pd-off', !on || narrow);
    if (on) paintTheme();
  }

  function mount() {
    buildShell();
    renderGrid();
    setCollapsed(board.collapsed);
    applyVisibility();
    paintTheme();
    window.addEventListener('resize', applyVisibility, false);
    /* 站点切主题时，我们的面板也跟着亮暗 */
    try {
      new MutationObserver(paintTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    } catch (e) { /* 观察不到就靠下面的定时器 */ }
    timers.push(setInterval(paintTheme, 5000));
  }

  function unmount() {
    timers.forEach(function (t) { window.clearInterval(t); });
    timers = [];
    if (dock && dock.parentNode) dock.parentNode.removeChild(dock);
    if (tab && tab.parentNode) tab.parentNode.removeChild(tab);
    dock = null;
    tab = null;
    grid = null;
    cards = {};
    mounted = false;
  }

  /* ---------- 启动 ---------- */

  function boot() {
    Promise.all([read('settings', null), read(BOARD_KEY, null)]).then(function (got) {
      var s = (got[0] && typeof got[0] === 'object') ? got[0] : {};
      settings = {
        widgetsOn: s.widgetsOn !== false,
        widgetCols: Number(s.widgetCols) === 1 ? 1 : 2,
        accent: s.accent || 'red'
      };
      applyAccent(settings.accent);

      var saved = got[1];
      if (saved && typeof saved === 'object') {
        var ids = Array.isArray(saved.ids) ? saved.ids.filter(function (id) { return !!WIDGETS[id]; }) : [];
        if (ids.length) board.ids = ids.concat(DEFAULT_IDS.filter(function (id) { return ids.indexOf(id) < 0; }));
        board.hidden = Array.isArray(saved.hidden) ? saved.hidden : [];
        board.cols = saved.cols === 1 ? 1 : 2;
        board.collapsed = !!saved.collapsed;
      } else {
        board.cols = settings.widgetCols;
      }
      boardReady = true;
      if (settings.widgetsOn) mount();
    });

    chrome.storage.onChanged.addListener(function (ch) {
      if (ch.settings && ch.settings.newValue) {
        var s = ch.settings.newValue;
        var wasOn = settings.widgetsOn;
        settings.widgetsOn = s.widgetsOn !== false;
        settings.widgetCols = Number(s.widgetCols) === 1 ? 1 : 2;
        if (s.accent && s.accent !== settings.accent) {
          settings.accent = s.accent;
          applyAccent(s.accent);
        }
        if (!settings.widgetsOn && wasOn) unmount();
        else if (settings.widgetsOn && !mounted && boardReady) mount();
        else applyVisibility();
      }
    });

    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (msg && msg.type === 'PD_TOGGLE_DOCK') {
        if (!settings.widgetsOn) {
          sendResponse({ ok: false, reason: '设置页里把小组件总开关关掉了' });
          return false;
        }
        if (!mounted) mount();
        setCollapsed(!board.collapsed);
        sendResponse({ ok: true, collapsed: board.collapsed });
        return false;
      }
      if (msg && msg.type === 'PD_SET_COLS') {
        board.cols = Number(msg.cols) === 1 ? 1 : 2;
        saveBoard();
        if (mounted) renderGrid();
        sendResponse({ ok: true });
        return false;
      }
      if (msg && msg.type === 'PD_SET_ACCENT') {
        settings.accent = msg.accent || 'red';
        applyAccent(settings.accent);
        sendResponse({ ok: true });
        return false;
      }
      if (msg && msg.type === 'PD_RESET_BOARD') {
        board.ids = DEFAULT_IDS.slice();
        board.hidden = DEFAULT_HIDDEN.slice();
        board.cols = settings.widgetCols;
        saveBoard();
        if (mounted) renderGrid();
        sendResponse({ ok: true });
        return false;
      }
      return false;
    });
  }

  /* 站点是 SPA，换页后 body 可能被整段重建，dock 掉了就补回来 */
  setInterval(function () {
    if (!mounted || !dock) return;
    if (!document.body.contains(dock)) {
      mounted = false;
      dock = null;
      tab = null;
      grid = null;
      cards = {};
      if (settings.widgetsOn) mount();
    }
  }, 4000);

  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot, { once: true });
})();
