const { performance } = require('node:perf_hooks');

function ollamaMessages(messages) {
  return messages.map(({ role, content }) => {
    if (!Array.isArray(content)) return { role, content };
    const images = content
      .filter((p) => p.type === 'image_url')
      .map((p) => {
        const data = /^data:image\/[\w.+-]+;base64,(.+)$/i.exec(p.image_url?.url);
        if (!data) throw Error('Ollama принимает изображения, прикреплённые с компьютера.');
        return data[1];
      });
    return {
      role,
      content: content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n'),
      ...(images.length && { images }),
    };
  });
}

// Interpret only a leading think block, even when its delimiters cross packet boundaries.
function splitThinking(emit) {
  let mode = 'start',
    buffer = '';
  return (text, final = false) => {
    if (mode === 'answer') return emit(text, '');
    buffer += text;
    if (mode === 'start') {
      const prefix = buffer.trimStart();
      if (!final && '<think>'.startsWith(prefix) && prefix !== '<think>') return;
      if (!prefix.startsWith('<think>')) {
        mode = 'answer';
        return emit(buffer, '');
      }
      buffer = prefix.slice(7);
      mode = 'thought';
    }
    const end = '</think>';
    const index = buffer.indexOf(end);
    if (index >= 0) {
      mode = 'answer';
      emit('', buffer.slice(0, index));
      emit(buffer.slice(index + end.length).trimStart(), '');
      buffer = '';
      return;
    }
    let keep = 0;
    if (!final) for (let n = 1; n < end.length; n++) if (buffer.endsWith(end.slice(0, n))) keep = n;
    emit('', buffer.slice(0, buffer.length - keep));
    buffer = buffer.slice(buffer.length - keep);
  };
}

async function* packets(body, native) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line === 'data: [DONE]') return;
      if (native || line.startsWith('data:')) {
        const data = native ? line : line.slice(5).trim();
        if (data && data !== '[DONE]') yield JSON.parse(data);
      }
    }
  }
  const tail = (buffer + decoder.decode()).trim();
  if (native || tail.startsWith('data:')) {
    const data = native ? tail : tail.slice(5).trim();
    if (data && data !== '[DONE]') yield JSON.parse(data);
  }
}

// A fallback estimate, never count network packets as tokens.
const estimate = (text) => Buffer.byteLength(text, 'utf8') / 3.6;
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : undefined);

async function readStream(body, { provider, messages, onChunk, now = () => performance.now() }) {
  let first, last, thoughtStart, thoughtEnd, lastUpdate, actualRate, input, output, reasoning;
  let cached, prefill, accepted;
  let estimatedOutput = 0;
  const estimatedInput = Math.ceil(
    messages.reduce(
      (n, m) =>
        n +
        4 +
        estimate(
          typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join(''),
        ),
      0,
    ),
  );
  const stats = () => {
    const elapsed = (last - first) / 1000;
    const generated = output ?? Math.ceil(estimatedOutput);
    return {
      input: input ?? estimatedInput,
      estimatedInput: input == null,
      output: generated,
      estimatedOutput: output == null,
      reasoning,
      rate: actualRate ?? (elapsed >= 0.2 && generated > 1 ? (generated - 1) / elapsed : undefined),
      estimatedRate: !actualRate,
      ...(provider==='strata'?{cached,prefill,accepted}:{}),
      thoughtMs: thoughtStart == null ? undefined : Math.round((thoughtEnd ?? last) - thoughtStart),
    };
  };
  const emit = (delta, thought) => {
    if (!delta && !thought) return;
    last = now();
    first ??= last;
    if (thought) thoughtStart ??= last;
    if (delta && thoughtStart != null) thoughtEnd ??= last;
    estimatedOutput += estimate(delta) + estimate(thought);
    const update = lastUpdate == null || last - lastUpdate >= 300;
    if (update) lastUpdate = last;
    onChunk({ delta, thought, ...(update && { stats: stats() }) });
  };
  const split = splitThinking(emit);
  for await (const j of packets(body, provider === 'ollama')) {
    if (j.error) throw Error(String(j.error.message || j.error).slice(0, 300));
    if (provider === 'gemini') {
      for (const p of j.candidates?.[0]?.content?.parts || []) {
        if (!p.thought && typeof p.text === 'string') emit(p.text, '');
      }
      const usage = j.usageMetadata;
      if (usage) {
        input = count(usage.promptTokenCount) ?? input;
        reasoning = count(usage.thoughtsTokenCount) ?? reasoning;
        if (count(usage.candidatesTokenCount) != null) output = usage.candidatesTokenCount + (reasoning || 0);
      }
      continue;
    }
    const native = provider === 'ollama';
    const delta = (native ? j.message : j.choices?.[0]?.delta) || {};
    const thought = delta.reasoning_content || delta.reasoning || delta.thinking;
    if (typeof thought === 'string') emit('', thought);
    if (typeof delta.content === 'string') split(delta.content);
    const usage = j.usage || j.x_groq?.usage;
    input = count(native ? j.prompt_eval_count : usage?.prompt_tokens) ?? input;
    output = count(native ? j.eval_count : usage?.completion_tokens) ?? output;
    reasoning = count(usage?.completion_tokens_details?.reasoning_tokens) ?? reasoning;
    if(provider==='strata') {
      const t=j.timings;
      cached=count(usage?.prompt_tokens_details?.cached_tokens)??count(t?.cache_n)??cached;
      if(Number.isFinite(t?.prompt_per_second)&&t.prompt_per_second>0) prefill=t.prompt_per_second;
      if(Number.isFinite(t?.predicted_per_second)&&t.predicted_per_second>0) actualRate=t.predicted_per_second;
      if(count(t?.draft_n)&&count(t?.draft_n_accepted)!=null) accepted=t.draft_n_accepted/t.draft_n;
    }
    const rate =
      native && j.eval_duration > 0 ? (j.eval_count * 1e9) / j.eval_duration : j.stats?.tokens_per_second;
    if (Number.isFinite(rate) && rate > 0) actualRate = rate;
  }
  split('', true);
  return stats();
}

module.exports = { readStream, ollamaMessages };
