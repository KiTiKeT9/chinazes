/**
 * User Memory System for AIRI
 * Stores user profiles, preferences, and cross-platform conversation history
 */

const { app } = require('electron');
const { join } = require('path');
const { readFileSync, writeFileSync, existsSync, mkdirSync } = require('fs');

const MEMORY_FILE = join(app.getPath('userData'), 'airi-memory', 'user-profiles.json');
const CONVERSATIONS_FILE = join(app.getPath('userData'), 'airi-memory', 'conversations.json');

class UserMemory {
  constructor() {
    this.users = new Map();
    this.conversations = new Map();
    this.ensureDataDir();
    this.loadData();
  }

  ensureDataDir() {
    const dir = join(app.getPath('userData'), 'airi-memory');
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  loadData() {
    try {
      if (existsSync(MEMORY_FILE)) {
        const data = JSON.parse(readFileSync(MEMORY_FILE, 'utf-8'));
        this.users = new Map(Object.entries(data.users || {}));
      }
      if (existsSync(CONVERSATIONS_FILE)) {
        const data = JSON.parse(readFileSync(CONVERSATIONS_FILE, 'utf-8'));
        this.conversations = new Map(Object.entries(data.conversations || {}));
      }
    } catch (error) {
      console.error('[UserMemory] Failed to load data:', error);
    }
  }

  saveData() {
    try {
      const userData = { users: Object.fromEntries(this.users) };
      writeFileSync(MEMORY_FILE, JSON.stringify(userData, null, 2));

      const convData = { conversations: Object.fromEntries(this.conversations) };
      writeFileSync(CONVERSATIONS_FILE, JSON.stringify(convData, null, 2));
    } catch (error) {
      console.error('[UserMemory] Failed to save data:', error);
    }
  }

  /**
   * Get or create unified user profile across platforms
   * @param {string} platformId - e.g., "discord:123456" or "telegram:789012"
   * @param {Object} profile - User profile data
   */
  getUser(platformId, profile = {}) {
    // Check if user already exists with this platform ID
    for (const [userId, userData] of this.users) {
      if (userData.platforms?.includes(platformId)) {
        // Update last seen
        userData.lastSeen = new Date().toISOString();
        if (profile.name && !userData.name) {
          userData.name = profile.name;
        }
        this.saveData();
        return { id: userId, ...userData };
      }
    }

    // Create new user
    const newId = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newUser = {
      id: newId,
      platforms: [platformId],
      name: profile.name || 'Unknown',
      preferences: profile.preferences || {},
      facts: profile.facts || [],
      createdAt: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
    };

    this.users.set(newId, newUser);
    this.saveData();
    return newUser;
  }

  /**
   * Link multiple platform IDs to same user
   */
  linkPlatforms(userId, platformIds) {
    const user = this.users.get(userId);
    if (!user) return null;

    platformIds.forEach(id => {
      if (!user.platforms.includes(id)) {
        user.platforms.push(id);
      }
    });

    this.saveData();
    return user;
  }

  /**
   * Add fact about user
   */
  addUserFact(platformId, fact) {
    const user = this.findUserByPlatform(platformId);
    if (!user) return null;

    if (!user.facts.includes(fact)) {
      user.facts.push(fact);
      // Limit to 50 facts
      if (user.facts.length > 50) {
        user.facts = user.facts.slice(-50);
      }
      this.saveData();
    }
    return user;
  }

  /**
   * Set user preference
   */
  setPreference(platformId, key, value) {
    const user = this.findUserByPlatform(platformId);
    if (!user) return null;

    user.preferences[key] = value;
    this.saveData();
    return user;
  }

  /**
   * Get preference
   */
  getPreference(platformId, key, defaultValue = null) {
    const user = this.findUserByPlatform(platformId);
    if (!user) return defaultValue;
    return user.preferences[key] ?? defaultValue;
  }

  /**
   * Find user by platform ID
   */
  findUserByPlatform(platformId) {
    for (const [, userData] of this.users) {
      if (userData.platforms?.includes(platformId)) {
        return userData;
      }
    }
    return null;
  }

  /**
   * Get user facts as formatted string for LLM context
   */
  getUserContext(platformId) {
    const user = this.findUserByPlatform(platformId);
    if (!user) return '';

    const parts = [];
    if (user.name && user.name !== 'Unknown') {
      parts.push(`User's name is ${user.name}`);
    }
    if (user.facts.length > 0) {
      parts.push(`Known facts: ${user.facts.join(', ')}`);
    }
    if (Object.keys(user.preferences).length > 0) {
      parts.push(`Preferences: ${JSON.stringify(user.preferences)}`);
    }

    return parts.join('. ');
  }

  /**
   * Get conversation history for a chat
   */
  getConversation(chatId, limit = 20) {
    const history = this.conversations.get(chatId) || [];
    return history.slice(-limit);
  }

  /**
   * Add message to conversation
   */
  addMessage(chatId, role, content, metadata = {}) {
    const history = this.conversations.get(chatId) || [];
    
    history.push({
      role,
      content,
      timestamp: new Date().toISOString(),
      ...metadata,
    });

    // Keep last 100 messages per chat
    if (history.length > 100) {
      history.shift();
    }

    this.conversations.set(chatId, history);
    this.saveData();
  }

  /**
   * Get all conversations for a user across platforms
   */
  getUserConversations(platformId, limitPerChat = 10) {
    const user = this.findUserByPlatform(platformId);
    if (!user) return [];

    const allConversations = [];
    
    for (const platform of user.platforms) {
      const [platformName, id] = platform.split(':');
      // Check various chat ID patterns
      const patterns = [
        `${platformName}:${id}`,
        `${platformName}_dm:${id}`,
        `${platformName}_channel:${id}`,
      ];
      
      for (const pattern of patterns) {
        if (this.conversations.has(pattern)) {
          const msgs = this.getConversation(pattern, limitPerChat);
          allConversations.push({
            platform: platformName,
            chatId: pattern,
            messages: msgs,
          });
        }
      }
    }

    return allConversations;
  }

  /**
   * Build full context for LLM including user profile and recent history
   */
  buildLLMContext(platformId, chatId, includeHistory = true) {
    const context = {
      userProfile: this.getUserContext(platformId),
      recentHistory: includeHistory ? this.getConversation(chatId, 20) : [],
      relatedConversations: [],
    };

    // Add cross-platform context (last message from each other platform)
    const user = this.findUserByPlatform(platformId);
    if (user) {
      for (const platform of user.platforms) {
        if (platform !== platformId) {
          const convs = this.getUserConversations(platform, 1);
          if (convs.length > 0 && convs[0].messages.length > 0) {
            context.relatedConversations.push({
              platform: convs[0].platform,
              lastMessage: convs[0].messages[convs[0].messages.length - 1],
            });
          }
        }
      }
    }

    return context;
  }

  /**
   * Extract and store facts from conversation
   */
  async extractFacts(platformId, conversation) {
    // Simple fact extraction patterns
    const patterns = [
      { regex: /меня зовут (\w+)/i, type: 'name' },
      { regex: /мне (\d+) (лет|года)/i, type: 'age' },
      { regex: /я живу в (\w+)/i, type: 'location' },
      { regex: /я работаю (\w+)/i, type: 'work' },
      { regex: /люблю (\w+)/i, type: 'interest' },
      { regex: /нравится (\w+)/i, type: 'interest' },
    ];

    const user = this.getUser(platformId);
    const newFacts = [];

    for (const message of conversation) {
      if (message.role === 'user') {
        for (const pattern of patterns) {
          const match = message.content.match(pattern.regex);
          if (match) {
            const fact = `${pattern.type}: ${match[1]}`;
            if (!user.facts.includes(fact)) {
              newFacts.push(fact);
            }
          }
        }
      }
    }

    if (newFacts.length > 0) {
      user.facts.push(...newFacts);
      this.saveData();
    }

    return newFacts;
  }
}

// Singleton instance
let memoryInstance = null;

function getUserMemory() {
  if (!memoryInstance) {
    memoryInstance = new UserMemory();
  }
  return memoryInstance;
}

module.exports = { UserMemory, getUserMemory };
