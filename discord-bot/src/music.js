import { ApplicationCommandOptionType as Option, ChannelType, MessageFlags, PermissionFlagsBits as Perm } from 'discord.js';
import { VoiceSession } from './player.js';
import { MediaError, selectSource } from './sources.js';

export const musicCommands = [
  { name: 'play', description: 'Включить звук YouTube, прямой эфир или трек из файла', options: [
    { name: 'query', description: 'Ссылка YouTube или название в локальной библиотеке', type: Option.String, max_length: 512 },
    { name: 'file', description: 'Аудиофайл из Discord до 50 МБ', type: Option.Attachment },
  ] },
  { name: 'pause', description: 'Поставить воспроизведение на паузу' },
  { name: 'resume', description: 'Продолжить трек или вернуться в прямой эфир' },
  { name: 'skip', description: 'Перейти к следующей записи' },
  { name: 'queue', description: 'Показать очередь этого сервера' },
  { name: 'nowplaying', description: 'Показать текущий трек или эфир' },
  { name: 'stop', description: 'Остановить плеер, очистить очередь и выйти из канала' },
];

export function voiceChannel(interaction, session) {
  const guild = interaction.guild;
  const channel = guild.voiceStates.cache.get(interaction.user.id)?.channel;
  if (channel?.type !== ChannelType.GuildVoice) throw new MediaError('Сначала зайди в обычный голосовой канал.');
  if (session && session.channel.id !== channel.id) {
    throw new MediaError('Управлять музыкой можно только из голосового канала бота.');
  }
  if (!session) {
    const me = guild.members.me;
    if (!me || !channel.permissionsFor(me)?.has([Perm.ViewChannel, Perm.Connect, Perm.Speak])) {
      throw new MediaError('Боту нужны права видеть голосовой канал, подключаться и говорить.');
    }
    if (channel.full && !channel.permissionsFor(me).has(Perm.MoveMembers)) {
      throw new MediaError('В голосовом канале нет свободных мест.');
    }
  }
  return channel;
}

export class Music {
  constructor(create = (channel, done) => new VoiceSession(channel, done)) {
    this.sessions = new Map();
    this.create = create;
  }

  async command(interaction) {
    const { guildId, commandName: action, options } = interaction;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const answer = content => interaction.editReply({ content, allowedMentions: { parse: [] } });
    if (action === 'play') {
      const source = await selectSource(options.getString('query'), options.getAttachment('file'));
      // Re-check the channel after async file lookup in case another user started first.
      let session = this.sessions.get(guildId);
      const channel = voiceChannel(interaction, session);
      if (!session) {
        session = this.create(channel, () => this.sessions.delete(guildId));
        this.sessions.set(guildId, session);
      }
      const textChannel = interaction.channel;
      const notify = content => {
        const payload = { content, allowedMentions: { parse: [] } };
        // An interaction token expires after 15 minutes. Long queues use the channel itself.
        const send = textChannel?.isSendable() ? textChannel.send(payload) : Promise.reject();
        send.catch(() => interaction.followUp({ ...payload, flags: MessageFlags.Ephemeral })).catch(() => {});
      };
      const position = session.enqueue(source, notify);
      return answer((position ? 'В очереди №' + position : 'Подключаю источник') + ' · ' + source.title);
    }
    const session = this.sessions.get(guildId);
    if (!session) return answer('Плеер свободен. Начни с /play.');
    voiceChannel(interaction, session);
    if (action === 'queue' || action === 'nowplaying') return answer(session.status(action === 'queue'));
    return answer(session.control(action));
  }

  voiceChanged(previous, next, botId) {
    const session = this.sessions.get(next.guild.id);
    if (!session) return;
    if (next.id === botId && next.channelId !== session.channel.id) {
      session.close('Бот отключён или перемещён из голосового канала.');
    } else if (previous.channelId === session.channel.id || next.channelId === session.channel.id) {
      session.checkListeners();
    }
  }

  stop(guildId) {
    if (guildId) this.sessions.get(guildId)?.close();
    else for (const session of this.sessions.values()) session.close();
  }
}
