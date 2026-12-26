// Public, fixed query only. Never send a saved conversation to a search engine.
const { app } = require('electron');
const { getWebSearch } = require('./src/main/web-search');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'chez-search-')));
app.whenReady().then(async () => {
  const search = getWebSearch();
  const query = 'Electron BrowserWindow documentation';
  const debug = search.fetchText.bind(search);
  search.fetchText = async url => {
    const host = new URL(url).hostname;
    try {
      const text = await debug(url);
      console.log(host, 'bytes', text.length);
      return text;
    } catch (error) { console.log(host, error.message); throw error; }
  };
  const { research } = require('./src/main/search-pages');
  if (process.argv.includes('--patch')) {
    const trace = await research(search, 'site:escapefromtarkov.com "1.4.0.0" patch notes');
    console.log('Official search pages', trace.results.length, 'read', trace.checked,
      'matching', trace.results.filter(r=>r.passage?.includes('1.4.0.0')).length);
  }
  const { results, checked } = await research(search, query);
  console.log('Read pages:', checked, results.map(r=>[new URL(r.url).hostname,r.passage?.length]));
  console.log('Search hits:', results.length, 'with excerpts:', results.filter(r => r.snippet).length);
  if (!results.some(r => r.snippet && r.url)) return app.exit(1);
  if (process.argv.includes('--qwen')) {
    const { cleanResults, withSearchResults, groundedAnswer, evidenceFor, planSearch } = await import('./src/renderer/components/chatSearch.mjs');
    const { createStrata } = require('./src/main/strata');
    const { PROVIDERS } = require('./src/main/ai-models');
    const model = 'qwen4-35b-a3b-ud-iq3_xxs';
    const runtime = createStrata(path.join(process.env.APPDATA, 'chinazes'));
    const rows = evidenceFor(planSearch(query, [], true), cleanResults(results)).pages;
    const state = await runtime.list();
    if (!rows.length || (state.online && !state.loaded.includes(model))) throw Error('Need sources and compatible Strata');
    try {
      if (!state.online) await runtime.change('load', model);
      else {
        const response = await fetch(new URL('/metrics', PROVIDERS.strata.baseUrl), {headers:{Accept:'application/json'}});
        const {live} = await response.json();
        if (live.state !== 'idle' || live.queued) throw Error('Strata busy');
      }
      const messages = withSearchResults([
        {role:'system', content:'Ты Чез. Отвечай по-русски.'},
        {role:'user',content:'Что делает BrowserWindow в Electron? Приведи один факт.'},
      ], rows);
      const signal = AbortSignal.timeout(120000);
      const answer = await runtime.withChat(model, messages, signal, async (history, extra) => {
        const response = await fetch(PROVIDERS.strata.baseUrl + '/chat/completions', {
          method:'POST', redirect:'error', signal, headers:{'Content-Type':'application/json'},
          body:JSON.stringify({model,messages:history,...extra,max_tokens:1800,temperature:0.4}),
        });
        return (await response.json()).choices?.[0]?.message?.content;
      });
      const checked = groundedAnswer(answer || '', rows);
      console.log('Matched evidence:', !!checked, 'citations:', checked?.links.length,
        'answer:', checked?.answer.slice(0,140));
      if (!checked || !checked.links.every(link => rows.some(r => r.url === link.url && r.passage.replace(/\s+/g,' ').includes(link.quote))))
        throw Error('No matching citation');
    } finally { await runtime.close(); }
  }
  app.exit(0);
}).catch(e => { console.error(e.message); app.exit(1); });
