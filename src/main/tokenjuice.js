/**
 * TokenJuice — токен компрессор для LLM
 * Сжимает контекст перед отправкой: HTML→MD, URL, дедупликация
 */

function htmlToMarkdown(html) {
  if (!html || typeof html !== 'string') return html;
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, c) => `\n${c.trim()}\n`)
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url, t) => t.trim() ? `[${t.trim()}](${url})` : url)
    .replace(/<img[^>]*src=["']([^"']+)["'][^>]*>/gi, (_, src) => `[img](${src})`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(+c))
    .replace(/\n{3,}/g, '\n\n').trim();
}

function shortenUrl(url, maxLen = 60) {
  if (!url || typeof url !== 'string' || url.length <= maxLen) return url;
  try {
    const u = new URL(url);
    const s = `${u.hostname.replace(/^www\./, '')}${u.pathname.length > 1 ? u.pathname : ''}`;
    return s.length <= maxLen ? s : s.slice(0, maxLen - 3) + '...';
  } catch { return url.slice(0, maxLen - 3) + '...'; }
}

function deduplicate(text) {
  if (!text) return text;
  const seen = new Set();
  return text.split('\n').filter(line => { const t = line.trim().toLowerCase(); return !t || !seen.has(t) ? (t && seen.add(t), true) : false; }).join('\n');
}

function estimateTokens(text) {
  if (!text) return 0;
  let t = 0;
  for (const c of text) t += /[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/.test(c) ? 1.5 : 0.25;
  return Math.ceil(t);
}

function truncateToTokens(text, maxTokens) {
  if (estimateTokens(text) <= maxTokens) return text;
  const words = text.split(/\s+/);
  let r = '', t = 0;
  for (const w of words) {
    const wt = estimateTokens(w + ' ');
    if (t + wt > maxTokens) break;
    r += (r ? ' ' : '') + w; t += wt;
  }
  return r + '\n\n[...truncated]';
}

function compressSearchResults(results, maxTokens = 1000) {
  if (!results) return '';
  let text = typeof results === 'string' ? results : '';
  if (Array.isArray(results)) {
    text = results.map((r, i) => `${i + 1}. ${r.title || ''}\n   ${htmlToMarkdown(r.snippet || r.body || '')}\n   ${shortenUrl(r.link || r.url || '')}`).join('\n');
  }
  return truncateToTokens(deduplicate(text), maxTokens);
}

function compressMessages(messages) {
  if (!Array.isArray(messages)) return messages;
  let compressed = 0;
  let shortened = 0;
  for (const msg of messages) {
    if (!msg.content) continue;
    if (msg.role === 'system') continue;
    if (typeof msg.content === 'string') {
      let c = msg.content;
      if (/<[a-z][\s\S]*>/i.test(c)) { c = htmlToMarkdown(c); compressed++; }
      const beforeLen = c.length;
      c = c.replace(/https?:\/\/[^\s]{80,}/g, (url) => { shortened++; return shortenUrl(url, 80); });
      if (c.length !== beforeLen) compressed++;
      msg.content = c;
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part.type === 'text' && typeof part.text === 'string') {
          const beforeLen = part.text.length;
          part.text = part.text.replace(/https?:\/\/[^\s]{80,}/g, (url) => { shortened++; return shortenUrl(url, 80); });
          if (part.text.length !== beforeLen) compressed++;
        }
      }
    }
  }
  console.log(`[TokenJuice] compressMessages: processed ${messages.length} messages, ${compressed} compressed, ${shortened} URLs shortened`);
  return messages;
}

module.exports = { htmlToMarkdown, shortenUrl, deduplicate, estimateTokens, truncateToTokens, compressSearchResults, compressMessages };
