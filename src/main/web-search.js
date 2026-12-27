/**
 * Web Search Module for AIRI
 * Handles hidden and explicit web searches
 */

class WebSearch {
  constructor() {
    this.cache = new Map();
    this.cacheExpiry = 5 * 60 * 1000; // 5 minutes
  }

  // Limit the amount of time and data used for each provider, including the fallback.
  fetchText(url) {
    // The Discord process shares the providers but supplies its own Node transport.
    const { net } = require('electron');
    return new Promise((resolve, reject) => {
      const request = net.request(url);
      let bytes = 0,
        settled = false;
      const chunks = [];
      function finish(value, error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {
          reject(error);
          request.abort();
        } else resolve(value);
      }
      const fail = () => finish(null, Error('Search service unavailable'));
      const timer = setTimeout(fail, 6500);
      request.on('error', fail);
      request.on('response', (response) => {
        response.on('error', fail);
        response.on('aborted', fail);
        if (response.statusCode !== 200) return fail();
        response.on('data', (chunk) => {
          if (settled) return;
          bytes += chunk.length;
          if (bytes > 2 * 1024 * 1024) return fail();
          chunks.push(chunk);
        });
        response.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
      });
      request.end();
    });
  }
  async searchDuckDuckGo(query, status) {
    const cacheKey = 'ddg:' + query;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;
    try {
      const html = await this.fetchText('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query));
      const results = this.parseDuckDuckGoResults(html);
      if (status && (results.length || /no-results|no results found/i.test(html))) status.responded = true;
      if (results.length) this.setCached(cacheKey, results);
      return results;
    } catch {
      return [];
    }
  }
  parseDuckDuckGoResults(html) {
    const results = [];
    for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const classes = match[1].match(/\bclass\s*=\s*["']([^'"]+)["']/i)?.[1].split(/\s+/) || [];
      const content = this.decodeHtmlEntities(match[2].replace(/<[^>]*>/g, '')).trim();
      if (classes.includes('result__a')) {
        if (results.length >= 5) break;
        const href = match[1].match(/\bhref\s*=\s*["']([^'"]+)["']/i)?.[1];
        if (!href || !content) continue;
        const url = this.decodeHtmlEntities(href);
        if (!/^(https?:)?\/\//i.test(url)) continue;
        results.push({ title: content, url, snippet: '', source: 'DuckDuckGo' });
      } else if (classes.includes('result__snippet') && results.length) results.at(-1).snippet = content;
    }
    return results;
  }
  async searchSearXNG(query, instance = 'https://search.sethforprivacy.com', status) {
    try {
      const json = JSON.parse(
        await this.fetchText(instance + '/search?q=' + encodeURIComponent(query) + '&format=json'),
      );
      if (status && Array.isArray(json.results)) status.responded = true;
      return json.results
        .filter((r) => typeof r?.url === 'string' && /^https?:\/\//i.test(r.url))
        .slice(0, 5)
        .map((r) => ({
          title: r.title,
          url: r.url,
          snippet: r.content || r.abstract || '',
          source: r.engine || 'SearXNG',
        }));
    } catch {
      return [];
    }
  }
  /**
   * Get quick answer for a query (for LLM context)
   * @param {string} query
   * @returns {Promise<string>} Formatted search results
   */
  async getQuickAnswer(query, rows) {
    const results = rows || (await this.searchDuckDuckGo(query));

    if (results.length === 0) {
      return 'No relevant information found.';
    }

    const formatted = results
      .map((r, i) => `[${i + 1}] ${r.title}\n${r.snippet}\nSource: ${r.url}`)
      .join('\n\n');

    return `Web search results for "${query}":\n\n${formatted}`;
  }

  /**
   * Search and return structured results for opening in browser
   * @param {string} query
   * @returns {Promise<Array>} Results with URLs
   */
  async searchWithUrls(query, status) {
    const text = typeof query === 'string' ? query.trim() : '';
    if (!text || text.length > 400) return [];
    // Use DuckDuckGo directly, and contact the fallback only on an empty response.
    const results = await this.searchDuckDuckGo(text, status);
    return results.length ? results : this.searchSearXNG(text, undefined, status);
  }

  /**
   * Hidden search - used by LLM when it doesn't know the answer
   * @param {string} query
   * @returns {Promise<string>} Context for LLM
   */
  async hiddenSearch(query) {
    const answer = await this.getQuickAnswer(query);
    return answer;
  }

  /**
   * Explicit search - user requested search
   * @param {string} query
   * @param {boolean} openWindow - Whether to open results in browser
   * @returns {Promise<Object>} Results and optional URL to open
   */
  async explicitSearch(query, openWindow = false) {
    const results = await this.searchWithUrls(query);

    return {
      results,
      openUrl: openWindow && results.length > 0 ? results[0].url : null,
      summary: await this.getQuickAnswer(query, results),
    };
  }

  /**
   * Check if a query likely needs web search
   * @param {string} message
   * @returns {boolean}
   */
  needsWebSearch(message) {
    const lowerMsg = message.toLowerCase();
    const searchTriggers = [
      'найди в интернете',
      'поищи в интернете',
      'search for',
      'look up',
      'найди информацию',
      'кто такой',
      'что такое',
      'когда был',
      'где находится',
      'последние новости',
      'current events',
      'weather in',
      'погода в',
    ];

    return searchTriggers.some((trigger) => lowerMsg.includes(trigger));
  }

  /**
   * Extract search query from message
   */
  extractSearchQuery(message) {
    const patterns = [
      /найди в интернете (.+)/i,
      /поищи в интернете (.+)/i,
      /search for (.+)/i,
      /look up (.+)/i,
      /найди информацию про (.+)/i,
      /кто такой (.+)/i,
      /что такое (.+)/i,
    ];

    for (const pattern of patterns) {
      const match = message.match(pattern);
      if (match) return match[1].trim();
    }

    return message;
  }

  // Cache helpers
  getCached(key) {
    const item = this.cache.get(key);
    if (item && Date.now() - item.time < this.cacheExpiry) {
      return item.data;
    }
    this.cache.delete(key);
    return null;
  }

  setCached(key, data) {
    if (this.cache.size >= 64) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(key, { data, time: Date.now() });
  }

  decodeHtmlEntities(text) {
    return text
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#x27;/g, "'")
      .replace(/&#x2F;/g, '/')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ');
  }
}

// Singleton
let searchInstance = null;

function getWebSearch() {
  if (!searchInstance) {
    searchInstance = new WebSearch();
  }
  return searchInstance;
}

module.exports = { WebSearch, getWebSearch };
