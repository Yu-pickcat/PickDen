/* 工坊插件沙盒：第三方 JS 在这里跑，拿不到 chrome.* / Cookie / 页面 DOM */
(() => {
  'use strict';
  const CH = 'pd-sb';
  const pending = new Map();
  const handlers = new Map();
  const instances = new Map();
  let seq = 0;
  let current = '';

  function msg(t, payload) {
    parent.postMessage(Object.assign({ ch: CH, t }, payload), '*');
  }

  function call(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      parent.postMessage({ ch: CH, t: 'call', id, method, params }, '*');
    });
  }

  function api(pid) {
    return {
      log: (text) => msg('log', { pid, text: String(text) }),
      showToast: (text) => msg('toast', { pid, text: String(text) }),
      fetch: (url, init) => call('fetch', { url: String(url), init: init || null }),
      storage: {
        get: (key) => call('storage.get', { pid, key }),
        set: (key, value) => call('storage.set', { pid, key, value }),
        remove: (key) => call('storage.remove', { pid, key })
      },
      getPostContent: () => call('post.content', {}),
      addInteractionButton: (def, fn) => {
        const key = String((def && def.id) || 'btn');
        if (typeof fn === 'function') handlers.set(pid + ':' + key, fn);
        return call('ui.button', { pid, def: { id: key, icon: (def && def.icon) || '✨', label: (def && def.label) || key } });
      },
      showCard: (card) => call('ui.card', { pid, card }),
      updateCard: (id, patch) => call('ui.cardUpdate', { id, patch })
    };
  }

  async function runOne(pid, code) {
    stopOne(pid);
    const apiObj = api(pid);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    try {
      const fn = new AsyncFunction('PickcatPlus', code);
      const p = fn(apiObj);
      instances.set(pid, p);
      p.catch((e) => { msg('log', { pid, text: '插件异常：' + (e && e.message ? e.message : e) }); msg('plugin-failed', { pid }); });
      msg('plugin-ready', { pid });
    } catch (e) {
      msg('log', { pid, text: '加载失败：' + (e && e.message ? e.message : e) });
      msg('plugin-failed', { pid });
    }
  }

  function stopOne(pid) {
    const keys = [...handlers.keys()].filter((k) => k.startsWith(pid + ':'));
    keys.forEach((k) => handlers.delete(k));
    instances.delete(pid);
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.ch !== CH) return;
    if (d.t === 'reply') {
      const p = pending.get(d.id);
      if (p) {
        pending.delete(d.id);
        if (d.err) p.reject(new Error(d.err));
        else p.resolve(d.res);
      }
      return;
    }
    if (d.t === 'run') { current = d.pid; runOne(d.pid, d.code); return; }
    if (d.t === 'stop') { stopOne(d.pid); return; }
    if (d.t === 'stopAll') { [...instances.keys()].forEach(stopOne); return; }
    if (d.t === 'event') {
      const h = handlers.get(d.pid + ':' + d.key);
      if (h) {
        try { h(d.payload); } catch (err) { msg('log', { pid: d.pid, text: String(err) }); }
      }
    }
  });
})();
