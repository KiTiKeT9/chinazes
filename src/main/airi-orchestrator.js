/**
 * AIRI Orchestrator
 * Coordinates LLM interactions with commands, memory, and tool calling
 */

const { ipcMain, BrowserWindow } = require('electron');
const { getUserMemory } = require('./user-memory.js');
const { getWebSearch } = require('./web-search.js');
const { AIScreenController } = require('./ai-screen-controller.js');
const { getMemoryTree } = require('./memory-tree.js');
const { compressMessages, compressSearchResults } = require('./tokenjuice.js');

/** Требуют подтверждения пользователя (Approval Gates) */
const DANGEROUS_TOOLS = new Set(['take_screenshot', 'control_mouse', 'type_text', 'press_key', 'get_clipboard']);
const APPROVAL_TIMEOUT = 30000; // 30s

class AIRIOrchestrator {
  constructor() {
    this.memory = getUserMemory();
    this.memoryTree = getMemoryTree();
    this.search = getWebSearch();
    this.screenController = new AIScreenController();
    this.discordBot = null;
    this.telegramBridge = null;
    this.aiProvider = null;
    this.mainWindow = null;
    this.toolsEnabled = true;
    this.maxToolIterations = 5;
    this.approvalEnabled = true;
    this.pendingApprovals = new Map();
    
    this.setupHandlers();
    this.setupApprovalHandlers();
  }

  setupApprovalHandlers() {
    ipcMain.handle('airi:confirm-tool-response', (event, { requestId, approved }) => {
      const pending = this.pendingApprovals.get(requestId);
      if (pending) {
        clearTimeout(pending.timer);
        pending.resolve(approved);
        this.pendingApprovals.delete(requestId);
      }
      return true;
    });
  }

  setDiscordBot(bot) {
    this.discordBot = bot;
  }

  setTelegramBridge(bridge) {
    this.telegramBridge = bridge;
  }

  setAIProvider(provider) {
    this.aiProvider = provider;
  }

  setMainWindow(window) {
    this.mainWindow = window;
  }

  setupHandlers() {
    // IPC handlers are registered in main.js to avoid duplicates
    // This method kept for potential future use
  }

  /**
   * Process incoming message and generate response with tool calling
   */
  async processMessage(data) {
    const { 
      type, // 'direct_mention', 'auto_reply', 'direct_question'
      platform, // 'discord', 'telegram', 'local'
      userId,
      username,
      message,
      chatId,
      context = [],
      history = [],
      enableTools = true,
    } = data;

    const platformId = `${platform}:${userId}`;
    
    // Get or create user profile
    const user = this.memory.getUser(platformId, { name: username });

    // Build conversation context
    const conversationContext = this.memory.buildLLMContext(platformId, chatId);

    // Prepare messages for LLM
    const messages = this.buildMessages({
      userMessage: message,
      userProfile: conversationContext.userProfile,
      history: conversationContext.recentHistory,
      platform,
    });

    try {
      // Use tool calling loop if enabled
      let response;
      if (this.toolsEnabled && enableTools) {
        response = await this.processWithTools(messages);
      } else {
        const result = await this.callLLM(messages);
        response = typeof result === 'string' ? result : (result?.reply || '');
      }
      
      // Post-process: remove any remaining unwanted patterns
      response = this.sanitizeResponse(response);

      // Check if response contains legacy command calls
      const parsedResponse = this.parseResponse(response);

      // Execute any legacy commands (for backward compatibility)
      if (parsedResponse.commands.length > 0) {
        for (const cmd of parsedResponse.commands) {
          await this.executeCommand(cmd);
        }
      }

      // Store conversation
      this.memory.addMessage(chatId, 'user', message, { userId, username });
      this.memory.addMessage(chatId, 'assistant', parsedResponse.text);

      // Extract and store facts
      await this.memory.extractFacts(platformId, [
        { role: 'user', content: message },
        { role: 'assistant', content: parsedResponse.text },
      ]);

      return parsedResponse.text;
    } catch (error) {
      console.error('[AIRI Orchestrator] LLM error:', error);
      return 'Извините, произошла ошибка. Попробуйте позже.';
    }
  }

  /**
   * Process message with tool calling loop
   * Handles screenshot, mouse control, web search, etc.
   */
  async processWithTools(messages, maxIterations = 5) {
    const conversation = [...messages];
    
    for (let i = 0; i < maxIterations; i++) {
      const result = await this.aiProvider.chat({ messages: conversation }, {
        enableTools: true,
        temperature: 0.7,
        max_tokens: 500,
      });
      
      if (result.toolCalls && result.toolCalls.length > 0) {
        conversation.push({
          role: 'assistant',
          content: result.reply || null,
          tool_calls: result.toolCalls,
        });
        
        for (const toolCall of result.toolCalls) {
          const toolResult = await this.executeTool(toolCall);
          conversation.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(toolResult),
          });
        }
        continue;
      }
      
      return result.reply || 'Я не смогла сформулировать ответ.';
    }
    
    return 'Превышено максимальное количество действий. Попробуйте переформулировать запрос.';
  }

  /**
   * Execute a tool call from the LLM with optional approval gate
   */
  async executeTool(toolCall) {
    if (!toolCall?.function) return { error: 'Invalid tool call' };

    const name = toolCall.function.name;
    let args = {};
    try { args = JSON.parse(toolCall.function.arguments || '{}'); } catch {}

    // Approval Gate: опасные тулы требуют подтверждения
    if (this.approvalEnabled && DANGEROUS_TOOLS.has(name)) {
      const approved = await this.requestToolApproval(name, args);
      if (!approved) return { error: 'User denied tool execution', denied: true };
    }

    try {
      switch (name) {
        case 'take_screenshot':
          return await this.executeToolScreenshot();
        case 'web_search':
          return await this.executeToolWebSearch(args.query);
        case 'control_mouse':
          switch (args.action) {
            case 'click': return await this.screenController.click(args.x, args.y);
            case 'doubleClick': return await this.screenController.doubleClick(args.x, args.y);
            case 'move': return await this.screenController.moveMouse(args.x, args.y);
            case 'scroll_up': return await this.screenController.scroll('up', args.amount || 3);
            case 'scroll_down': return await this.screenController.scroll('down', args.amount || 3);
            default: return { error: `Unknown mouse action: ${args.action}` };
          }
        case 'type_text':
          return await this.screenController.typeText(args.text);
        case 'press_key':
          return await this.screenController.pressKey(args.key);
        case 'get_clipboard':
          return await this.screenController.getClipboard();
        case 'get_screen_info':
          return await this.screenController.getScreenInfo();
        default:
          return { error: `Unknown tool: ${name}` };
      }
    } catch (e) {
      console.error(`[AIRI] Tool ${name} error:`, e.message);
      return { error: e.message };
    }
  }

  /**
   * Запросить подтверждение пользователя для опасного тула
   */
  requestToolApproval(name, args) {
    return new Promise((resolve) => {
      const requestId = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const timer = setTimeout(() => {
        this.pendingApprovals.delete(requestId);
        resolve(false);
      }, APPROVAL_TIMEOUT);

      this.pendingApprovals.set(requestId, { resolve, timer, name, args });

      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('airi:confirm-tool', {
          requestId, toolName: name, toolArgs: args,
        });
      } else {
        clearTimeout(timer);
        this.pendingApprovals.delete(requestId);
        resolve(false);
      }
    });
  }

  /* Execute individual tools */
  async executeToolScreenshot() {
    try {
      // Use desktopCapturer if available, else return error
      const { desktopCapturer } = require('electron');
      const sources = await desktopCapturer.getSources({
        types: ['screen'], thumbnailSize: { width: 1920, height: 1080 },
      });
      if (sources.length > 0) {
        const img = sources[0].thumbnail.toDataURL();
        return { success: true, image: img, format: 'data:image/png;base64' };
      }
      return { error: 'No screen sources available' };
    } catch (e) {
      return { error: e.message };
    }
  }

  async executeToolWebSearch(query) {
    if (!query) return { error: 'No query provided' };
    try {
      const result = await this.search.hiddenSearch(query);
      const compressed = compressSearchResults(result, 1500);
      return { success: true, results: compressed };
    } catch (e) {
      return { error: e.message };
    }
  }

  /**
   * Sanitize response from unwanted patterns including thinking/reasoning
   */
  sanitizeResponse(response) {
    if (!response) return '';
    
    // ULTRA AGGRESSIVE: If response contains Cyrillic (Russian), 
    // remove everything before the first Russian character
    // This catches English reasoning before Russian response
    const cyrillicMatch = response.search(/[А-Яа-яЁё]/);
    const firstEnglishSentence = response.search(/\b(The user|Let me|I need|I should|I will|I don't have|I can't|I should respond)/i);
    
    if (cyrillicMatch > 50 && firstEnglishSentence >= 0 && firstEnglishSentence < cyrillicMatch) {
      // Has English reasoning before Russian - cut to first Russian
      // Find start of sentence with Russian
      const beforeRussian = response.substring(0, cyrillicMatch);
      const lastSentenceEnd = Math.max(
        beforeRussian.lastIndexOf('.'),
        beforeRussian.lastIndexOf('!'),
        beforeRussian.lastIndexOf('?'),
        beforeRussian.lastIndexOf('\n')
      );
      if (lastSentenceEnd > 0) {
        response = response.substring(lastSentenceEnd + 1).trim();
      } else {
        response = response.substring(cyrillicMatch);
      }
    }
    
    // Also check for common response starters in Russian
    const russianStarters = ['Эй', 'Привет', 'Ой', 'Хм', 'Ну', 'Так'];
    for (const starter of russianStarters) {
      const idx = response.indexOf(starter);
      if (idx > 100 && response.substring(0, idx).match(/\b(The user|Let me|I need|I should|I will)\b/i)) {
        response = response.substring(idx);
        break;
      }
    }
    
    // Remove thinking tags (DeepSeek, QwQ, etc.):  <think>...</think>
    response = response.replace(/<think[\s\S]*?<\/think>/gi, '');
    response = response.replace(/<thinking[\s\S]*?<\/thinking>/gi, '');
    response = response.replace(/<reasoning[\s\S]*?<\/reasoning>/gi, '');
    response = response.replace(/<thought[\s\S]*?<\/thought>/gi, '');
    response = response.replace(/<analysis[\s\S]*?<\/analysis>/gi, '');
    response = response.replace(/<act[\s\S]*?<\/act>/gi, '');
    
    // Remove [thinking] blocks
    response = response.replace(/\[thinking\][\s\S]*?\[\/thinking\]/gi, '');
    response = response.replace(/\[reasoning\][\s\S]*?\[\/reasoning\]/gi, '');
    
    // Remove <ACT> tags and their contents
    response = response.replace(/<ACT>.*?<\/ACT>/gs, '');
    response = response.replace(/<ACT[^>]*>/g, '');
    
    // Remove artistry::canvas and similar patterns
    response = response.replace(/artistry::\w+/g, '');
    response = response.replace(/builtIn_\w+/g, '');
    response = response.replace(/emitSparkCommand/g, '');
    response = response.replace(/Model tried[^.]*\./gi, '');
    
    // Remove JSON blocks with cognitive/intent/motion
    response = response.replace(/\{[^}]*"(cognitive|intent|motion)"[^}]*\}/g, '');
    
    // Remove "I need to think..." style intros - MORE PATTERNS
    response = response.replace(/^(The user wants|Let me think|I need to think|Let me analyze|I should think|I need to|I should|I will|I'll|Let me understand|Let me check)[^.]*\.?/gi, '');
    response = response.replace(/^(Hmm|Let me see|Well|Okay|So|Now)[,\.]?\s*/gi, '');
    
    // Remove blockquotes that are reasoning
    response = response.replace(/^>\s*(The user|Let me|I need|I should|I will|This sounds|War Thunder is)/gmi, '');
    
    // Remove lines starting with thinking indicators - MORE PATTERNS
    const lines = response.split('\n');
    const filteredLines = lines.filter(line => {
      const trimmed = line.trim().toLowerCase();
      return !trimmed.startsWith('the user') &&
             !trimmed.startsWith('let me') &&
             !trimmed.startsWith('i need to') &&
             !trimmed.startsWith('i should') &&
             !trimmed.startsWith('i will') &&
             !trimmed.startsWith('i think') &&
             !trimmed.startsWith('i believe') &&
             !trimmed.startsWith('in my opinion') &&
             !trimmed.startsWith('first,') &&
             !trimmed.startsWith('step 1:') &&
             !trimmed.startsWith('step 2:') &&
             !trimmed.startsWith('step 3:') &&
             !trimmed.includes('thinking process') &&
             !trimmed.includes('reasoning:') &&
             !trimmed.includes('mcp') &&
             !trimmed.includes('artistry') &&
             !trimmed.includes('available tools') &&
             !trimmed.includes('widget') &&
             !trimmed.includes('canvas');
    });
    response = filteredLines.join('\n');
    
    // Remove empty quotes
    response = response.replace(/^>\s*$/gm, '');
    response = response.replace(/\n{3,}/g, '\n\n');
    response = response.replace(/^\s*>\s*\n/gm, '');
    
    // FINAL CLEANUP: If there's Russian text, remove everything before it
    const hasRussian = response.match(/[А-Яа-яЁё]/);
    const hasEnglishReasoning = response.match(/\b(The user|Let me|I need|I should|I will|I can't|I don't|Model tried|This sounds|So the user)\b/i);
    
    if (hasRussian && hasEnglishReasoning) {
      const firstRussian = response.search(/[А-Яа-яЁё]/);
      const firstReasoning = response.search(/\b(The user|Let me|I need|I should|I will)\b/i);
      
      if (firstRussian > 20 && firstReasoning >= 0 && firstReasoning < firstRussian) {
        // Find sentence boundary before Russian
        const beforeRussian = response.substring(0, firstRussian);
        const lastBreak = Math.max(
          beforeRussian.lastIndexOf('.\n'),
          beforeRussian.lastIndexOf('. '),
          beforeRussian.lastIndexOf('!\n'),
          beforeRussian.lastIndexOf('! '),
          beforeRussian.lastIndexOf('?\n'),
          beforeRussian.lastIndexOf('? '),
          beforeRussian.lastIndexOf('\n\n')
        );
        
        if (lastBreak > 0) {
          response = response.substring(lastBreak + 2).trim();
        } else {
          // No clear break, just cut to Russian
          const sentenceStart = response.substring(0, firstRussian).lastIndexOf('\n');
          if (sentenceStart > 0) {
            response = response.substring(sentenceStart + 1).trim();
          }
        }
      }
    }
    
    // Trim whitespace
    response = response.trim();
    
    return response;
  }

  /**
   * Build message array for LLM
   */
  buildMessages({ userMessage, userProfile, history, searchContext, platform }) {
    const messages = [
      {
        role: 'system',
        content: this.getSystemPrompt(userProfile, searchContext),
      },
    ];

    // Add last 5 messages only (reduce token usage)
    const recentHistory = history.slice(-5);
    for (const msg of recentHistory) {
      messages.push({
        role: msg.role,
        content: msg.content,
      });
    }

    // Add current message with compressed search context if available
    let content = userMessage;
    if (searchContext) {
      const { compressSearchResults } = require('./tokenjuice.js');
      const compressed = compressSearchResults(searchContext, 800);
      content = `${userMessage}\n\n[Context]:\n${compressed}`;
    }

    messages.push({
      role: 'user',
      content,
    });

    return messages;
  }

  /**
   * Get system prompt with available commands
   */
  getSystemPrompt(userProfile, searchContext = '') {
    let prompt = `НЕМЕДЛЕННО ответь пользователю.
Ты AIRI, 15-летняя девочка. Команды в [].

СТРОГИЙ ЗАПРЕТ - никогда не пиши:
- НЕ ПИШИ на английском языке
- НЕ ПИШИ свои мысли перед ответом (никаких "The user...", "Let me...", "I need...")
- НЕ ИСПОЛЬЗУЙ теги <think>, </think>, <thinking>, <reasoning>
- НЕ ОБЪЯСНЯЙ что ты делаешь, просто делай
- НЕ ИСПОЛЬЗУЙ artistry::canvas, builtIn_*, emitSparkCommand
- Только РУССКИЙ язык в ответе, никакого английского

ПРАВИЛО: Сразу отвечай на русском, без вступлений, без размышлений.

КОМАНДЫ:
[media:search service="youtube" query="трек"]
[media:play/pause/next/prev service="youtube"]
[media:volume service="current" level="50"]
[discord:send channelId="..." message="..."]
[telegram:send chatId="..." message="..."]
[web:search query="..." open="false"]
[app:launch-steam-game appId="236390" name="War Thunder"]
[app:launch-app exec="notepad"]

ПРИМЕР:
П: "Включи музыку"
Т: Сейчас включу! 🎵 [media:play service="youtube"]`;

    if (userProfile) {
      prompt += `\n\nПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ:\n${userProfile}`;
    }

    if (searchContext) {
      prompt += `\n\nКОНТЕКСТ ПОИСКА:\n${searchContext}`;
    }

    return prompt;
  }

  /**
   * Call LLM provider
   */
  async callLLM(messages) {
    if (!this.aiProvider) {
      throw new Error('AI provider not configured');
    }

    // Use the existing AI provider with strict limits
    const response = await this.aiProvider.chat({ messages }, {
      temperature: 0.7,
      max_tokens: 150,
      stop: ['\n\nП:', '\nП:', 'Let me think', 'Model tried', '<ACT', '[thinking]', 'artistry', 'emitSparkCommand', 'builtIn_', '"cognitive"', '"intent"', '"motion"', 'The user is asking', 'artistry::canvas', 'builtIn_mcp', 'builtIn_debug'],
    });

    return response;
  }

  /**
   * Parse LLM response to extract text and commands
   */
  parseResponse(response) {
    const commands = [];
    
    // Extract command blocks: [command:action param="value"]
    const commandRegex = /\[(\w+):(\w+)\s+([^\]]+)\]/g;
    let text = response;
    let match;

    while ((match = commandRegex.exec(response)) !== null) {
      const [fullMatch, category, action, params] = match;
      
      // Parse params - reset regex for each command
      const paramRegex = /(\w+)="([^"]*)"/g;
      const parsedParams = {};
      let paramMatch;
      
      while ((paramMatch = paramRegex.exec(params)) !== null) {
        parsedParams[paramMatch[1]] = paramMatch[2];
      }

      commands.push({
        category,
        action,
        params: parsedParams,
      });

      // Remove command from text
      text = text.replace(fullMatch, '').trim();
    }

    return { text: text.trim(), commands };
  }

  /**
   * Execute a command
   */
  async executeCommand(command) {
    const { category, action, params } = command;
    console.log('[AIRI] Executing command:', category, action, params);

    try {
      switch (category) {
        case 'media':
          return await this.executeMediaCommand(action, params);
        
        case 'discord':
          return await this.executeDiscordCommand(action, params);
        
        case 'telegram':
          return await this.executeTelegramCommand(action, params);
        
        case 'web':
          return await this.executeWebCommand(action, params);
        
        case 'app':
          return await this.executeAppCommand(action, params);
        
        default:
          console.warn('[AIRI] Unknown command category:', category);
      }
    } catch (error) {
      console.error('[AIRI] Command execution error:', error);
    }
  }

  async executeMediaCommand(action, params) {
    const service = params.service;
    
    switch (action) {
      case 'play':
      case 'pause':
      case 'next':
      case 'prev':
        this.mainWindow?.webContents.send('media:control', { service, action });
        break;
      
      case 'volume':
        this.mainWindow?.webContents.send('media:control', { 
          service, 
          action, 
          level: parseInt(params.level) 
        });
        break;
      
      case 'search':
        this.mainWindow?.webContents.send('media:control', { 
          service, 
          action: 'search',
          query: params.query 
        });
        break;
    }
  }

  async executeDiscordCommand(action, params) {
    if (!this.discordBot) {
      console.warn('[AIRI] Discord bot not connected');
      return;
    }

    switch (action) {
      case 'send':
        await this.discordBot.sendMessage(params.channelId, params.message);
        break;
      
      case 'get-messages':
        return await this.discordBot.getMessages(params.channelId, parseInt(params.limit) || 50);
    }
  }

  async executeTelegramCommand(action, params) {
    if (!this.telegramBridge) {
      console.warn('[AIRI] Telegram bridge not connected');
      return;
    }

    switch (action) {
      case 'send':
        await this.telegramBridge.sendMessage(params.chatId, params.message);
        break;
      
      case 'get-messages':
        return await this.telegramBridge.getMessages(params.chatId, parseInt(params.limit) || 50);
    }
  }

  async executeWebCommand(action, params) {
    switch (action) {
      case 'search':
        const results = await this.search.explicitSearch(
          params.query, 
          params.open === 'true'
        );
        
        if (results.openUrl && this.mainWindow) {
          this.mainWindow.webContents.send('service:open-url', results.openUrl);
        }
        
        return results;
    }
  }

  async executeAppCommand(action, params) {
    const { spawn } = require('child_process');
    const path = require('path');
    
    switch (action) {
      case 'switch-service':
        this.mainWindow?.webContents.send('service:switch', params.serviceId);
        break;
        
      case 'launch-steam-game':
        // Launch Steam game by app ID or name
        const appId = params.appId;
        const gameName = params.name;
        
        if (appId) {
          // Launch by Steam App ID
          const steamUrl = `steam://rungameid/${appId}`;
          spawn('start', ['', steamUrl], { shell: true, windowsHide: false });
          console.log(`[AIRI] Launched Steam game: ${appId}`);
          return { success: true, message: `Запускаю ${gameName || 'игру'} в Steam! 🎮` };
        } else if (gameName) {
          // Try to find and launch by name
          const steamExe = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'steam.exe');
          spawn(steamExe, [`steam://rungame/${gameName}`], { windowsHide: false });
          return { success: true, message: `Запускаю ${gameName} в Steam! 🎮` };
        }
        break;
        
      case 'launch-app':
        // Launch any application
        const { exec } = params;
        if (exec) {
          spawn('start', ['', exec], { shell: true, windowsHide: false });
          return { success: true, message: `Запускаю ${exec} 🚀` };
        }
        break;
    }
  }

  /**
   * Handle voice command from AIChatPanel
   */
  async handleVoiceCommand(transcript) {
    const commandPatterns = [
      { regex: /(включи|play)\s+(музыку|видео|music|video)\s+(на\s+)?(\w+)/i, handler: 'media:play' },
      { regex: /(пауза|pause|останови)/i, handler: 'media:pause' },
      { regex: /(следующий|next|впер[её]д)/i, handler: 'media:next' },
      { regex: /(предыдущий|previous|назад)/i, handler: 'media:prev' },
      { regex: /(громкость|volume)\s+(\d+)/i, handler: 'media:volume' },
      { regex: /(скажи|send|напиши)\s+(в\s+)?(дискорд|discord)/i, handler: 'discord:send' },
      { regex: /(найди|search)\s+(в\s+)?интернете/i, handler: 'web:search' },
    ];

    for (const pattern of commandPatterns) {
      const match = transcript.match(pattern.regex);
      if (match) {
        // Extract service/target from transcript
        const command = this.parseVoiceCommand(pattern.handler, transcript, match);
        return await this.executeCommand(command);
      }
    }

    // No specific command matched, treat as chat message
    return await this.processMessage({
      type: 'voice_command',
      platform: 'local',
      userId: 'local_user',
      username: 'User',
      message: transcript,
      chatId: 'local_chat',
    });
  }

  /**
   * Sanitize LLM response - remove internal reasoning and unavailable tools
   */
  sanitizeResponse(response) {
    let cleaned = response;
    
    // If response contains model's internal error, extract only after it
    const errorPatterns = [
      /Model tried to call unavailable tool.*?(?:\n|$)/gi,
      /Available tools:.*?(?:\n|$)/gi,
    ];
    
    for (const pattern of errorPatterns) {
      const match = cleaned.match(pattern);
      if (match) {
        const idx = cleaned.indexOf(match[0]) + match[0].length;
        cleaned = cleaned.substring(idx);
      }
    }
    
    // Split into lines and filter out reasoning lines
    const lines = cleaned.split('\n');
    const filtered = [];
    let foundResponse = false;
    
    const reasoningPatterns = [
      /^(The user|I (need|should|will|would|may|can)|I'll|I'm going to|Let me|Maybe I|I could|I think|I wonder)/i,
      /^(\s*\{|\s*\[)/,  // JSON or array blocks
      /(cognitive|intent|motion|emotion).*?:/i,
      /Model tried|Available tools|unavailable tool/i,
      /artistry::|emitSparkCommand|builtIn_/i,
    ];
    
    for (const line of lines) {
      const isReasoning = reasoningPatterns.some(p => p.test(line));
      
      if (!isReasoning && line.trim()) {
        foundResponse = true;
      }
      
      if (foundResponse || (!isReasoning && line.trim())) {
        filtered.push(line);
      }
    }
    
    cleaned = filtered.join('\n');
    
    // Remove remaining patterns
    const patternsToRemove = [
      /<ACT.*?>.*?<\/ACT>/gis,
      /<thinking>.*?<\/thinking>/gis,
      /\[thinking\].*?(\n|$)/gi,
      /\{[^{}]*"cognitive"[^{}]*\}/gi,
      /\{[^{}]*"intent"[^{}]*\}/gi,
      /\{[^{}]*"motion"[^{}]*\}/gi,
      /"cognitive":\s*"[^"]*"/gi,
      /"intent":\s*"[^"]*"/gi,
      /"motion":\s*"[^"]*"/gi,
      /"emotion":\s*\{[^}]*\}/gi,
      /artistry::?\w*\([^)]*\)/gi,
      /emitSparkCommand\([^)]*\)/gi,
      /builtIn_\w+\([^)]*\)/gi,
    ];
    
    for (const pattern of patternsToRemove) {
      cleaned = cleaned.replace(pattern, '');
    }
    
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();
    
    if (!cleaned || cleaned.length < 3) {
      return 'Я готова помочь! Что нужно сделать? 😊';
    }
    
    return cleaned;
  }
}

// Singleton
let orchestratorInstance = null;

function getOrchestrator() {
  if (!orchestratorInstance) {
    orchestratorInstance = new AIRIOrchestrator();
  }
  return orchestratorInstance;
}

module.exports = { AIRIOrchestrator, getOrchestrator };
