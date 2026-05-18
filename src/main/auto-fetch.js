/**
 * Auto-fetch — фоновая синхронизация данных каждые N минут
 * Собирает контекст из подключённых сервисов в Memory Tree
 */

const { getMemoryTree } = require('./memory-tree.js');
const { getWebSearch } = require('./web-search.js');

class AutoFetch {
  constructor() {
    this.memoryTree = null;
    this.webSearch = null;
    this.telegramBridge = null;
    this.interval = null;
    this.intervalMs = 20 * 60 * 1000; // 20 минут
    this.enabled = false;
    this.handlers = [];
  }

  setTelegramBridge(bridge) { this.telegramBridge = bridge; }

  start() {
    if (this.enabled) return;
    this.enabled = true;
    this.memoryTree = getMemoryTree();
    this.webSearch = getWebSearch();
    this.runOnce();
    this.interval = setInterval(() => this.runOnce(), this.intervalMs);
    console.log('[AutoFetch] Started (interval: ' + (this.intervalMs / 1000) + 's)');
  }

  stop() {
    this.enabled = false;
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    console.log('[AutoFetch] Stopped');
  }

  isRunning() { return this.enabled; }

  /** Добавить кастомный обработчик */
  addHandler(name, fn) {
    this.handlers.push({ name, fn });
  }

  /** Один цикл сбора данных */
  async runOnce() {
    const results = [];
    // 1. Telegram — если есть бридж
    if (this.telegramBridge && typeof this.telegramBridge.listChats === 'function') {
      try {
        const chats = await this.telegramBridge.listChats();
        for (const chat of (chats || []).slice(0, 3)) {
          const msgs = typeof this.telegramBridge.getMessages === 'function'
            ? await this.telegramBridge.getMessages(chat.id, 5) : [];
          if (msgs.length) {
            const text = msgs.map(m => `${m.from || '?'}: ${m.text || ''}`).join('\n');
            this.memoryTree.addSourceEntry(`telegram:${chat.id}`, text, { chatName: chat.name });
            results.push(`telegram:${chat.id} (${msgs.length} msgs)`);
          }
        }
      } catch (e) { console.error('[AutoFetch] Telegram error:', e.message); }
    }

    // 2. Кастомные обработчики
    for (const { name, fn } of this.handlers) {
      try {
        const data = await fn();
        if (data) {
          this.memoryTree.addSourceEntry(`custom:${name}`, typeof data === 'string' ? data : JSON.stringify(data));
          results.push(name);
        }
      } catch (e) { console.error(`[AutoFetch] Handler ${name} error:`, e.message); }
    }

    if (results.length) {
      console.log(`[AutoFetch] Fetched ${results.length} sources: ${results.join(', ')}`);
    }
    return results;
  }
}

let instance = null;

function getAutoFetch() {
  if (!instance) instance = new AutoFetch();
  return instance;
}

module.exports = { AutoFetch, getAutoFetch };
