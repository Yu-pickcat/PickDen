/* PickDen 猫窝 · Plus 增强层
 * 把原 PICKCAT Plus / Plus PRO 里最有用的几项搬到本扩展里：
 *   1. 全站自定义背景 + 智能明暗遮罩（Plus 2.x）
 *   2. 专属鼠标指针（Plus 内置 4 套）
 *   3. 隐藏站点装饰大猫（Plus）
 *   4. 创作快捷入口：Kitten4 / Kitten3 / BoxPlay / MOSS（Plus 2.6 的四个入口）
 *   5. 磨砂玻璃观感（Plus PRO 的材质方向）
 * 配置只存在 chrome.storage.local 的 pdPlus 里，全部开关默认关闭。
 */
(() => {
  'use strict';

  const KEY = 'pdPlus';
  const DEFAULTS = {
    bg: '',
    mask: true,
    cursor: 'default',
    hideCat: true,
    shortcuts: true,
    glass: true,
    theme: 'none'
  };

  let cfg = Object.assign({}, DEFAULTS);

  const url = (p) => (chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL(p) : p);

  const isDark = () => {
    try {
      const cs = getComputedStyle(document.documentElement).colorScheme;
      if (cs === 'dark') return true;
      if (cs === 'light') return false;
    } catch (e) {}
    const dt = document.documentElement.dataset.theme || document.body?.dataset?.theme || '';
    if (/dark/i.test(dt)) return true;
    if (/light/i.test(dt)) return false;
    return document.documentElement.classList.contains('dark');
  };

  const ensureStyle = (id) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }
    return el;
  };

  /* ---------- 1. 背景 + 遮罩 ---------- */
  function applyBackground() {
    const bg = String(cfg.bg || '').trim();
    const has = bg.length >= 5;
    const root = document.documentElement;
    if (!has) {
      ['background-image', 'background-size', 'background-position', 'background-attachment', 'background-repeat']
        .forEach((p) => root.style.removeProperty(p));
      const old = document.getElementById('pd-plus-bg');
      if (old) old.remove();
      return;
    }
    const isGrad = /^(repeating-)?(linear|radial|conic)-gradient\(/i.test(bg);
    const layer = isGrad ? bg : `url('${bg}')`;
    const maskColor = isDark() ? 'rgba(15,15,15,.85)' : 'rgba(255,255,255,.85)';
    const img = cfg.mask ? `linear-gradient(${maskColor}, ${maskColor}), ${layer}` : layer;
    root.style.setProperty('background-image', img, 'important');
    root.style.setProperty('background-size', 'cover', 'important');
    root.style.setProperty('background-position', 'center', 'important');
    root.style.setProperty('background-attachment', 'fixed', 'important');
    root.style.setProperty('background-repeat', 'no-repeat', 'important');
    ensureStyle('pd-plus-bg').textContent =
      'html, body { background-color: transparent !important; }' +
      'body > div[class*="bg"], .bg-canvas, [class*="backdrop"] { background-image: none !important; background-color: transparent !important; }';
  }

  /* ---------- 2. 指针 ---------- */
  function applyCursor() {
    const tag = document.getElementById('pd-plus-cursor');
    const cur = String(cfg.cursor || 'default');
    if (cur === 'default') {
      if (tag) tag.remove();
      return;
    }
    const src = url(`plus/cursors/${cur}.png`);
    ensureStyle('pd-plus-cursor').textContent =
      `html, body, div, span, p, h1, h2, h3, li, ul, ol, table, tr, td, th, main, header, footer, section, article, textarea, input, a, button, [role="button"], select, option, summary, img, canvas, svg, video { cursor: url('${src}'), auto !important; }` +
      `a, a *, button, button *, [role="button"], .cursor-pointer, select, option, summary, [onclick] { cursor: url('${src}'), pointer !important; }` +
      `input, textarea, [contenteditable="true"], p, span, .prose, .markdown-body { cursor: url('${src}'), text !important; }`;
  }

  /* ---------- 3. 藏猫 ---------- */
  function applyHideCat() {
    const tag = document.getElementById('pd-plus-hidecat');
    if (!cfg.hideCat) {
      if (tag) tag.remove();
      return;
    }
    ensureStyle('pd-plus-hidecat').textContent =
      'img[src*="home-decoration"], img[src*="search-decoration"], img[src*="post-composer-decoration"], img[src*="composer-decoration"] { display: none !important; }' +
      '[style*="home-decoration"], [style*="search-decoration"] { background-image: none !important; }';
  }

  /* ---------- 4. 创作快捷入口 ---------- */
  const SHORTCUTS = [
    { title: 'Kitten4', url: 'https://kitten4.codemao.cn/', icon: 'plus/icons/kitten4.png' },
    { title: 'Kitten3', url: 'https://kitten.codemao.cn/', icon: 'plus/icons/kitten3.png' },
    { title: 'BoxPlay', url: 'https://boxplay.dao3.fun/', icon: 'plus/icons/boxplay.png' },
    { title: 'MOSS', url: 'https://moss.pickcat.dao3.fun/', icon: 'plus/icons/moss.png' }
  ];

  function applyShortcuts() {
    const old = document.getElementById('pd-plus-dock');
    if (!cfg.shortcuts) {
      if (old) old.remove();
      return;
    }
    if (old) return;
    const dock = document.createElement('div');
    dock.id = 'pd-plus-dock';
    dock.innerHTML =
      '<div class="pd-dock-title">创作</div>' +
      SHORTCUTS.map((s) =>
        `<a class="pd-dock-item" href="${s.url}" target="_blank" rel="noopener noreferrer" title="${s.title}">` +
        `<img src="${url(s.icon)}" alt="${s.title}"><span>${s.title}</span></a>`
      ).join('');
    document.documentElement.appendChild(dock);
    ensureStyle('pd-plus-dock-css').textContent = `
      #pd-plus-dock{position:fixed;left:16px;bottom:14px;z-index:2147483000;display:flex;align-items:center;gap:2px;
        padding:6px 8px;border-radius:14px;background:rgba(20,20,20,.66);backdrop-filter:blur(14px);
        -webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.1);
        box-shadow:0 6px 20px rgba(0,0,0,.28);
        font:500 11px/1.2 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e8e8e8;
        opacity:.72;transition:opacity .18s ease}
      #pd-plus-dock:hover{opacity:1}
      #pd-plus-dock .pd-dock-title{color:#8f8f8f;letter-spacing:.12em;padding:0 4px;font-size:10.5px}
      #pd-plus-dock .pd-dock-item{display:flex;align-items:center;gap:4px;padding:4px 7px;border-radius:9px;
        text-decoration:none;color:#ddd;transition:background .15s ease}
      #pd-plus-dock .pd-dock-item:hover{background:rgba(255,255,255,.1)}
      #pd-plus-dock img{width:16px;height:16px;object-fit:contain}
      #pd-plus-dock .pd-dock-title, #pd-plus-dock span{display:none;font-size:10.5px;letter-spacing:.01em}
      #pd-plus-dock:hover .pd-dock-title, #pd-plus-dock:hover span{display:inline}
    `;
  }

  /* ---------- 5. 磨砂玻璃 ---------- */
  function applyGlass() {
    const tag = document.getElementById('pd-plus-glass');
    if (!cfg.glass) {
      if (tag) tag.remove();
      document.documentElement.removeAttribute('data-pd-glass');
      return;
    }
    document.documentElement.setAttribute('data-pd-glass', 'on');
    ensureStyle('pd-plus-glass').textContent = `
      html[data-pd-glass] [class*="card"], html[data-pd-glass] [class*="panel"],
      html[data-pd-glass] [class*="sidebar"], html[data-pd-glass] [class*="dropdown"],
      html[data-pd-glass] [class*="modal"] {
        background-color: color-mix(in srgb, var(--bg-card, #1b1b1b) 62%, transparent) !important;
        backdrop-filter: blur(16px) saturate(140%);
        -webkit-backdrop-filter: blur(16px) saturate(140%);
        border: 1px solid rgba(255,255,255,.10) !important;
      }
    `;
  }

  /* ---------- 6. 工坊主题（从 Pickcat Plus 工坊内置主题并进来） ---------- */
  const THEME_CLASS = { mint: 'pickcat-theme-mint', halloween: 'pickcat-theme-halloween' };

  function applyTheme() {
    Object.values(THEME_CLASS).forEach((c) => document.documentElement.classList.remove(c));
    const tag = document.getElementById('pd-plus-theme');
    const t = String(cfg.theme || 'none');
    if (!THEME_CLASS[t]) {
      if (tag) tag.remove();
      return;
    }
    document.documentElement.classList.add(THEME_CLASS[t]);
    const el = ensureStyle('pd-plus-theme');
    const cssUrl = url(`plus/themes/${t}.css`);
    fetch(cssUrl)
      .then((r) => (r.ok ? r.text() : ''))
      .then((text) => { if (text) el.textContent = text; })
      .catch(() => {});
  }

  function applyAll() {
    applyBackground();
    applyCursor();
    applyHideCat();
    applyShortcuts();
    applyGlass();
    applyTheme();
  }

  function load() {
    try {
      chrome.storage.local.get(KEY, (res) => {
        cfg = Object.assign({}, DEFAULTS, (res && res[KEY]) || {});
        applyAll();
      });
    } catch (e) {
      applyAll();
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) {
      cfg = Object.assign({}, DEFAULTS, changes[KEY].newValue || {});
      applyAll();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load, { once: true });
  } else {
    load();
  }
})();
