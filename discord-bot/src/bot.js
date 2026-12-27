import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { Music, musicCommands } from './music.js';
import { Updates, registrationForUpdates } from './updates.js';
import { ChezChat } from './chat.js';
import { MediaError } from './sources.js';

const standalone = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (standalone) dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

export class ChezDiscordBot {
  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        ...(process.env.CHEZ_MESSAGE_CONTENT === '1' ? [GatewayIntentBits.MessageContent] : []),
      ],
      allowedMentions: { parse: [], repliedUser: false },
    });

    this.guildId = process.env.DISCORD_GUILD_ID?.trim();
    this.music = new Music();
    this.updates = new Updates(this.client, { guildId:this.guildId });
    this.chat = new ChezChat(this.client, { guildId: this.guildId });
    this.setupEventHandlers();
  }

  setupEventHandlers() {
    this.client.once(Events.ClientReady, () => {
      console.log(`[Chez] Logged in as ${this.client.user.tag}`);
      console.log('[Chez] Web search:', this.chat.search ? 'enabled' : 'disabled');
      this.registerSlashCommands();
      this.updates.start();
    });

    this.client.on(Events.VoiceStateUpdate, (previous, next) => {
      this.music.voiceChanged(previous, next, this.client.user?.id);
    });
    this.client.on(Events.GuildDelete, guild => this.music.stop(guild.id));
    this.client.on(Events.Error, error => console.error('[Chez] Discord:', error.code || error.name));

    this.client.on(Events.Raw, packet => {
      if (packet.t==='INTERACTION_CREATE' && packet.d?.data?.name==='updates')
        console.log('[Updates]',new Date().toISOString(),'gateway received');
    });
    this.client.on(Events.InteractionCreate, async (interaction) => {
      try {
        if (interaction.isChatInputCommand()) await this.handleCommand(interaction);
        else await this.chat.interaction(interaction);
      } catch (error) {
        console.warn('[Chez] Interaction unavailable:', error.code || error.name);
        if (interaction.deferred && !interaction.replied) {
          await interaction.editReply({ content: 'Не удалось выполнить действие.' }).catch(() => {});
        }
      }
    });

    this.client.on(Events.MessageCreate, async message => {
      if (message.author.bot || message.webhookId || !message.guild || !message.content) return;
      try {
        if (await this.updates.mention(message)) return;
        await this.chat.message(message);
      } catch (error) {
        console.warn('[Chez] Message handling failed:', error.code || error.name);
      }
    });
  }

  async registerSlashCommands() {
    const commands = [
      ...musicCommands,
      registrationForUpdates(!!this.guildId),
    ];

    try {
      const guildId = this.guildId;
      const guild = guildId && this.client.guilds.cache.get(guildId);
      if (guildId && !guild) throw Error('Проверь DISCORD_GUILD_ID и приглашение бота на сервер.');
      const manager = guild ? guild.commands : this.client.application.commands;
      const existing = await manager.fetch();
      // Preserve unrelated commands registered for the same application.
      for (const command of commands) {
        const entry = existing.find(c => c.name === command.name && c.type === 1);
        if (!entry) await manager.create(command);
        else if (!entry.equals(command, true)) await manager.edit(entry.id, command);
      }
      const legacy = existing.find(c => c.type === 1 && c.name === 'airi' && c.description === 'AIRI AI assistant commands');
      if (legacy) await manager.delete(legacy.id);
      console.log('[Chez] Slash commands ready:', commands.map(c => '/' + c.name).join(' '));
    } catch (error) {
      console.error('[Chez] Failed to register commands:', error.code || error.message);
    }
  }

  async handleCommand(interaction) {
    try {
      if (!interaction.inCachedGuild()) throw new MediaError('Эта команда доступна только на сервере.');
      if (this.guildId && interaction.guildId !== this.guildId) throw new MediaError('Для этого сервера бот не настроен.');
      if (interaction.commandName === 'updates') return await this.updates.command(interaction);
      if (musicCommands.some(c => c.name === interaction.commandName)) return await this.music.command(interaction);
    } catch (error) {
      const expected = error instanceof MediaError;
      if (!expected) console.error('[Chez] Command failed:', error.code || error.name);
      const content = expected ? error.message : 'Не удалось выполнить команду. Проверь права бота и подключение.';
      if (interaction.deferred || interaction.replied) return interaction.editReply({ content });
      return interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  }

  async start(token = process.env.DISCORD_TOKEN) {
    if (!token) {
      console.error('[Chez] Заполни DISCORD_TOKEN в discord-bot/.env и повтори запуск.');
      return false;
    }

    try {
      await this.client.login(token);
      return true;
    } catch (error) {
      console.error('[Chez] Failed to start:', error.code || error.name);
      await this.stop();
      return false;
    }
  }

  async stop() {
    this.music.stop();
    await Promise.all([this.updates.stop(), this.chat.close()]);
    await this.client.destroy();
  }
}

export { ChezDiscordBot as AIRIDiscordBot };
const bot = new ChezDiscordBot();

if (standalone) {
  const shutdown = async () => { await bot.stop(); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  bot.start().then(ok => { if (!ok) process.exitCode = 1; });
}

export default bot;
