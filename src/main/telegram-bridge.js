/**
 * Telegram Bridge for AIRI
 * Communicates with Telegram webview via IPC
 */

const { ipcMain, BrowserWindow } = require('electron');

class TelegramBridge {
  constructor() {
    this.allowedChats = new Set();
    this.telegramWebview = null;
    this.setupHandlers();
  }

  setupHandlers() {
    // Handle messages from Telegram webview
    ipcMain.handle('telegram:init', (event) => {
      this.telegramWebview = BrowserWindow.fromWebContents(event.sender);
      return { success: true };
    });

    ipcMain.handle('telegram:message-received', (event, data) => {
      this.handleIncomingMessage(data);
    });

    ipcMain.handle('telegram:get-messages', async (event, chatId, limit = 50) => {
      return await this.getMessages(chatId, limit);
    });

    ipcMain.handle('telegram:send-message', async (event, chatId, message) => {
      return await this.sendMessage(chatId, message);
    });

    ipcMain.handle('telegram:list-chats', async () => {
      return await this.listChats();
    });

    ipcMain.handle('telegram:toggle-auto-reply', (event, chatId, enabled) => {
      if (enabled) {
        this.allowedChats.add(chatId);
      } else {
        this.allowedChats.delete(chatId);
      }
      return { chatId, enabled };
    });
  }

  handleIncomingMessage(data) {
    const { chatId, message, sender, isIncoming } = data;

    // Check if auto-replies are enabled for this chat
    const isAllowed = this.allowedChats.has(chatId);

    // Notify the orchestrator
    if (isIncoming && this.orchestratorCallback) {
      this.orchestratorCallback({
        type: isAllowed ? 'auto_reply' : 'incoming_message',
        platform: 'telegram',
        chatId,
        userId: sender.id,
        username: sender.name,
        message: message.text,
        isAllowed,
      });
    }
  }

  async getMessages(chatId, limit = 50) {
    if (!this.telegramWebview) return [];

    try {
      // Request messages from the webview preload
      const result = await this.telegramWebview.webContents.executeJavaScript(`
        window.telegramBridge?.getMessages('${chatId}', ${limit}) || []
      `);
      return result;
    } catch (error) {
      console.error('[TelegramBridge] Failed to get messages:', error);
      return [];
    }
  }

  async sendMessage(chatId, message) {
    if (!this.telegramWebview) {
      console.warn('[TelegramBridge] Telegram webview not available');
      return { success: false, error: 'Telegram not connected' };
    }

    try {
      const result = await this.telegramWebview.webContents.executeJavaScript(`
        window.telegramBridge?.sendMessage('${chatId}', ${JSON.stringify(message)}) || { success: false }
      `);
      return result;
    } catch (error) {
      console.error('[TelegramBridge] Failed to send message:', error);
      return { success: false, error: error.message };
    }
  }

  async listChats() {
    if (!this.telegramWebview) return [];

    try {
      const result = await this.telegramWebview.webContents.executeJavaScript(`
        window.telegramBridge?.listChats() || []
      `);
      return result;
    } catch (error) {
      console.error('[TelegramBridge] Failed to list chats:', error);
      return [];
    }
  }

  setOrchestratorCallback(callback) {
    this.orchestratorCallback = callback;
  }

  getAllowedChats() {
    return Array.from(this.allowedChats);
  }
}

let bridgeInstance = null;

function getTelegramBridge() {
  if (!bridgeInstance) {
    bridgeInstance = new TelegramBridge();
  }
  return bridgeInstance;
}

module.exports = { TelegramBridge, getTelegramBridge };
