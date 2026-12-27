import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import strataModule from '../../src/main/strata.js';
import modelCatalog from '../../src/main/ai-models.js';

const base = modelCatalog.PROVIDERS.strata.baseUrl;
export const IDLE_MS = 5 * 60_000;

function localStrata() {
  const profile = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'chinazes');
  return strataModule.createStrata(profile, {
    launch(exe, args, options) {
      const env = { ...options.env };
      delete env.DISCORD_TOKEN;
      return spawn(exe, args, { ...options, env });
    },
  });
}

export class BrainError extends Error {}

// Serialize inference and idle checks so a request can never race with a shutdown.
export class LocalBrain {
  constructor({ runtime = localStrata(), model = process.env.CHEZ_MODEL?.trim() || 'qwen4-35b-a3b-ud-iq3_xxs',
    request = fetch } = {}) {
    this.runtime = runtime;
    this.model = model;
    this.request = request;
    this.tail = Promise.resolve();
    this.pending = 0;
    this.closed = false;
    this.owned = false;
  }

  schedule(task) {
    const job = this.tail.then(task);
    this.tail = job.catch(() => {});
    return job;
  }

  ask(messages, { research = false } = {}) {
    if (this.closed || this.pending >= 5) throw new BrainError('У меня сейчас очередь. Напиши ещё раз чуть позже.');
    this.pending++;
    clearTimeout(this.timer);
    return this.schedule(async () => {
      try {
        if (this.closed) throw new BrainError('Чез отключается.');
        const state = await this.runtime.list();
        if (state.error) throw new BrainError('Strata пока недоступна. Проверь сервер на компьютере Чез.');
        if (state.online && !state.loaded.includes(this.model)) {
          throw new BrainError('В Strata сейчас другая модель. Подожду, пока она освободится.');
        }
        if (!state.online) {
          if (!state.models.includes(this.model)) throw new BrainError('Локальная модель Чез не найдена в Strata.');
          await this.runtime.change('load', this.model);
          // Another process could have started the same model during discovery.
          this.owned = true;
          const loaded = await this.runtime.list();
          this.owned = !loaded.external;
          if (this.owned) console.log('[Chez] Strata loaded');
        } else {
          this.owned = !state.external;
        }
        const signal = AbortSignal.timeout(120_000);
        return await this.runtime.withChat(this.model, messages, signal, async history => {
          const response = await this.request(base + '/chat/completions', {
            method: 'POST', redirect: 'error', signal, headers: { 'Content-Type': 'application/json' },
            // A shared Strata instance may expose tools for the owner's web UI only.
            body: JSON.stringify({ model: this.model, messages: history, stream: false, strata_mcp: false,
              max_tokens: research ? 1500 : 550, temperature: research ? 0.15 : 0.6,
              ...(research && { response_format: { type: 'json_object' } }),
              chat_template_kwargs: { enable_thinking: false } }),
          });
          if (!response.ok) throw new Error('Strata HTTP ' + response.status);
          const answer = (await response.json()).choices?.[0]?.message?.content;
          const text = typeof answer === 'string'
            ? answer.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').replace(/^[\s\S]*<\/think>/i, '').trim() : '';
          if (!text) throw new BrainError('Получился пустой ответ. Попробуй переформулировать вопрос.');
          return text;
        });
      } finally {
        this.pending--;
        if (!this.pending && this.owned) this.arm();
      }
    });
  }

  arm(ms = IDLE_MS) {
    if (this.closed || this.pending) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.schedule(() => this.releaseIdle()).catch(() => {
      // Fail closed if the monitor is unavailable, and try again shortly.
      this.arm(30_000);
    }), ms);
    this.timer.unref();
  }

  async releaseIdle() {
    if (this.closed || this.pending || !this.owned) return;
    const state = await this.runtime.list();
    if (state.error) throw new Error('Monitor unavailable');
    if (state.external || !state.loaded.includes(this.model)) {
      this.owned = false;
      return;
    }
    // Chinazes can also be using this instance. Read only timing and queue metadata.
    const response = await this.request(new URL('/metrics', base), {
      headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error('Monitor unavailable');
    const { live, time, requests } = await response.json();
    if (live?.state !== 'idle' || live.queued || live.running || live.waiting || live.admitting) {
      return this.arm(15_000);
    }
    const last = requests?.[0];
    if (last && Number.isFinite(last.time) && Number.isFinite(last.duration_s) && Number.isFinite(time)) {
      const remaining = IDLE_MS - Math.round((time - last.time - last.duration_s) * 1000);
      if (remaining > 0) return this.arm(Math.min(IDLE_MS, Math.max(250, remaining)));
    }
    if (this.pending || this.closed) return;
    await this.runtime.change('unload', this.model);
    this.owned = false;
    console.log('[Chez] Strata unloaded after 5 minutes idle');
  }

  async close() {
    this.closed = true;
    clearTimeout(this.timer);
    await this.tail;
    await this.runtime.close();
  }
}
