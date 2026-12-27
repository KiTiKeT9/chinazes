const https = require('node:https');
const net = require('node:net');
const { lookup } = require('./public-lookup');

function pageURL(value, base) {
  if (typeof value !== 'string' || value.length > 2048 || !value.trim()) return null;
  try {
    let url = new URL(value, base);
    if (/(^|\.)duckduckgo\.com$/i.test(url.hostname) && url.searchParams.has('uddg'))
      url = new URL(url.searchParams.get('uddg'));
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 2048 ||
        net.isIP(url.hostname.replace(/^\[|\]$/g, '')) || !url.hostname.includes('.') ||
        /(?:\.local|\.internal|\.localhost|\.home\.arpa|\.onion|\.invalid|\.test|\.lan|\.)$/i.test(url.hostname) ||
        /(^|\.)duckduckgo\.com$/i.test(url.hostname)) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

const sameSite = (url, site) => !site || url.hostname === site || url.hostname.endsWith('.' + site);

// Fetch only URLs from the returned search list. Each redirect is evaluated
// before connecting. This request has no browser cookies, credentials or JS.
async function readPage(initial, site, ipaddr) {
  const signal = AbortSignal.timeout(6200);
  let url = initial;
  for (let i = 0; i < 3 && url && sameSite(url, site); i++) {
    const result = await new Promise((resolve, reject) => {
      const request = https.get(url, { signal, lookup: (host, opts, done) => lookup(host, opts, done, ipaddr), agent: false, headers: {
        Accept: 'text/html, text/plain;q=0.8', 'Accept-Encoding': 'identity',
        'User-Agent': 'Chinazes/2.0 (reader)',
      } }, res => {
        res.on('error', reject);
        const type = res.headers['content-type'] || '';
        if ([301,302,303,307,308].includes(res.statusCode)) {
          resolve({ next: pageURL(res.headers.location, url) });
          res.destroy();
          return;
        }
        if (res.statusCode !== 200 || !/^text\/(?:html|plain)\b/i.test(type) ||
            Number(res.headers['content-length']) > 2_000_000) {
          reject(Error('Unsupported source'));
          res.destroy();
          return;
        }
        const chunks = [];
        let size = 0;
        res.on('data', chunk => {
          size += chunk.length;
          if (size > 2_000_000) res.destroy(Error('Page too large'));
          else chunks.push(chunk);
        });
        res.on('end', () => {
          if (!res.complete) return reject(Error('Incomplete source'));
          const encoding = /charset=["']?(windows-1251|cp1251)/i.test(type) ? 'windows-1251' : 'utf-8';
          const text = new TextDecoder(encoding).decode(Buffer.concat(chunks));
          resolve({ text, plain: /^text\/plain/i.test(type) });
        });
      });
      request.on('error', reject);
    });
    if (result.text) return { ...result, url: url.href };
    url = result.next;
  }
  throw Error('Unavailable source');
}

const skip = new Set(['script', 'style', 'template', 'noscript', 'svg', 'form', 'button', 'nav',
  'footer', 'aside', 'iframe', 'canvas', 'dialog']);
const breaks = /^(?:br|p|div|article|section|h[1-6]|li|tr|pre|blockquote|hr)$/;
const compact = s => s.replace(/\s+/g, ' ').trim();

function pageText(html, Parser = require('htmlparser2').Parser) {
  let title = '', heading = false, hidden = 0, published = '', body = '';
  const parser = new Parser({
    onopentag(tag, attr) {
      if (hidden || skip.has(tag) || attr.hidden != null || attr['aria-hidden'] === 'true') {
        hidden++;
        return;
      }
      if (tag === 'title') heading = true;
      if (tag === 'meta' && /^(article:published_time|datepublished|pubdate)$/i.test(attr.property || attr.itemprop || attr.name || ''))
        published = attr.content || '';
      if (breaks.test(tag)) body += '\n';
    },
    ontext(text) {
      if (hidden) return;
      if (heading) title += text;
      else if (body.length < 350_000) body += text;
    },
    onclosetag(tag) {
      if (hidden) { hidden--; return; }
      if (tag === 'title') heading = false;
      if (breaks.test(tag)) body += '\n';
    },
  });
  parser.end(html);
  return { title: compact(title).slice(0, 220), published: published.slice(0, 32), body };
}

function extract(body, query) {
  const lines = body.split(/\n+/).map(compact).filter(s => s.length > 8);
  const tokens = [...new Set(query.toLowerCase().match(/\d+(?:\.\d+){1,5}|[\p{L}\d]{4,}/gu) || [])];
  const score = text => tokens.reduce((n, t) => n + (text.includes(t) ? (t.includes('.') ? 15 : 1) : 0), 0);
  const ranks = lines.map((s,i) => ({i, score: score(s.toLowerCase())})).sort((a,b)=>b.score-a.score);
  const picked = new Set();
  let used = 0;
  for (const { i } of ranks) {
    for (const j of [i, i+1, i+2, i+3, i+4]) {
      if (picked.has(j) || !lines[j] || used >= 3100) continue;
      picked.add(j);
      used += Math.min(850, lines[j].length);
    }
    if (used >= 3100) break;
  }
  return [...picked].sort((a,b)=>a-b).map(i => lines[i].slice(0,850)).join('\n').slice(0,3400);
}

// The standalone Discord install resolves these dependencies from its own package.
async function research(search, query, read = readPage, { Parser, ipaddr } = {}) {
  if (typeof query !== 'string' || !query.trim() || query.length > 400) return { results: [] };
  const site = /(?:^|\s)site:([a-z0-9.-]+)(?:\s|$)/i.exec(query)?.[1]?.toLowerCase();
  const status = {};
  const rows = await search.searchWithUrls(query, status);
  if (!rows.length && !status.responded) return { results: [], unavailable: true };
  const unique = new Map();
  for (const row of rows) {
    const url = pageURL(row.url, 'https://duckduckgo.com');
    if (!url || !sameSite(url, site) || unique.has(url.href)) continue;
    unique.set(url.href, { title: compact(String(row.title || url.hostname)).slice(0,200),
      url: url.href, snippet: compact(String(row.snippet || '')).slice(0,600) });
  }
  const results = await Promise.all([...unique.values()].slice(0,4).map(async row => {
    try {
      const source = await read(new URL(row.url), site, ipaddr);
      const page = source.plain ? { body: source.text } : pageText(source.text, Parser);
      const passage = extract(page.body, query);
      if (passage.length >= 60 && !/just a moment|checking your browser|captcha|подтвердите, что вы/i.test((page.title || '') + passage.slice(0,180)))
        return { ...row, url: source.url, title: page.title || row.title, passage, published: page.published };
    } catch { /* Keep a labelled preview if we cannot verify the page. */ }
    return row;
  }));
  return { results, checked: results.filter(r => r.passage).length };
}

module.exports = { research, pageURL, pageText, extract };
