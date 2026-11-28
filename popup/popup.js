/**
 * Popup：消息中心 + AI 助手快捷面板。
 *   - 上半是站内未读：总数、类型筛选、最新动态、立即检查；
 *   - 下半沿用原有 AI 开关与服务商 / 模型快速切换；
 *   - 主题与设置页保持一致（pco_theme，system 跟随系统）。
 */
import { getProvider, DEFAULT_CONFIG } from '../shared/constants.js';
import { getConfig, patchConfig } from '../shared/storage.js';

const $ = (id) => document.getElementById(id);

let config = { ...DEFAULT_CONFIG };
let feed = { enabled: true, reachable: false, unreadCount: 0, items: [] };
let filter = 'all';

// ============================ 主题 ============================

async function applyTheme() {
  try {
    const raw = await chrome.storage.local.get('pco_theme');
    const mode = raw && raw.pco_theme;
    document.documentElement.dataset.theme = mode === 'light' || mode === 'dark' ? mode : 'system';
  } catch (e) {
    document.documentElement.dataset.theme = 'system';
  }
}

/** Luma·Gran 外观：与设置页 / 站点共用 pcr_luma_skin，默认开启 */
async function applyLuma() {
  try {
    const raw = await chrome.storage.local.get('pcr_luma_skin');
    const v = raw && raw.pcr_luma_skin;
    if (v !== false && v !== '0') document.documentElement.dataset.luma = 'on';
    else delete document.documentElement.dataset.luma;
  } catch (e) {
    document.documentElement.dataset.luma = 'on';
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.pco_theme) applyTheme();
  if (area === 'local' && changes.pcr_luma_skin) applyLuma();
});

// ============================ 消息中心 ============================

/** 通知类型 → 筛选分类：@我 / 回复 / 赞 / 关注 / 系统 */
function bucketOf(type) {
  if (type === 'USER_MENTIONED' || type === 'WORK_COMMENT_MENTIONED') return 'mention';
  if (type === 'REPLY_CREATED' || type === 'WORK_COMMENT_CREATED' || type === 'WORK_COMMENT_REPLY_CREATED') return 'reply';
  if (type === 'POST_LIKED' || type === 'WORK_LIKED' || type === 'WORK_COMMENT_LIKED') return 'like';
  if (type === 'USER_FOLLOWED') return 'follow';
  return 'system';
}

function clock(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes());
}

function ago(ms) {
  if (!ms) return '';
  const diff = Date.now() - ms;
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
  return Math.floor(diff / 86400000) + ' 天前';
}

function paintStat() {
  const n = Number(feed.unreadCount) || 0;
  $('unread').textContent = feed.reachable ? String(n) : '—';
  $('unread').classList.toggle('hot', n > 0);

  const tag = $('tag');
  if (!feed.enabled) {
    tag.textContent = '已关闭';
    tag.className = 'tag warn';
  } else if (!feed.reachable) {
    tag.textContent = '未登录';
    tag.className = 'tag warn';
  } else if (n > 0) {
    tag.textContent = '有未读';
    tag.className = 'tag on';
  } else {
    tag.textContent = '全部已读';
    tag.className = 'tag ok';
  }

  const shown = visibleItems();
  $('meta').textContent = feed.reachable
    ? '当前站点 ' + feed.items.length + ' 条 · 显示 ' + shown.length + ' 条'
    : '登录 PICKCAT 后即可读取未读消息';
  $('err').textContent = feed.reachable ? '' : '未登录，或站点暂时连不上；登录后重开弹窗即可。';
}

function visibleItems() {
  return filter === 'all' ? feed.items : feed.items.filter((it) => bucketOf(it.type) === filter);
}

function paintList() {
  const box = $('list');
  const items = visibleItems();
  if (!items.length) {
    box.innerHTML = '<div class="empty">' + (feed.reachable ? '这一类暂时没有新消息。' : '还没读到消息，点下方「立即检查」试试。') + '</div>';
    return;
  }
  box.innerHTML = items.map((it, i) => {
    const cat = { mention: '@我', reply: '回复', like: '赞', follow: '关注' }[bucketOf(it.type)] || '系统';
    return '<div class="item" data-i="' + i + '">' +
      '<div class="item-main">' +
        '<div class="item-t"><b>' + esc(it.verb) + '</b><span class="cat">' + cat + '</span></div>' +
        (it.body ? '<div class="item-d">' + esc(it.body) + '</div>' : '') +
        '<div class="item-meta">' + esc(it.host || '') + ' · ' + ago(it.time) + (it.unread ? ' · 未读' : '') + '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  box.querySelectorAll('.item').forEach((el) => {
    el.addEventListener('click', () => {
      const it = items[Number(el.getAttribute('data-i'))];
      if (it && it.url) chrome.runtime.sendMessage({ type: 'notify-open', url: it.url });
    });
  });
}

function esc(s) {
  return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function paint() {
  paintStat();
  paintList();
}

async function loadFeed(kind) {
  try {
    const res = await chrome.runtime.sendMessage({ type: kind || 'notify-list', limit: 8 });
    if (res && res.ok) {
      feed = {
        enabled: res.enabled !== false,
        reachable: !!res.reachable,
        unreadCount: Number(res.unreadCount) || 0,
        items: Array.isArray(res.items) ? res.items : []
      };
    } else {
      feed.reachable = false;
    }
  } catch (e) {
    feed.reachable = false;
  }
  paint();
}

// ============================ AI 区 ============================

function render() {
  const preset = getProvider(config.provider);
  $('provider').textContent = preset.name;
  $('enabled').checked = config.aiEnabled !== false && !!config.enabled;
  $('enabled').disabled = config.aiEnabled === false;

  const models = (preset.models || []).slice();
  if (config.model && !models.includes(config.model)) models.unshift(config.model);
  $('model').innerHTML = models.length
    ? models.map((m) => '<option value="' + m + '">' + m + '</option>').join('')
    : '<option value="">（在设置页填写）</option>';
  $('model').value = config.model || '';
}

$('enabled').addEventListener('change', async (e) => {
  if (config.aiEnabled === false) return;
  config = await patchConfig({ enabled: e.target.checked });
  render();
});

$('model').addEventListener('change', async (e) => {
  config = await patchConfig({ model: e.target.value });
});

// ============================ 交互 ============================

$('chips').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  filter = chip.getAttribute('data-f') || 'all';
  $('chips').querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === chip));
  paint();
});

$('check').addEventListener('click', async () => {
  const btn = $('check');
  btn.disabled = true;
  btn.textContent = '检查中…';
  await loadFeed('notify-check');
  btn.disabled = false;
  btn.textContent = '立即检查';
});

$('center').addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://pickcat.dao3.fun/notifications' });
  window.close();
});

$('openForum').addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://pickcat.dao3.fun/' });
  window.close();
});

$('openPluginOptions').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

(async () => {
  await applyTheme();
  await applyLuma();
  config = { ...DEFAULT_CONFIG, ...(await getConfig()) };
  render();
  await loadFeed('notify-list');
})();
