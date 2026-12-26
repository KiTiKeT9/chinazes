import {
  AudioPlayerStatus as Audio, VoiceConnectionStatus as Voice, NoSubscriberBehavior,
  createAudioPlayer, entersState, joinVoiceChannel,
} from '@discordjs/voice';
import { setTimeout as wait } from 'node:timers/promises';
import { MediaError, resolveMedia, openAudio } from './sources.js';

const idleMs = 90_000;
export const maxQueue = 50;
const timeout = (fn, ms) => setTimeout(fn, ms).unref();
const audioFailure = () => new MediaError('Не удалось воспроизвести звук. Проверь источник.');

function describe(item) {
  const info = item.media || item.source;
  const duration = Math.floor(Number(info.duration));
  const time = duration > 0 ? ' · ' + Math.floor(duration / 60) + ':' + String(duration % 60).padStart(2, '0') : '';
  return (info.live ? '🔴 В эфире · ' : '') + info.title + time;
}

// Each guild owns one player. Every track has its own cancellation signal so
// delayed FFmpeg exits and late URL resolutions cannot advance another track.
export class VoiceSession {
  constructor(channel, onClose, {
    join = joinVoiceChannel, player = createAudioPlayer({
      behaviors: { noSubscriber: NoSubscriberBehavior.Pause, maxMissedFrames: 150 },
    }), resolve = resolveMedia, open = openAudio, retryDelay = 1500, idle = idleMs,
  } = {}) {
    this.channel = channel;
    this.player = player;
    this.resolve = resolve;
    this.open = open;
    this.retryDelay = retryDelay;
    this.idle = idle;
    this.onClose = onClose;
    this.queue = [];
    this.current = null;
    this.closed = false;
    this.connection = join({
      channelId: channel.id, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true, selfMute: false,
    });
    this.connection.on('error', () => this.close('Ошибка голосового соединения Discord.'));
    this.connection.on(Voice.Destroyed, () => this.close('Соединение с голосовым каналом закрыто.'));
    this.connection.on('stateChange', (_, next) => {
      if (this.closed) return;
      if (next.status === Voice.Ready) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      } else {
        this.reconnectTimer ??= timeout(() => this.close('Discord не восстановил голосовое соединение.'), 20_000);
      }
    });
    this.connection.subscribe(player);
    this.player.on('error', error => {
      if (this.current?.resource === error.resource) this.finish(this.current, audioFailure());
    });
    this.player.on(Audio.Playing, (_, state) => {
      const item = this.current;
      if (!item || state.resource !== item.resource || item.started) return;
      // Node also emits "readable" on EOF, even when FFmpeg produced no packets.
      if (item.resource.playStream.readableLength === 0 && !item.resource.playbackDuration) return;
      clearTimeout(item.startTimer);
      item.started = true;
      item.notify((item.retries ? 'Соединение восстановлено · ' : '▶ ') + describe(item));
    });
    this.player.on(Audio.Idle, previous => {
      const item = this.current;
      if (!item || previous.resource !== item.resource) return;
      const interrupted = !item.started || (item.media.live && !item.resource.playStream.readableEnded);
      this.finish(item, interrupted ? audioFailure() : null);
    });
  }

  enqueue(source, notify) {
    if (this.closed) throw new MediaError('Бот уже вышел из канала. Повтори команду.');
    if (this.queue.length >= maxQueue) throw new MediaError('Очередь заполнена. В ней уже 50 записей.');
    this.queue.push({ source, notify, retries: 0 });
    const position = this.current ? this.queue.length : 0;
    this.advance();
    return position;
  }

  async advance() {
    if (this.closed || this.current) return;
    clearTimeout(this.idleTimer);
    const next = this.queue.shift();
    if (!next) {
      this.idleTimer = timeout(() => this.close(), this.idle);
      return;
    }
    const item = { ...next, controller: new AbortController() };
    const { signal } = item.controller;
    this.current = item;
    try {
      if (item.retries) await wait(this.retryDelay * item.retries, null, { signal });
      if (this.connection.state.status !== Voice.Ready) {
        try {
          await entersState(this.connection, Voice.Ready, AbortSignal.any([signal, AbortSignal.timeout(20_000)]));
        } catch {
          if (!signal.aborted) this.close('Не удалось подключиться к голосовому каналу. Проверь разрешения и сеть.');
          return;
        }
      }
      signal.throwIfAborted();
      item.media = await this.resolve(item.source, signal);
      signal.throwIfAborted();
      if (item.requireLive && !item.media.live) throw new MediaError('Трансляция уже завершилась.');
      item.resource = this.open(item.source, item.media, signal, error => this.finish(item, error));
      item.startTimer = timeout(() => this.finish(item, new MediaError('Источник не передал звук за 20 секунд.')), 20_000);
      this.player.play(item.resource);
    } catch (error) {
      this.finish(item, error);
    }
  }

  finish(item, error) {
    if (!item || this.current !== item) return;
    this.current = null;
    clearTimeout(item.startTimer);
    item.controller.abort();
    this.player.stop(true);
    if (this.closed) return;
    const retryLive = item.media ? item.media.live : item.requireLive;
    if (error && retryLive && item.retries < 2) {
      item.notify('Эфир прервался. Переподключаюсь…');
      this.queue.unshift({ source: item.source, notify: item.notify, requireLive: true, retries: item.retries + 1 });
    } else if (error) {
      item.notify('⚠️ ' + describe(item) + ' — ' + (error instanceof MediaError ? error.message : audioFailure().message));
    }
    this.advance();
  }

  status(withQueue = false) {
    const item = this.current;
    if (!item) return 'Очередь пуста.';
    const state = !item.started ? 'Подготовка' : this.player.state.status === Audio.Paused ? 'На паузе' : 'Сейчас играет';
    const lines = [state + ' · ' + describe(item)];
    if (withQueue) {
      this.queue.slice(0, 10).forEach((entry, i) => lines.push((i + 1) + '. ' + describe(entry)));
      if (this.queue.length > 10) lines.push('Ещё ' + (this.queue.length - 10) + ' в очереди.');
      if (!this.queue.length) lines.push('Дальше очередь пуста.');
    }
    return lines.join('\n');
  }

  control(action) {
    if (action === 'stop') {
      this.close();
      return 'Воспроизведение остановлено. Очередь очищена, бот вышел из канала.';
    }
    const item = this.current;
    if (!item) throw new MediaError('Сейчас ничего не играет.');
    if (action === 'skip') {
      this.finish(item);
      return 'Пропущено · ' + describe(item);
    }
    if (action === 'pause' && this.player.pause()) return '⏸ ' + describe(item);
    if (action === 'resume' && this.player.state.status === Audio.Paused) {
      // A paused HLS manifest becomes stale. Re-open at the live edge.
      if (item.media.live) {
        this.queue.unshift({ source: item.source, notify: item.notify, requireLive: true, retries: 0 });
        this.finish(item);
        return 'Возвращаюсь в прямой эфир…';
      }
      if (this.player.unpause()) return '▶ ' + describe(item);
    }
    throw new MediaError(this.status());
  }

  checkListeners() {
    clearTimeout(this.emptyTimer);
    if (!this.closed && !this.channel.members.some(member => !member.user.bot)) {
      this.emptyTimer = timeout(() => {
        if (!this.channel.members.some(member => !member.user.bot)) this.close();
      }, this.idle);
    }
  }

  close(reason) {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.idleTimer);
    clearTimeout(this.emptyTimer);
    clearTimeout(this.reconnectTimer);
    this.queue.length = 0;
    if (reason) this.current?.notify(reason);
    this.finish(this.current);
    if (this.connection.state.status !== Voice.Destroyed) this.connection.destroy();
    this.onClose();
  }
}
