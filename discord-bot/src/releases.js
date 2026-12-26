import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, MessageFlags, SeparatorBuilder, TextDisplayBuilder,
} from 'discord.js';

const repo = 'KiTiKeT9/chinazes';
const releases = 'https://github.com/' + repo + '/releases';
const api = 'https://api.github.com/repos/' + repo + '/releases';
export const order = (a,b) => a.time - b.time || a.id - b.id;

function normalize(item) {
  const time = Date.parse(item.published_at);
  if (item.draft || item.prerelease || !Number.isFinite(time) || !Number.isSafeInteger(item.id) ||
      !/^v?\d+\.\d+\.\d+$/.test(item.tag_name)) return null;
  const tag = item.tag_name;
  const version = tag.replace(/^v/,'');
  const file = 'Chinazes-Setup-' + version + '.exe';
  return {
    time, id:item.id, tag, version, url:releases + '/tag/' + tag,
    body:typeof item.body === 'string' ? item.body : '',
    setup:item.assets?.some(a=>a.name===file && a.state==='uploaded' && a.size>0)
      ? releases + '/download/' + tag + '/' + file : null,
  };
}

// All guilds share a single unauthenticated GitHub request per poll. Walk
// further back when the oldest saved cursor predates the first page.
export async function loadReleases(since, request=fetch) {
  const found = new Map();
  for (let page=1; page<=10; page++) {
    const res = await request(api+'?per_page=100&page='+page, {
      headers:{'User-Agent':'Chinazes-Discord','Accept':'application/vnd.github+json'},
      redirect:'error', signal:AbortSignal.timeout(12000),
    });
    if (!res.ok) throw Error('GitHub HTTP ' + res.status);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw Error('GitHub returned invalid release list');
    for (const row of rows) {
      const item = normalize(row);
      if (item) found.set(item.id,item);
    }
    if (rows.length<100 || (!since && found.size) || (since && found.has(since.id))) break;
  }
  const items = [...found.values()].sort(order);
  if (!items.length) throw Error('No public stable release');
  return items;
}

function notes(body,limit) {
  const text = body
    .replace(/\r/g,'')
    .replace(/<!--[\s\S]*?-->/g,'')
    .replace(/^#{1,6}\s+(.+)$/gm,'**$1**')
    .replace(/^[-*] /gm,'• ')
    .replace(/@(everyone|here)/gi,'@\u200b$1')
    .replace(/<[@#][!&]?\d+>/g,'')
    .replace(/\n{3,}/g,'\n\n')
    .trim();
  if (!text) return 'Открой релиз на GitHub, чтобы узнать подробности.';
  if (text.length<=limit) return text;
  const preview = text.slice(0,limit-55);
  const boundary = preview.lastIndexOf('\n');
  return (boundary>limit/2 ? preview.slice(0,boundary) : preview.slice(0,preview.lastIndexOf(' ')))
    .trimEnd()+'…\n\nПолный список изменений — на GitHub.';
}

const banner = fileURLToPath(new URL('../chez-banner.png',import.meta.url));

// A short editorial summary for this release. New versions use the actual
// GitHub release notes automatically and can opt into the same short format.
const highlights = {
  '2.0.6': [
    '### ✦  Чез заговорила по-новому',
    'Попробуй **Мио, Аки и Юну**. Чез меняет интонацию по ходу разговора. Настроение и выразительность можно настроить вручную.',
    '-# AI Chat → Профиль → Синтез речи → Silero',
    '',
    '**Локальные модели**\nЗагружай и выгружай Qwen4 APEX прямо в Chinazes. Для Strata можно выбрать контекст 32K, 64K или 128K.',
    '',
    '**TikTok**\nПоявилось отдельное подключение. Автозапуск TikTok и YouTube Shorts теперь настраивается независимо.',
    '',
    '**Музыка в Discord**\nЧез умеет ставить в очередь локальные треки, видео и эфиры YouTube. Зайди в голосовой канал и попробуй `/play`.',
  ].join('\n'),
};

export function announcement(release, embeds=true, attach=false) {
  const title = 'Chinazes ' + release.version;
  const buttons = [new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Релиз на GitHub').setURL(release.url)];
  if (release.setup) buttons.push(new ButtonBuilder().setStyle(ButtonStyle.Link)
    .setLabel('Скачать для Windows').setURL(release.setup));
  const message = {allowedMentions:{parse:[]}, components:[new ActionRowBuilder().addComponents(buttons)]};
  if (embeds && attach && existsSync(banner)) {
    const text = content=>new TextDisplayBuilder().setContent(content);
    const date = Math.floor(release.time/1000);
    const card = new ContainerBuilder().setAccentColor(0xf49b87)
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL('attachment://chez-banner.png')
          .setDescription('Чез в наушнике на фоне вечернего города')
      ))
      .addTextDisplayComponents(text('## '+title+'\n-# Вышло обновление   •   <t:'+date+':D>'))
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text(highlights[release.version] || notes(release.body,2800)))
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text('-# Уже пользуешься Chinazes? Проверь обновления в приложении.'))
      .addActionRowComponents(message.components[0]);
    return {flags:MessageFlags.IsComponentsV2, allowedMentions:{parse:[]}, components:[card],
      files:[{attachment:banner,name:'chez-banner.png'}]};
  }
  if (embeds) {
    message.embeds = [{
      color:0xf49b87, title, url:release.url, description:notes(release.body,3900),
      footer:{text:'Чез  •  Обновления Chinazes'}, timestamp:new Date(release.time).toISOString(),
    }];
  } else {
    message.content = '## ' + title + '\n' + notes(release.body,1850);
    message.flags = MessageFlags.SuppressEmbeds;
  }
  return message;
}

export function nonceFor(channelId, releaseId) {
  return createHash('sha256').update(channelId+':'+releaseId).digest('hex').slice(0,24);
}
