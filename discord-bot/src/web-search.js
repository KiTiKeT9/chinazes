import { DomUtils, Parser, parseDocument } from 'htmlparser2';
import ipaddr from 'ipaddr.js';
import web from '../../src/main/web-search.js';
import reader from '../../src/main/search-pages.js';
import {
  planSearch, cleanResults, evidenceFor, withSearchResults, groundedAnswer,
} from '../../src/renderer/components/chatSearch.mjs';
import { BrainError } from './brain.js';

const unavailable = 'Поисковики сейчас недоступны. Не могу подтвердить ответ. Попробуй ещё раз чуть позже.';
const maxBytes = 2 * 1024 * 1024;

// The providers have fixed endpoints. User input can only be a query parameter.
// Page requests use the separate public-address reader, including on redirects.
export class DiscordSearch extends web.WebSearch {
  async fetchText(url) {
    const res = await fetch(url, {
      redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'Chinazes/2.0 (reader)' },
    });
    if (res.status !== 200 || !res.body || Number(res.headers.get('content-length')) > maxBytes) {
      await res.body?.cancel();
      throw Error('Search service unavailable');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > maxBytes) throw Error('Search response too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  async searchWithUrls(query, status = {}) {
    if (typeof query !== 'string' || !query.trim() || query.length > 400) return [];
    const cached = this.getCached('results:' + query);
    if (cached) return cached;
    let rows = await super.searchWithUrls(query, status);
    if (!rows.length) {
      try {
        const xml = await this.fetchText('https://www.bing.com/search?format=rss&q=' + encodeURIComponent(query));
        const document = parseDocument(xml, { xmlMode: true });
        const [channel] = DomUtils.getElementsByTagName('channel', document, true, 1);
        if (!channel) return [];
        status.responded = true;
        rows = DomUtils.getElementsByTagName('item', channel, true, 5).map(item => {
          const field = tag => DomUtils.textContent(DomUtils.getElementsByTagName(tag, item, true, 1)).trim();
          return { title: field('title'), url: field('link'), snippet: field('description'), source: 'Bing' };
        }).filter(row => row.url.startsWith('https://'));
      } catch { return []; }
    }
    if (rows.length) this.setCached('results:' + query, rows);
    return rows;
  }
}

// A follow-up may reuse only an approved topic from this user's conversation.
// Never reparse old chat text, a quoted Discord message or notes as a new query.
const privateText = /[\r\n@]|<[#:]|парол|секрет|токен|api[_ -]?key|password|secret|bearer\s|(?:ключ|key)\s*[:=]|https?:\/\/\S*[?#]|(?:\d[ ()+-]*){10}|[a-z0-9_-]{32}/iu;
export function discordPlan(text, previousTopic, manual = false) {
  if (!manual && /^(?:чез[,\s]+)?(?:запомни|не ищи|не надо искать|без поиска|не гугли)(?:[,\s]|$)/iu.test(text)) return null;
  const history = previousTopic ? [{ role: 'user', content: '', webTopic: previousTopic }] : [];
  const again = /^(?:дай|покажи|пришли|скинь)?\s*(?:ссылки на )?источники[?.!]*$/iu.test(text);
  const plan = planSearch(again ? 'поищи ещё' : text, history, manual);
  if (!plan) return null;
  if (privateText.test(text) || (plan.query && privateText.test(plan.query)))
    return { blocked: true, clarify: 'Сформулируй запрос одной строкой без упоминаний, ключей и личных данных.' };
  if (plan.query?.length > 400) return { blocked: true, clarify: 'Сократи поисковый запрос до 400 символов.' };
  return plan;
}

export class WebResearch {
  constructor(provider = new DiscordSearch(), read) {
    this.provider = provider;
    this.read = read;
    this.active = 0;
  }

  async answer(plan, text, brain) {
    if (plan.clarify) return { answer: plan.clarify };
    if (this.active >= 3) return { answer: 'Сейчас заняты все места для поиска. Попробуй чуть позже.' };
    let found;
    this.active++;
    try {
      found = await reader.research(this.provider, plan.query, this.read, { Parser, ipaddr });
    } catch {
      return { answer: unavailable };
    } finally {
      this.active--;
    }
    if (found.unavailable) return { answer: unavailable };
    // Keep only addresses we can show in full even without Embed Links permission.
    const rows = cleanResults(found.results).filter(r => r.url.length <= 512 && reader.pageURL(r.url));
    const { pages, reason } = evidenceFor(plan, rows);
    if (!pages.length) return { answer: reason, links: rows };

    const messages = withSearchResults([{ role: 'user', content: text }], pages, plan.query);
    let checked;
    try {
      const raw = await brain.ask(messages, { research: true });
      checked = groundedAnswer(raw, pages);
    } catch (error) {
      const answer = error instanceof BrainError ? error.message : 'Нашла страницы, но модель не смогла составить ответ.';
      return { answer, links: pages };
    }
    if (!checked || /(?:www\.|discord\.gg\/|@|<[#:]|\]\s*\()/iu.test(checked.answer))
      return { answer: 'Не удалось сверить выводы с текстом страниц. Вот ссылки для самостоятельной проверки.', links: pages };
    return { ...checked, verified: true };
  }
}
