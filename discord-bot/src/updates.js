import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ApplicationCommandOptionType as Option, ApplicationIntegrationType, ChannelType, InteractionContextType, MessageFlags,
  PermissionFlagsBits as Perm,
} from 'discord.js';
import { announcement, loadReleases, nonceFor, order } from './releases.js';

const types = [ChannelType.GuildText,ChannelType.GuildAnnouncement];
const stateFile = fileURLToPath(new URL('../.data/releases.json',import.meta.url));
const interval = 5*60*1000;
const privateReply = {flags:MessageFlags.Ephemeral, allowedMentions:{parse:[]}};
const cursor = ({time,id,tag}) => ({time,id,tag});
class SettingsError extends Error {}

export const updateCommand = {
  name:'updates', description:'Настройки объявлений Chinazes для управляющих сервером',
  // Allow discovery through the normal channel picker. Check ManageGuild on
  // every invocation, before deferring, fetching release notes or writing.
  defaultMemberPermissions:null,
  // Configuring a server requires its installed bot, even if the same app
  // also has a user install. Never route this command through a user install.
  integrationTypes:[ApplicationIntegrationType.GuildInstall],
  contexts:[InteractionContextType.Guild],
  options:[
    {type:Option.Subcommand, name:'set', description:'Включить объявления здесь или в выбранном канале и опубликовать последний релиз',
      options:[
        {type:Option.Channel, name:'channel', description:'Канал для объявлений. Если не указан, используется текущий канал', channelTypes:types, required:false},
        {type:Option.Boolean, name:'latest', description:'Опубликовать последний релиз сейчас? По умолчанию да'},
      ]},
    {type:Option.Subcommand, name:'preview', description:'Посмотреть последнее объявление, не отправляя его в канал'},
    {type:Option.Subcommand, name:'status', description:'Узнать выбранный канал и последнюю опубликованную версию'},
    {type:Option.Subcommand, name:'off', description:'Отключить объявления на этом сервере'},
  ],
};

export function registrationForUpdates(guildOnly) {
  if (!guildOnly) return updateCommand;
  // Discord accepts installation and context fields only on global commands.
  const {integrationTypes,contexts,...command}=updateCommand;
  return command;
}

function checkChannel(guild, channel) {
  if (!channel || channel.guildId!==guild.id || !types.includes(channel.type))
    throw new SettingsError('Выбери текстовый канал или канал объявлений на этом сервере.');
  const permissions = channel.permissionsFor(guild.members.me);
  if (!permissions?.has([Perm.ViewChannel,Perm.SendMessages]))
    throw new SettingsError('Дай Чез права «Просматривать канал» и «Отправлять сообщения» в выбранном канале.');
  return permissions.has(Perm.EmbedLinks);
}

export class Updates {
  constructor(client, {file=stateFile, load=loadReleases, guildId}={}) {
    this.client=client;
    this.file=file;
    this.load=load;
    this.guildId=guildId;
    this.queue=Promise.resolve();
    this.errors=new Map();
  }

  async restore() {
    if (this.rows) return;
    try {
      const data=JSON.parse(await readFile(this.file,'utf8'));
      if (data.version!==1 || !Array.isArray(data.servers)) throw Error('Invalid subscriptions');
      const rows=new Map();
      for (const row of data.servers) {
        if (!/^\d+$/.test(row.guildId) || !/^\d+$/.test(row.channelId) ||
          !Number.isSafeInteger(row.cursor?.id) || !Number.isSafeInteger(row.cursor?.time))
          throw Error('Invalid subscription');
        rows.set(row.guildId,row);
      }
      this.rows=rows;
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      this.rows=new Map();
    }
  }

  // Change the file atomically and serialize settings changes with publishing.
  async save(row) {
    const rows=new Map(this.rows);
    rows.set(row.guildId,row);
    await mkdir(dirname(this.file),{recursive:true});
    const temp=this.file+'.tmp';
    await writeFile(temp,JSON.stringify({version:1,servers:[...rows.values()]},null,2),{mode:0o600});
    await rename(temp,this.file);
    this.rows=rows;
  }

  serial(fn) {
    const task=this.queue.then(async()=>{ await this.restore(); return fn(); });
    this.queue=task.catch(()=>{});
    return task;
  }

  async feed(since) {
    try { return await this.load(since); }
    catch { throw new SettingsError('GitHub сейчас недоступен. Попробуй позже.'); }
  }

  start() {
    if (this.timer) return;
    const check=()=>{
      if (!this.client.isReady() || this.running) return;
      this.running=this.poll().catch(error=>console.warn('[Updates]',error instanceof SettingsError?error.message:error.name))
        .finally(()=>{this.running=null;});
    };
    this.timer=setInterval(check,interval);
    this.timer.unref();
    check();
  }

  stop() {
    clearInterval(this.timer);
    this.timer=null;
    return this.queue;
  }

  poll() {
    return this.serial(async()=>{
      const active=[...this.rows.values()].filter(row=>row.enabled &&
        (!this.guildId || this.guildId===row.guildId) && this.client.guilds.cache.has(row.guildId));
      if (!active.length) return;
      const oldest=active.map(row=>row.cursor).sort(order)[0];
      const releases=await this.feed(oldest);
      for (const row of active) {
        const items=releases.filter(r=>order(r,row.cursor)>0 || row.pending===r.id);
        if (!items.length) continue;
        await this.publish(row,items);
      }
    });
  }

  async publish(row,items) {
    try {
      const guild=this.client.guilds.cache.get(row.guildId);
      const channel=await guild.channels.fetch(row.channelId);
      const embeds=checkChannel(guild,channel);
      const attach=channel.permissionsFor(guild.members.me).has(Perm.AttachFiles);
      for (const release of items) {
        const msg=await channel.send({...announcement(release,embeds,attach),
          nonce:nonceFor(row.channelId,release.id), enforceNonce:true});
        // On send failure leave the old cursor in place and retry next poll.
        row={...row, cursor:cursor(release), pending:null, posted:release.tag, messageId:msg.id};
        await this.save(row);
      }
      this.errors.delete(row.guildId);
      return true;
    } catch (error) {
      this.errors.set(row.guildId,error instanceof SettingsError?error.message:
        'Не удалось отправить объявление. Проверь доступ к каналу. Повторю через 5 минут.');
      console.warn('[Updates] Delivery pending:',error.code || error.name);
      return false;
    }
  }

  async configure(guild,channel,latest=true) {
    if (this.guildId && this.guildId!==guild.id) throw new SettingsError('Этот сервер не подключён.');
    checkChannel(guild,channel);
    const previous=this.rows.get(guild.id);
    if (previous?.enabled && previous.channelId===channel.id && !latest)
      return 'Объявления уже включены в <#'+channel.id+'>.';
    const feed=await this.feed(previous?.enabled?previous.cursor:undefined);
    const last=feed.at(-1);
    const same=previous?.channelId===channel.id;
    const posted=same?previous.posted:null;
    const sendLatest=latest && last.tag!==posted;
    const row={guildId:guild.id,channelId:channel.id,enabled:true,
      cursor:cursor(last),pending:sendLatest?last.id:null,posted,messageId:same?previous.messageId:null};
    await this.save(row);
    this.errors.delete(guild.id);
    let reply='Новые релизы Chinazes будут выходить в <#'+channel.id+'>.';
    if (sendLatest) {
      const delivered=await this.publish(row,[last]);
      reply+=' '+(delivered?'Опубликована версия '+last.version+'.':this.errors.get(guild.id));
    } else if (posted===last.tag) reply+=' Последний релиз уже опубликован.';
    return reply;
  }

  // Discord delivers direct bot mentions even without the Message Content
  // intent. Never infer a target from an arbitrary message, reply or link.
  async mention(message) {
    if (!message.guild || !message.member || message.author?.bot || message.webhookId ||
        (this.guildId && this.guildId!==message.guild.id)) return false;
    const command=/^<@!?(\d+)>\s+(?:обновления\s+включить|updates\s+set)$/iu.exec(message.content.trim());
    if (!command || command[1]!==this.client.user?.id) return false;
    const {guild,channel,member}=message;
    const reply=content=>message.reply({content,allowedMentions:{parse:[],repliedUser:false}});
    console.log('[Updates]',new Date().toISOString(),'mention received');
    try {
      if (!member.permissions?.has(Perm.ManageGuild) ||
          !channel.permissionsFor(member)?.has([Perm.ViewChannel,Perm.SendMessages,Perm.UseApplicationCommands]))
        throw new SettingsError('Нужны права «Управлять сервером» и «Использовать команды приложений» в этом канале.');
      checkChannel(guild,channel);
      const result=await this.serial(async()=>{
        const previous=this.rows.get(guild.id)?.messageId;
        const info=await this.configure(guild,channel,true);
        const current=this.rows.get(guild.id)?.messageId;
        return current && current!==previous ? null : info;
      });
      if (result) await reply(result);
      console.log('[Updates]',new Date().toISOString(),'mention completed');
    } catch (error) {
      console.warn('[Updates] mention failed',error.code || error.name);
      if (error instanceof SettingsError) await reply(error.message);
    }
    return true;
  }

  async command(interaction) {
    const action=interaction.options.getSubcommand();
    console.log('[Updates]',new Date().toISOString(),action,'received');
    if (!interaction.inCachedGuild() || !interaction.memberPermissions?.has(Perm.ManageGuild))
      return interaction.reply({...privateReply,content:'Нужно право «Управлять сервером».'});
    const guild=interaction.guild;
    if (this.guildId && this.guildId!==guild.id)
      return interaction.reply({...privateReply,content:'Этот сервер не подключён.'});
    await interaction.deferReply({flags:MessageFlags.Ephemeral});
    let response;
    try {
      if (action==='preview') {
        const last=(await this.feed()).at(-1);
        response=announcement(last,true,interaction.appPermissions?.has(Perm.AttachFiles)??false);
      } else {
        response=await this.serial(async()=>{
          const row=this.rows.get(guild.id);
          if (action==='set') {
            // An omitted option means "here". Never redirect an explicit
            // target to another channel when its resolved data is missing.
            const target=interaction.options.getChannel('channel') ??
              (interaction.options.get?.('channel') ? null : interaction.channel);
            if (!target?.id || (target.guildId && target.guildId!==guild.id))
              throw new SettingsError('Выбери доступный канал на этом сервере.');
            const channel=await guild.channels.fetch(target.id);
            checkChannel(guild,channel);
            if (!channel.permissionsFor(interaction.member)?.has([Perm.ViewChannel,Perm.SendMessages]))
              throw new SettingsError('Выбери канал, в который ты можешь писать.');
            return this.configure(guild,channel,interaction.options.getBoolean('latest')??true);
          }
          if (!row?.enabled) return 'Объявления выключены. Выбери канал через /updates set.';
          if (action==='off') {
            await this.save({...row,enabled:false,pending:null});
            this.errors.delete(guild.id);
            return 'Объявления об обновлениях отключены на этом сервере.';
          }
          return ['Канал <#'+row.channelId+'> · проверка раз в 5 минут.',
            row.posted?'Последняя публикация — '+row.posted+'.':'Публикаций пока нет.',
            this.errors.get(guild.id)].filter(Boolean).join('\n');
        });
      }
    } catch (error) {
      console.warn('[Updates]',action,'failed',error.code || error.name);
      response=error instanceof SettingsError?error.message:
        [10003,50001,50013].includes(error.code)?'Чез не видит выбранный канал. Проверь его права просмотра и отправки сообщений.':
        'Не удалось сохранить настройки. Проверь папку .data бота.';
    }
    await interaction.editReply(typeof response==='string'?{content:response,allowedMentions:{parse:[]}}:response);
    console.log('[Updates]',new Date().toISOString(),action,'replied');
  }
}
