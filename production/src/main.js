import { bootKanata } from './app.js';

function start() {
  try {
    bootKanata();
  } catch (err) {
    const overlay = document.getElementById('overlay-error');
    const loading = document.getElementById('overlay-loading');
    const msg = document.getElementById('error-message');
    const appEl = document.getElementById('app');
    if (loading) loading.hidden = true;
    if (overlay) overlay.hidden = false;
    if (msg) msg.textContent = `初始化失败：${err && err.message ? err.message : String(err)}`;
    if (appEl) {
      appEl.dataset.appState = 'error';
      appEl.dataset.error = 'boot-failed';
    }
    window.__KANATA_BOOT_ERROR__ = String(err && err.stack ? err.stack : err);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
