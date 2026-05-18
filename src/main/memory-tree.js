/**
 * Memory Tree — иерархическая память с чанкингом и суммаризацией
 * Оборачивает UserMemory, не ломая её API
 */

const { getUserMemory } = require('./user-memory.js');
const { join } = require('path');
const { app } = require('electron');
const { readFileSync, writeFileSync, existsSync, mkdirSync } = require('fs');

class MemoryTree {
  constructor() {
    this.baseMemory = getUserMemory();
    this.aiProvider = null;
    this.dataDir = join(app.getPath('userData'), 'airi-memory', 'tree');
    this.ensureDir();
    this.trees = this.loadTrees();
  }

  setAIProvider(provider) { this.aiProvider = provider; }

  ensureDir() {
    if (!existsSync(this.dataDir)) mkdirSync(this.dataDir, { recursive: true });
  }

  loadTrees() {
    const path = join(this.dataDir, 'index.json');
    try { return JSON.parse(readFileSync(path, 'utf-8')); } catch { return { sources: {}, topics: {}, global: null }; }
  }

  saveTrees() {
    writeFileSync(join(this.dataDir, 'index.json'), JSON.stringify(this.trees, null, 2));
  }

  /** Разбить длинный текст на чанки по ~3k токенов */
  chunkContent(text, maxTokens = 3000) {
    if (!text) return [];
    const { estimateTokens } = require('./tokenjuice.js');
    const chunks = [];
    const paragraphs = text.split(/\n\n+/);
    let current = '', currentTokens = 0;
    for (const p of paragraphs) {
      const pt = estimateTokens(p);
      if (currentTokens + pt > maxTokens && current) {
        chunks.push(current.trim());
        current = p; currentTokens = pt;
      } else {
        current += (current ? '\n\n' : '') + p;
        currentTokens += pt;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }

  /** Извлечь топики из текста (ключевые слова/фразы) */
  extractTopics(text) {
    if (!text) return [];
    const words = text.toLowerCase().match(/[а-яёa-z]{4,}/g) || [];
    const freq = {};
    for (const w of words) { freq[w] = (freq[w] || 0) + 1; }
    return Object.entries(freq)
      .filter(([, c]) => c > 2)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([w]) => w);
  }

  /** Добавить запись в дерево источника */
  addSourceEntry(source, content, metadata = {}) {
    if (!this.trees.sources[source]) this.trees.sources[source] = [];
    const entry = { content, topics: this.extractTopics(content), timestamp: Date.now(), ...metadata };
    this.trees.sources[source].push(entry);
    // Лимит: 20 записей на источник
    if (this.trees.sources[source].length > 20) this.trees.sources[source] = this.trees.sources[source].slice(-20);
    this.saveTrees();
    return entry;
  }

  /** Получить контекст из дерева источника */
  getSourceContext(source, maxTokens = 2000) {
    const entries = this.trees.sources[source] || [];
    if (!entries.length) return '';
    const { truncateToTokens } = require('./tokenjuice.js');
    const text = entries.slice(-5).map(e => e.content).join('\n---\n');
    return truncateToTokens(text, maxTokens);
  }

  /** Получить полный контекст из всех источников */
  getAllContext(maxTokens = 3000) {
    const { truncateToTokens } = require('./tokenjuice.js');
    const parts = [];
    for (const [source, entries] of Object.entries(this.trees.sources)) {
      if (entries.length) parts.push(`[${source}]\n${entries[entries.length - 1].content}`);
    }
    return truncateToTokens(parts.join('\n\n'), maxTokens);
  }

  /** Суммаризировать источник через LLM (если доступен провайдер) */
  async summarizeSource(source) {
    if (!this.aiProvider || !this.trees.sources[source]?.length) return null;
    const text = this.trees.sources[source].slice(-5).map(e => e.content).join('\n');
    try {
      const { compressMessages } = require('./tokenjuice.js');
      const messages = compressMessages([
        { role: 'system', content: 'Суммаризируй следующий текст кратко (3-5 предложений) на русском. Выдели ключевые факты.' },
        { role: 'user', content: text }
      ]);
      const result = await this.aiProvider.chat({ messages }, { temperature: 0.3, max_tokens: 300 });
      const summary = typeof result === 'string' ? result : (result?.reply || result?.content || '');
      if (summary) {
        this.trees.sources[source].summary = summary;
        this.saveTrees();
      }
      return summary;
    } catch (e) {
      console.error('[MemoryTree] Summarization error:', e.message);
      return null;
    }
  }

  /** Сохранить чанки как Obsidian-совместимые .md файлы */
  saveToVault(source) {
    const vaultDir = join(app.getPath('userData'), 'airi-memory', 'vault');
    if (!existsSync(vaultDir)) mkdirSync(vaultDir, { recursive: true });
    const entries = this.trees.sources[source] || [];
    if (!entries.length) return;
    const safeName = source.replace(/[^a-zA-Z0-9_-]/g, '_');
    const content = entries.map((e, i) => `# ${source} — ${new Date(e.timestamp).toLocaleDateString('ru-RU')}\n\n${e.content}\n\n---\n`).join('\n');
    writeFileSync(join(vaultDir, `${safeName}.md`), content, 'utf-8');
  }
}

let treeInstance = null;

function getMemoryTree() {
  if (!treeInstance) treeInstance = new MemoryTree();
  return treeInstance;
}

module.exports = { MemoryTree, getMemoryTree };
