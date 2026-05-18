/**
 * Web Search Module for AIRI
 * Handles hidden and explicit web searches
 */

const { net } = require('electron');

class WebSearch {
  constructor() {
    this.cache = new Map();
    this.cacheExpiry = 5 * 60 * 1000; // 5 minutes
  }

  /**
   * Search DuckDuckGo (no API key required)
   * @param {string} query - Search query
   * @returns {Promise<Array>} Search results
   */
  async searchDuckDuckGo(query) {
    const cacheKey = `ddg:${query}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    try {
      // Use DuckDuckGo HTML version and parse results
      const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      
      return new Promise((resolve, reject) => {
        const request = net.request(url);
        
        request.on('response', (response) => {
          let data = '';
          
          response.on('data', (chunk) => {
            data += chunk;
          });
          
          response.on('end', () => {
            const results = this.parseDuckDuckGoResults(data);
            this.setCached(cacheKey, results);
            resolve(results);
          });
        });
        
        request.on('error', reject);
        request.end();
      });
    } catch (error) {
      console.error('[WebSearch] DuckDuckGo search failed:', error);
      return [];
    }
  }

  /**
   * Parse DuckDuckGo HTML results
   */
  parseDuckDuckGoResults(html) {
    const results = [];
    
    // Simple regex-based parsing (production should use proper HTML parser)
    const resultRegex = /<a class="result__a" href="([^"]+)"[^>]*>([^<]+)<\/a>/g;
    const snippetRegex = /<a class="result__snippet"[^>]*>([^<]+)<\/a>/g;
    
    let match;
    let titles = [];
    let links = [];
    
    while ((match = resultRegex.exec(html)) !== null) {
      links.push(match[1]);
      titles.push(this.decodeHtmlEntities(match[2]));
    }
    
    const snippets = [];
    while ((match = snippetRegex.exec(html)) !== null) {
      snippets.push(this.decodeHtmlEntities(match[1]));
    }
    
    for (let i = 0; i < Math.min(titles.length, 5); i++) {
      results.push({
        title: titles[i],
        url: links[i],
        snippet: snippets[i] || '',
        source: 'DuckDuckGo',
      });
    }
    
    return results;
  }

  /**
   * Search using SearXNG instance (if available)
   */
  async searchSearXNG(query, instance = 'https://search.sethforprivacy.com') {
    try {
      const url = `${instance}/search?q=${encodeURIComponent(query)}&format=json`;
      
      return new Promise((resolve, reject) => {
        const request = net.request(url);
        
        request.on('response', (response) => {
          let data = '';
          
          response.on('data', (chunk) => {
            data += chunk;
          });
          
          response.on('end', () => {
            try {
              const json = JSON.parse(data);
              const results = (json.results || []).slice(0, 5).map(r => ({
                title: r.title,
                url: r.url,
                snippet: r.content || r.abstract || '',
                source: r.engine || 'SearXNG',
              }));
              resolve(results);
            } catch (e) {
              resolve([]);
            }
          });
        });
        
        request.on('error', reject);
        request.end();
      });
    } catch (error) {
      console.error('[WebSearch] SearXNG search failed:', error);
      return [];
    }
  }

  /**
   * Get quick answer for a query (for LLM context)
   * @param {string} query
   * @returns {Promise<string>} Formatted search results
   */
  async getQuickAnswer(query) {
    const results = await this.searchDuckDuckGo(query);
    
    if (results.length === 0) {
      return 'No relevant information found.';
    }

    const formatted = results.map((r, i) => 
      `[${i + 1}] ${r.title}\n${r.snippet}\nSource: ${r.url}`
    ).join('\n\n');

    return `Web search results for "${query}":\n\n${formatted}`;
  }

  /**
   * Search and return structured results for opening in browser
   * @param {string} query
   * @returns {Promise<Array>} Results with URLs
   */
  async searchWithUrls(query) {
    // Try SearXNG first, fallback to DuckDuckGo
    let results = await this.searchSearXNG(query).catch(() => []);
    if (results.length === 0) {
      results = await this.searchDuckDuckGo(query);
    }
    return results;
  }

  /**
   * Hidden search - used by LLM when it doesn't know the answer
   * @param {string} query
   * @returns {Promise<string>} Context for LLM
   */
  async hiddenSearch(query) {
    console.log('[WebSearch] Hidden search for:', query);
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
    console.log('[WebSearch] Explicit search:', query, { openWindow });
    
    const results = await this.searchWithUrls(query);
    
    return {
      results,
      openUrl: openWindow && results.length > 0 ? results[0].url : null,
      summary: await this.getQuickAnswer(query),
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
    
    return searchTriggers.some(trigger => lowerMsg.includes(trigger));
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
