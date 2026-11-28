/* PickDen 猫窝 · 创意工坊运行时
 * 把 Plus 工坊里的「主题」与「沙盒插件」搬进本扩展：
 *   - 主题：CSS + htmlClass，纯样式
 *   - 插件：在 plus/sandbox.html 里执行，通过 postMessage 调受限 API
 * 配置存在 chrome.storage.local 的 pdWorkshop：{ themes: [], plugins: [] }
 */
(() => {
  'use strict';

  const KEY = 'pdWorkshop';
  const CH = 'pd-sb';
  const CATALOG_URL = 'plus/workshop.json';

  let catalog = { items: [] };
  let state = { themes: [], plugins: [] };
  let frame = null;
  const ready = new Set();
  let seq = 0;
  const waiting = new Map();

  const url = (p) => (chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL(p) : p);
  const byId = (id) => catalog.items.find((i) => i.id === id);

  /* ---------- 主题 ---------- */
  function applyThemes() {
    const root = document.documentElement;
    catalog.items
      .filter((i) => i.type === 'theme' && i.htmlClass)
      .forEach((i) => root.classList.remove(i.htmlClass));
    const tag = document.getElementById('pd-ws-theme');
    const active = state.themes.map(byId).filter((i) => i && i.type === 'theme');
    if (!active.length) {
      if (tag) tag.remove();
      root.style.removeProperty('--pd-ws-bg');
      return;
    }
    const top = active[active.length - 1];
    if (top.htmlClass) root.classList.add(top.htmlClass);
    if (top.bg) root.style.setProperty('--pd-ws-bg', top.bg, 'important');
    const el = tag || document.createElement('style');
    el.id = 'pd-ws-theme';
    (document.head || root).appendChild(el);
    Promise.all(
      active.map((t) =>
        fetch(url(t.css))
          .then((r) => (r.ok ? r.text() : ''))
          .catch(() => '')
      )
    ).then((parts) => {
      el.textContent =
        (top.bg ? `html{background:${top.bg} !important;background-attachment:fixed !important;background-size:cover !important;}` : '') +
        parts.filter(Boolean).join('\n');
    });
  }

  /* ---------- 沙盒 ---------- */
  function ensureFrame() {
    if (frame && frame.isConnected) return frame;
    frame = document.createElement('iframe');
    frame.src = url('plus/sandbox.html');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px;';
    document.documentElement.appendChild(frame);
    return frame;
  }

  function post(obj) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage(Object.assign({ ch: CH }, obj), '*');
  }

  function startPlugins() {
    ensureFrame();
    const plugins = state.plugins.map(byId).filter((i) => i && i.type === 'plugin');
    ready.clear();
    const boot = () => {
      plugins.forEach((p) => {
        fetch(url(p.file))
          .then((r) => (r.ok ? r.text() : ''))
          .then((code) => {
            if (code) post({ t: 'run', pid: p.id, code });
          })
          .catch(() => {});
      });
    };
    if (frame.dataset.booted === '1') boot();
    else {
      frame.addEventListener('load', () => {
        frame.dataset.booted = '1';
        boot();
      }, { once: true });
    }
  }

  function stopPlugins() {
    post({ t: 'stopAll' });
    document.querySelectorAll('[data-pd-ws-ui]').forEach((el) => el.remove());
  }

  /* ---------- 沙盒回调 ---------- */
  function reply(id, res, err) {
    post({ t: 'reply', id, res, err: err || null });
  }

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.ch !== CH) return;

    if (d.t === 'call') {
      const m = d.method;
      const p = d.params || {};
      try {
        if (m === 'fetch') {
          chrome.runtime.sendMessage({ type: 'pd:fetch', url: p.url, init: p.init }, (res) => {
            if (chrome.runtime.lastError) reply(d.id, null, chrome.runtime.lastError.message);
            else if (!res || !res.ok) reply(d.id, null, (res && res.error) || '网络请求失败');
            else reply(d.id, { ok: true, status: res.status, text: res.text }, null);
          });
          return;
        }
        if (m === 'storage.get') {
          const k = 'pdPlugin:' + p.pid + ':' + p.key;
          chrome.storage.local.get(k, (r) => reply(d.id, r[k] === undefined ? null : r[k], null));
          return;
        }
        if (m === 'storage.set') {
          const k = 'pdPlugin:' + p.pid + ':' + p.key;
          chrome.storage.local.set({ [k]: p.value }, () => reply(d.id, true, null));
          return;
        }
        if (m === 'storage.remove') {
          chrome.storage.local.remove('pdPlugin:' + p.pid + ':' + p.key, () => reply(d.id, true, null));
          return;
        }
        if (m === 'post.content') {
          const main = document.querySelector('article, .post-detail, main') || document.body;
          reply(d.id, { title: document.title, text: (main.innerText || '').slice(0, 20000), url: location.href }, null);
          return;
        }
        if (m === 'ui.button') {
          addPluginButton(p.pid, p.def);
          reply(d.id, true, null);
          return;
        }
        if (m === 'ui.card') {
          const cardId = showPluginCard(p.pid, p.card);
          reply(d.id, cardId, null);
          return;
        }
        if (m === 'ui.cardUpdate') {
          updatePluginCard(p.cardId || p.id, p.patch);
          reply(d.id, true, null);
          return;
        }
        reply(d.id, null, '未知方法：' + m);
      } catch (e) {
        reply(d.id, null, e && e.message ? e.message : String(e));
      }
      return;
    }

    if (d.t === 'log') {
      console.log('[PD 工坊插件 ' + d.pid + '] ' + d.text);
      return;
    }
    if (d.t === 'toast') {
      toast(d.text);
      return;
    }
    if (d.t === 'plugin-ready') {
      ready.add(d.pid);
      return;
    }
    if (d.t === 'plugin-failed') {
      toast('插件加载失败：' + d.pid + '（详见控制台）');
    }
  });

  /* ---------- 页面里的插件 UI ---------- */
  function injectStyle() {
    ensureStyle().textContent = `
      [data-pd-ws-ui]{position:fixed;z-index:2147482600;font:500 12.5px/1.4 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
      .pd-ws-btns{right:16px;bottom:96px;display:flex;flex-direction:column;gap:6px}
      .pd-ws-btn{display:flex;align-items:center;gap:5px;padding:7px 11px;border-radius:11px;border:1px solid rgba(255,255,255,.12);
        background:rgba(24,24,24,.82);backdrop-filter:blur(12px);color:#eee;cursor:pointer}
      .pd-ws-btn:hover{background:rgba(255,255,255,.12)}
      .pd-ws-card{right:16px;bottom:170px;width:340px;max-height:52vh;overflow:auto;padding:12px 14px;border-radius:14px;
        border:1px solid rgba(255,255,255,.12);background:rgba(18,18,18,.92);backdrop-filter:blur(14px);color:#eaeaea;
        box-shadow:0 12px 32px rgba(0,0,0,.4)}
      .pd-ws-card h4{margin:0 0 6px;font-size:13px}
      .pd-ws-card p{margin:0 0 6px;white-space:pre-wrap;font-weight:400;color:#cfcfcf}
      .pd-ws-card .pd-ws-x{position:absolute;top:8px;right:10px;cursor:pointer;color:#999;font-size:12px}
      .pd-ws-toast{right:16px;bottom:60px;padding:8px 12px;border-radius:10px;background:rgba(24,24,24,.92);
        border:1px solid rgba(255,255,255,.12);color:#eee;max-width:320px}
    `;
  }

  function ensureStyle() {
    let el = document.getElementById('pd-ws-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'pd-ws-style';
      (document.head || document.documentElement).appendChild(el);
    }
    return el;
  }

  function addPluginButton(pid, def) {
    injectStyle();
    let dock = document.querySelector('.pd-ws-btns[data-pd-ws-ui]');
    if (!dock) {
      dock = document.createElement('div');
      dock.className = 'pd-ws-btns';
      dock.setAttribute('data-pd-ws-ui', '1');
      document.documentElement.appendChild(dock);
    }
    const b = document.createElement('div');
    b.className = 'pd-ws-btn';
    b.dataset.pdPid = pid;
    b.dataset.pdKey = def.id;
    b.innerHTML = '<span>' + (def.icon || '✨') + '</span><span>' + (def.label || def.id) + '</span>';
    b.addEventListener('click', () => post({ t: 'event', pid, key: def.id, payload: null }));
    dock.appendChild(b);
  }

  function showPluginCard(pid, card) {
    injectStyle();
    const id = 'pd-ws-card-' + pid + '-' + ++seq;
    const el = document.createElement('div');
    el.className = 'pd-ws-card';
    el.id = id;
    el.setAttribute('data-pd-ws-ui', '1');
    const title = (card && (card.title || card.name)) || '插件';
    const body = (card && (card.body || card.text || card.content)) || '';
    el.innerHTML = '<span class="pd-ws-x">关闭</span><h4></h4><p></p>';
    el.querySelector('h4').textContent = title;
    el.querySelector('p').textContent = String(body);
    el.querySelector('.pd-ws-x').addEventListener('click', () => el.remove());
    document.documentElement.appendChild(el);
    return id;
  }

  function updatePluginCard(id, patch) {
    const el = typeof id === 'string' ? document.getElementById(id) : null;
    if (!el || !patch) return;
    if (patch.title) el.querySelector('h4').textContent = patch.title;
    if (patch.body || patch.text) el.querySelector('p').textContent = patch.body || patch.text;
  }

  function toast(text) {
    injectStyle();
    const el = document.createElement('div');
    el.className = 'pd-ws-toast';
    el.setAttribute('data-pd-ws-ui', '1');
    el.textContent = String(text || '');
    document.documentElement.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  /* ---------- 启动 ---------- */
  function applyAll() {
    applyThemes();
    stopPlugins();
    startPlugins();
  }

  fetch(url(CATALOG_URL))
    .then((r) => (r.ok ? r.json() : { items: [] }))
    .then((data) => {
      catalog = data && Array.isArray(data.items) ? data : { items: [] };
      chrome.storage.local.get(KEY, (res) => {
        const s = (res && res[KEY]) || {};
        state = { themes: s.themes || ['theme-mint'], plugins: s.plugins || [] };
        applyAll();
      });
    })
    .catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEY]) return;
    const s = changes[KEY].newValue || {};
    state = { themes: s.themes || [], plugins: s.plugins || [] };
    applyAll();
  });
})();
