const { PROVIDERS } = require('./ai-models');
const os = require('node:os');

const contexts = [32768, 65536, 131072];
const defaults = Object.freeze({ context: 65536, thinking: 'full' });
function preferences(value) {
  if (!contexts.includes(value?.context) || !['full', 'fast', 'auto'].includes(value.thinking))
    throw Error('Выбери контекст и режим размышлений Strata.');
  return {context:value.context, thinking:value.thinking};
}

// Never remove reasoning for a substantial request automatically.
function thinkingFor(mode, messages) {
  if (mode !== 'auto') return mode !== 'fast';
  const text = messages.at(-1)?.content;
  return typeof text !== 'string' || !/^\s*(?:привет(?:,? чез)?|как дела|спасибо|доброе утро|добрый (?:день|вечер)|пока|здравствуй(?:те)?|hi|hello|thanks|bye)[\s.!?…]*$/iu.test(text);
}

function textOf(msg) {
  return typeof msg.content === 'string' ? msg.content :
    (msg.content || []).map(p => p.type === 'text' ? p.text : '').join('\n');
}
const countImages = msg => Array.isArray(msg.content) ? msg.content.filter(p=>p.type==='image_url').length : 0;

// Bound the request before asking the local tokenizer. Its count endpoint uses
// the Messages format. Count text there and budget separately for projections.
async function fitHistory(messages, model, limit, request, signal) {
  if (!Number.isSafeInteger(limit) || limit<1024 || !messages.length) return {messages, omitted:0};
  const reserve=Math.min(4096,Math.floor(limit/4));
  const budget=limit-reserve-128;
  const start=messages.findIndex(m=>m.role!=='system');
  if (start<0) return {messages, omitted:0};
  const system=messages.slice(0,start);
  const candidates=[];
  for(let i=start;i<messages.length;i++) if(messages[i].role==='user') candidates.push(i);
  if (!candidates.length || candidates.at(-1)!==messages.length-1) return {messages,omitted:0};
  let tokenizer=true;
  const sizes=messages.map(m=>Buffer.byteLength(textOf(m),'utf8')+16+countImages(m)*1152);
  const head=sizes.slice(0,start).reduce((n,v)=>n+v,0);
  const suffix=[...sizes,0];
  for (let i=messages.length-1;i>=start;i--) suffix[i]+=suffix[i+1];
  async function fits(i) {
    if(head+suffix[i]<=budget) return true;
    if(!tokenizer) return false;
    signal?.throwIfAborted();
    const chunk=messages.slice(i);
    const imageTokens=chunk.reduce((n,m)=>n+countImages(m)*1152,0);
    if (imageTokens>=budget) return false;
    try {
      const timeout=AbortSignal.timeout(4500);
      const res=await request(PROVIDERS.strata.baseUrl+'/messages/count_tokens',{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
        signal:signal?AbortSignal.any([signal,timeout]):timeout,
        body:JSON.stringify({model,system:system.map(textOf).join('\n'),
          messages:chunk.map(m=>({role:m.role,content:textOf(m)||' '}))})
      });
      const n=res.ok && (await res.json()).input_tokens;
      if(Number.isSafeInteger(n)&&n>0) return n+imageTokens<=budget;
    } catch { signal?.throwIfAborted(); }
    tokenizer=false;
    return false;
  }
  let lo=0,hi=candidates.length-1;
  if(!(await fits(candidates[lo]))) {
    if(lo===hi || !(await fits(candidates[hi])))
      throw Error('Запрос не помещается в доступный контекст с запасом на ответ. Выбери большее окно Strata или сократи сообщение.');
    while(hi-lo>1){
      const mid=Math.floor((hi+lo)/2);
      if(await fits(candidates[mid])) hi=mid;
      else lo=mid;
    }
    lo=hi;
  }
  const index=candidates[lo];
  return {messages:[...system,...messages.slice(index)],omitted:index-start};
}

// Return system totals only. The monitor response also contains other requests.
async function hardware(request) {
  const res=await request(new URL('/metrics',PROVIDERS.strata.baseUrl).href,
    {headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(1800)});
  if(!res.ok) throw Error('Нет данных мониторинга.');
  const {hardware:h,engine}=await res.json();
  const size=n=>Number.isFinite(n)&&n>=0?n:undefined;
  return {ramUsed:size(h?.ram_used)??os.totalmem()-os.freemem(),ramTotal:size(h?.ram_total)??os.totalmem(),
    gpuUsed:size(h?.gpu_mem_used),gpuTotal:size(h?.gpu_mem_total),gpuUtil:size(h?.gpu_util),
    mtp:size(engine?.mtp_max),block:size(engine?.prefill_cap)};
}
module.exports={defaults,preferences,thinkingFor,fitHistory,hardware};
