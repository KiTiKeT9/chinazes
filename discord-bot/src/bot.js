import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { Music, musicCommands } from './music.js';
import { MediaError } from './sources.js';

const standalone = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (standalone) dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

export class AIRIDiscordBot {
  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        ...(process.env.AIRI_MESSAGE_CONTENT === '1' ? [GatewayIntentBits.MessageContent] : []),
      ],
      allowedMentions: { parse: [], repliedUser: false },
    });

    this.guildId = process.env.DISCORD_GUILD_ID?.trim();
    this.music = new Music();
    this.userConversations = new Map();
    this.autoReplyEnabled = new Set();
    
    this.setupEventHandlers();
  }

  setupEventHandlers() {
    this.client.once(Events.ClientReady, () => {
      console.log(`[AIRI Bot] Logged in as ${this.client.user.tag}`);
      this.registerSlashCommands();
    });

    this.client.on(Events.VoiceStateUpdate, (previous, next) => {
      this.music.voiceChanged(previous, next, this.client.user?.id);
    });
    this.client.on(Events.GuildDelete, guild => this.music.stop(guild.id));
    this.client.on(Events.Error, error => console.error('[AIRI Bot] Discord:', error.code || error.name));

    this.client.on(Events.InteractionCreate, async (interaction) => {
      if (!interaction.isChatInputCommand()) return;
      await this.handleCommand(interaction).catch(error => {
        console.warn('[AIRI Bot] Interaction expired or unavailable:', error.code || error.name);
      });
    });

    this.client.on('messageCreate', async (message) => {
      // Ignore bot messages and DMs
      if (message.author.bot || !message.guild || !message.content) return;
      
      await this.handleMessage(message);
    });
  }

  async registerSlashCommands() {
    const commands = [
      ...musicCommands,
      {
        name: 'airi',
        description: 'AIRI AI assistant commands',
        options: [
          {
            name: 'status',
            description: 'Check AIRI status',
            type: 1, // SUB_COMMAND
          },
          {
            name: 'enable',
            description: 'Enable auto-replies in this channel',
            type: 1,
            options: [
              {
                name: 'channel',
                description: 'Channel to enable (default: current)',
                type: 7, // CHANNEL
                required: false,
              },
            ],
          },
          {
            name: 'disable',
            description: 'Disable auto-replies in this channel',
            type: 1,
            options: [
              {
                name: 'channel',
                description: 'Channel to disable (default: current)',
                type: 7,
                required: false,
              },
            ],
          },
          {
            name: 'ask',
            description: 'Ask AIRI a question',
            type: 1,
            options: [
              {
                name: 'question',
                description: 'Your question',
                type: 3, // STRING
                required: true,
              },
            ],
          },
          {
            name: 'settings',
            description: 'View AIRI settings for this server',
            type: 1,
          },
        ],
      },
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
      console.log('[AIRI Bot] Slash commands ready:', commands.map(c => '/' + c.name).join(' '));
    } catch (error) {
      console.error('[AIRI Bot] Failed to register commands:', error.code || error.message);
    }
  }

  async handleCommand(interaction) {
    try {
      if (!interaction.inCachedGuild()) throw new MediaError('Эта команда доступна только на сервере.');
      if (this.guildId && interaction.guildId !== this.guildId) throw new MediaError('Для этого сервера бот не настроен.');
      if (interaction.commandName !== 'airi') {
        if (musicCommands.some(c => c.name === interaction.commandName)) return await this.music.command(interaction);
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      switch (subcommand) {
        case 'status':
          await this.cmdStatus(interaction);
          break;
        case 'enable':
          await this.cmdEnable(interaction);
          break;
        case 'disable':
          await this.cmdDisable(interaction);
          break;
        case 'ask':
          await this.cmdAsk(interaction);
          break;
        case 'settings':
          await this.cmdSettings(interaction);
          break;
      }
    } catch (error) {
      const expected = error instanceof MediaError;
      if (!expected) console.error('[AIRI Bot] Command failed:', error.code || error.name);
      const content = expected ? error.message : 'Не удалось выполнить команду. Проверь права бота и подключение.';
      if (interaction.deferred || interaction.replied) return interaction.editReply({ content });
      return interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  }

  async cmdStatus(interaction) {
    const status = {
      online: this.client.user?.presence?.status !== 'offline',
      autoReplyChannels: this.autoReplyEnabled.size,
      totalGuilds: this.client.guilds.cache.size,
    };

    const embed = {
      color: 0x00ff88,
      title: '🤖 AIRI Status',
      fields: [
        { name: 'Status', value: status.online ? '🟢 Online' : '🔴 Offline', inline: true },
        { name: 'Auto-Reply Channels', value: String(status.autoReplyChannels), inline: true },
        { name: 'Servers', value: String(status.totalGuilds), inline: true },
      ],
      timestamp: new Date().toISOString(),
    };

    await interaction.reply({ embeds: [embed] });
  }

  async cmdEnable(interaction) {
    // Check permissions
    if (!interaction.memberPermissions?.has('ManageChannels')) {
      return interaction.reply({
        content: '❌ You need "Manage Channels" permission to use this command.',
        ephemeral: true,
      });
    }

    const channel = interaction.options.getChannel('channel') || interaction.channel;
    this.autoReplyEnabled.add(channel.id);

    await interaction.reply({
      content: `✅ Auto-replies enabled for <#${channel.id}>. AIRI will now respond to messages in this channel.`,
    });

    // Notify Chinazes main process
    this.notifyBridge('channel:enabled', { channelId: channel.id, guildId: interaction.guildId });
  }

  async cmdDisable(interaction) {
    if (!interaction.memberPermissions?.has('ManageChannels')) {
      return interaction.reply({
        content: '❌ You need "Manage Channels" permission to use this command.',
        ephemeral: true,
      });
    }

    const channel = interaction.options.getChannel('channel') || interaction.channel;
    this.autoReplyEnabled.delete(channel.id);

    await interaction.reply({
      content: `✅ Auto-replies disabled for <#${channel.id}>.`,
    });

    this.notifyBridge('channel:disabled', { channelId: channel.id, guildId: interaction.guildId });
  }

  async cmdAsk(interaction) {
    const question = interaction.options.getString('question');
    
    await interaction.deferReply();

    try {
      // Send to Chinazes/AIRI for processing
      const response = await this.requestAIRIResponse({
        type: 'direct_question',
        userId: interaction.user.id,
        username: interaction.user.username,
        question,
        source: 'discord',
      });

      await interaction.editReply({
        content: response || '🤔 I\'m not sure how to answer that.',
      });
    } catch (error) {
      console.error('[AIRI Bot] Ask error:', error);
      await interaction.editReply({
        content: '❌ Failed to get a response. Please try again.',
      });
    }
  }

  async cmdSettings(interaction) {
    const guildChannels = Array.from(this.autoReplyEnabled)
      .filter(id => interaction.guild.channels.cache.has(id))
      .map(id => `<#${id}>`)
      .join(', ') || 'None';

    const embed = {
      color: 0x0099ff,
      title: '⚙️ AIRI Settings',
      fields: [
        { name: 'Auto-Reply Channels', value: guildChannels || 'None configured' },
        { name: 'Server ID', value: interaction.guildId },
      ],
      timestamp: new Date().toISOString(),
    };

    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  async handleMessage(message) {
    // Check if auto-replies enabled for this channel
    if (this.guildId && message.guildId !== this.guildId) return;
    if (!this.autoReplyEnabled.has(message.channelId)) return;

    // Check if message mentions the bot or contains @airi
    const content = message.content.toLowerCase();
    const isMention = message.mentions.has(this.client.user) || 
                      content.includes('@airi') || 
                      content.includes('airi');

    if (!isMention && process.env.AIRI_MESSAGE_CONTENT !== '1') return;

    // Get message context (last 10 messages)
    const context = await this.getMessageContext(message.channel, 10);

    // Build conversation history for this user
    const userKey = `discord:${message.guildId}:${message.channelId}:${message.author.id}`;
    const userHistory = this.userConversations.get(userKey) || [];

    try {
      // Request response from Chinazes/AIRI
      const response = await this.requestAIRIResponse({
        type: isMention ? 'direct_mention' : 'auto_reply',
        userId: message.author.id,
        username: message.author.username,
        message: message.content,
        channelId: message.channelId,
        guildId: message.guildId,
        context,
        history: userHistory.slice(-20), // Last 20 messages
        source: 'discord',
      });

      if (response) {
        await message.reply(response);

        // Update conversation history
        userHistory.push(
          { role: 'user', content: message.content, timestamp: Date.now() },
          { role: 'assistant', content: response, timestamp: Date.now() }
        );
        this.userConversations.set(userKey, userHistory.slice(-20));
      }
    } catch (error) {
      console.error('[AIRI Bot] Message handling error:', error);
    }
  }

  async getMessageContext(channel, limit = 10) {
    try {
      const messages = await channel.messages.fetch({ limit });
      return messages.reverse().map(msg => ({
        author: msg.author.username,
        content: msg.content,
        timestamp: msg.createdTimestamp,
        isBot: msg.author.bot,
      }));
    } catch (error) {
      console.error('[AIRI Bot] Failed to fetch context:', error);
      return [];
    }
  }

  async requestAIRIResponse(data) {
    // This will be implemented to communicate with Chinazes main process
    // For now, return a placeholder
    if (this.airiBridge) {
      return this.airiBridge.requestResponse(data);
    }
    
    // Fallback response while bridge is not connected
    return `🤖 [AIRI placeholder] Received: "${data.message || data.question}"`;
  }

  notifyBridge(event, data) {
    if (this.airiBridge) {
      this.airiBridge.emit(event, data);
    }
  }

  // Method to set the bridge (called from Chinazes main process)
  setBridge(bridge) {
    this.airiBridge = bridge;
  }

  // Send message to specific channel
  async sendMessage(channelId, content) {
    try {
      const channel = await this.client.channels.fetch(channelId);
      if (channel?.isTextBased()) {
        return await channel.send(content);
      }
    } catch (error) {
      console.error('[AIRI Bot] Failed to send message:', error);
    }
  }

  // Get recent messages from channel
  async getMessages(channelId, limit = 50) {
    try {
      const channel = await this.client.channels.fetch(channelId);
      if (channel?.isTextBased()) {
        const messages = await channel.messages.fetch({ limit });
        return messages.map(msg => ({
          id: msg.id,
          author: msg.author.username,
          authorId: msg.author.id,
          content: msg.content,
          timestamp: msg.createdTimestamp,
        }));
      }
    } catch (error) {
      console.error('[AIRI Bot] Failed to get messages:', error);
      return [];
    }
  }

  async start(token = process.env.DISCORD_TOKEN) {
    if (!token) {
      console.error('[AIRI Bot] Заполни DISCORD_TOKEN в discord-bot/.env и повтори запуск.');
      return false;
    }

    try {
      await this.client.login(token);
      return true;
    } catch (error) {
      console.error('[AIRI Bot] Failed to start:', error.code || error.name);
      await this.stop();
      return false;
    }
  }

  async stop() {
    this.music.stop();
    await this.client.destroy();
  }
}

const bot = new AIRIDiscordBot();

if (standalone) {
  const shutdown = async () => { await bot.stop(); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  bot.start().then(ok => { if (!ok) process.exitCode = 1; });
}

export default bot;
