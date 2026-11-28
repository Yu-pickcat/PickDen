/* 增强层设置 · 并入底座设置页（原 Plus / PRO 功能 + 工坊主题） */
const KEY = 'pdPlus';
const DEFAULTS = { bg: '', mask: true, cursor: 'default', hideCat: true, shortcuts: true, glass: true, theme: 'none' };
const CURSORS = [
  ['default', '默认（站点原样）'],
  ['style1', '指针 · 款式一'],
  ['style2', '指针 · 款式二'],
  ['style3', '指针 · 款式三'],
  ['style6', '指针 · 款式四']
];
const THEMES = [
  ['none', '跟随站点（不用主题）'],
  ['mint', '薄荷海（工坊）'],
  ['halloween', '万圣夜（工坊）']
];

const $ = (id) => document.getElementById(id);
let cfg = Object.assign({}, DEFAULTS);

function paint() {
  $('boostBg').value = cfg.bg || '';
  $('boostMask').checked = !!cfg.mask;
  $('boostGlass').checked = !!cfg.glass;
  $('boostHideCat').checked = !!cfg.hideCat;
  $('boostShortcuts').checked = !!cfg.shortcuts;
  $('boostCursor').value = cfg.cursor || 'default';
  $('boostTheme').value = cfg.theme || 'none';
  const on = [
    cfg.bg && '背景',
    cfg.glass && '玻璃',
    cfg.shortcuts && '入口',
    cfg.hideCat && '藏猫',
    cfg.cursor !== 'default' && '指针',
    cfg.theme !== 'none' && '主题'
  ].filter(Boolean);
  $('boostBgNote').textContent = on.length ? '当前已开启：' + on.join(' · ') : '留空即恢复站点原样。';
}

function save(patch) {
  cfg = Object.assign({}, cfg, patch);
  chrome.storage.local.set({ [KEY]: cfg }, paint);
}

function fill(id, list) {
  const sel = $(id);
  list.forEach((pair) => {
    const o = document.createElement('option');
    o.value = pair[0];
    o.textContent = pair[1];
    sel.appendChild(o);
  });
}

function init() {
  fill('boostCursor', CURSORS);
  fill('boostTheme', THEMES);

  chrome.storage.local.get(KEY, (res) => {
    cfg = Object.assign({}, DEFAULTS, (res && res[KEY]) || {});
    paint();
  });

  $('boostBgSave').addEventListener('click', () => save({ bg: $('boostBg').value.trim() }));
  $('boostBgClear').addEventListener('click', () => {
    $('boostBg').value = '';
    save({ bg: '' });
  });
  $('boostMask').addEventListener('change', (e) => save({ mask: e.target.checked }));
  $('boostGlass').addEventListener('change', (e) => save({ glass: e.target.checked }));
  $('boostHideCat').addEventListener('change', (e) => save({ hideCat: e.target.checked }));
  $('boostShortcuts').addEventListener('change', (e) => save({ shortcuts: e.target.checked }));
  $('boostCursor').addEventListener('change', (e) => save({ cursor: e.target.value }));
  $('boostTheme').addEventListener('change', (e) => save({ theme: e.target.value }));
}

init();

/* ============================ 创意工坊 ============================ */
const WS_KEY = 'pdWorkshop';
let wsState = { themes: [], plugins: [] };

function wsSave(patch) {
  wsState = Object.assign({}, wsState, patch);
  chrome.storage.local.set({ [WS_KEY]: wsState }, () => {
    const on = [...wsState.themes, ...wsState.plugins];
    chrome.storage.local.get(WS_KEY, (r) => {
      const s = (r && r[WS_KEY]) || {};
      $('wsNote').textContent = (s.themes || []).length + (s.plugins || []).length
        ? '已启用 ' + (s.themes || []).concat(s.plugins || []).length + ' 项；刷新站点页面生效。'
        : '还没启用任何一项。';
    });
  });
}

function wsRender(items) {
  const box = $('wsList');
  box.innerHTML = '';
  items.forEach((it) => {
    const row = document.createElement('label');
    row.className = 'field switch-row';
    const span = document.createElement('span');
    span.textContent = it.name + '  ·  ' + (it.type === 'theme' ? '主题' : '插件');
    if (it.desc) {
      const small = document.createElement('span');
      small.className = 'note';
      small.style.display = 'block';
      small.style.fontWeight = '400';
      small.textContent = it.desc;
      span.appendChild(small);
    }
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.id = it.id;
    cb.dataset.type = it.type;
    cb.checked = (it.type === 'theme' ? wsState.themes : wsState.plugins).includes(it.id);
    cb.addEventListener('change', () => {
      const list = it.type === 'theme' ? 'themes' : 'plugins';
      const cur = wsState[list].slice();
      const idx = cur.indexOf(it.id);
      if (cb.checked && idx === -1) cur.push(it.id);
      if (!cb.checked && idx >= 0) cur.splice(idx, 1);
      wsSave({ [list]: cur });
    });
    row.appendChild(span);
    row.appendChild(cb);
    box.appendChild(row);
  });
}

function wsInit() {
  fetch(chrome.runtime.getURL('plus/workshop.json'))
    .then((r) => (r.ok ? r.json() : { items: [] }))
    .then((data) => {
      const items = (data && data.items) || [];
      chrome.storage.local.get(WS_KEY, (res) => {
        const s = (res && res[WS_KEY]) || {};
        wsState = { themes: s.themes || ['theme-mint'], plugins: s.plugins || [] };
        wsRender(items);
        $('wsNote').textContent = (wsState.themes.length + wsState.plugins.length)
          ? '已启用 ' + (wsState.themes.length + wsState.plugins.length) + ' 项；刷新站点页面生效。'
          : '还没启用任何一项。';
      });
    })
    .catch(() => { $('wsNote').textContent = '清单读取失败'; });

  $('wsNet').addEventListener('click', () => {
    chrome.permissions.request({ origins: ['https://*/*'] }, (granted) => {
      $('wsNote').textContent = granted ? '已授权插件联网（仅 https，不带 Cookie）。' : '未授权，联网插件会用不了。';
    });
  });
  $('wsOff').addEventListener('click', () => {
    wsState = { themes: [], plugins: [] };
    chrome.storage.local.set({ [WS_KEY]: wsState }, () => {
      document.querySelectorAll('#wsList input[type=checkbox]').forEach((c) => { c.checked = false; });
      $('wsNote').textContent = '已全部停用，刷新站点页面生效。';
    });
  });
}

wsInit();