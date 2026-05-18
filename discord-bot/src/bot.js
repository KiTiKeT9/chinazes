import { Client, GatewayIntentBits, REST, Routes, Collection } from 'discord.js';
import { readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// AIRI IPC Bridge (communicates with Chinazes main process)
let airiBridge = null;

class AIRIDiscordBot {
  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
      ],
    });

    this.commands = new Collection();
    this.allowedChannels = new Set();
    this.userConversations = new Map();
    this.autoReplyEnabled = new Set();
    
    this.setupEventHandlers();
  }

  setupEventHandlers() {
    this.client.on('ready', () => {
      console.log(`[AIRI Bot] Logged in as ${this.client.user.tag}`);
      this.registerSlashCommands();
    });

    this.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isChatInputCommand()) return;
      await this.handleCommand(interaction);
    });

    this.client.on('messageCreate', async (message) => {
      // Ignore bot messages and DMs
      if (message.author.bot || !message.guild) return;
      
      await this.handleMessage(message);
    });
  }

  async registerSlashCommands() {
    const commands = [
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

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    
    try {
      console.log('[AIRI Bot] Registering slash commands...');
      await rest.put(
        Routes.applicationCommands(this.client.user.id),
        { body: commands }
      );
      console.log('[AIRI Bot] Slash commands registered');
    } catch (error) {
      console.error('[AIRI Bot] Failed to register commands:', error);
    }
  }

  async handleCommand(interaction) {
    const subcommand = interaction.options.getSubcommand();
    
    try {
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
      console.error('[AIRI Bot] Command error:', error);
      await interaction.reply({ 
        content: '❌ An error occurred. Please try again.',
        ephemeral: true 
      });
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
    if (!this.autoReplyEnabled.has(message.channelId)) return;

    // Check if message mentions the bot or contains @airi
    const content = message.content.toLowerCase();
    const isMention = message.mentions.has(this.client.user) || 
                      content.includes('@airi') || 
                      content.includes('airi');

    if (!isMention && !this.autoReplyEnabled.has(message.channelId)) return;

    // Get message context (last 10 messages)
    const context = await this.getMessageContext(message.channel, 10);

    // Build conversation history for this user
    const userKey = `discord:${message.author.id}`;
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
        this.userConversations.set(userKey, userHistory);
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

  async start() {
    if (!process.env.DISCORD_TOKEN) {
      console.error('[AIRI Bot] DISCORD_TOKEN not set in environment');
      return false;
    }

    try {
      await this.client.login(process.env.DISCORD_TOKEN);
      return true;
    } catch (error) {
      console.error('[AIRI Bot] Failed to start:', error);
      return false;
    }
  }

  async stop() {
    if (this.client.isReady()) {
      await this.client.destroy();
    }
  }
}

// Create and export singleton
const bot = new AIRIDiscordBot();

// Start if run directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  bot.start();
}

export default bot;
