import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  SparklesIcon, XIcon, PlayIcon, PauseIcon, ReloadIcon, 
  MaximizeIcon, MinimizeIcon, MicIcon, MessageIcon, SendIcon,
  DiscordIcon, TelegramIcon, SearchIcon, MusicIcon
} from './Icons.jsx';

// AIri Integration - Full Chinazes Control
export default function AIriIntegration({ enabled, aiChatPanelRef }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [compactMode, setCompactMode] = useState(false);
  const [position, setPosition] = useState({ x: 100, y: 100 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const panelRef = useRef(null);
  const airiUrl = 'https://airi.moeru.ai';
  const webviewRef = useRef(null);
  
  // Command mode states
  const [commandMode, setCommandMode] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [discordStatus, setDiscordStatus] = useState({ connected: false });
  const [lastCommand, setLastCommand] = useState(null);
  const [activeService, setActiveService] = useState(null);
  
  const launchAIri = () => setIsRunning(true);
  const stopAIri = () => setIsRunning(false);
  
  const refreshWebview = () => {
    if (webviewRef.current?.reload) {
      webviewRef.current.reload();
    }
  };

  // Command handling
  const handleCommandSubmit = async (e) => {
    e.preventDefault();
    if (!commandInput.trim() || isProcessing) return;
    
    setIsProcessing(true);
    setLastCommand({ type: 'user', text: commandInput });
    
    try {
      // Process through AIRI orchestrator
      const response = await window.chinazes.airi.processMessage({
        type: 'direct_command',
        platform: 'local',
        userId: 'local_user',
        username: 'User',
        message: commandInput,
        chatId: 'local_chat',
      });
      
      setLastCommand({ type: 'airi', text: response });
      setCommandInput('');
    } catch (error) {
      console.error('Command error:', error);
      setLastCommand({ type: 'error', text: 'Error processing command' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleVoiceCommand = async (transcript) => {
    if (!transcript.trim()) return;
    
    setCommandInput(transcript);
    
    // Check for specific command patterns
    const lowerTranscript = transcript.toLowerCase();
    
    // Media commands
    if (lowerTranscript.includes('включи') || lowerTranscript.includes('play')) {
      const service = lowerTranscript.includes('spotify') ? 'spotify' : 
                     lowerTranscript.includes('youtube') ? 'youtube' : 'current';
      window.chinazes.airi.mediaControl(service, 'play');
    }
    else if (lowerTranscript.includes('пауза') || lowerTranscript.includes('pause')) {
      window.chinazes.airi.mediaControl('current', 'pause');
    }
    else if (lowerTranscript.includes('следующий') || lowerTranscript.includes('next')) {
      window.chinazes.airi.mediaControl('current', 'next');
    }
    else if (lowerTranscript.includes('громкость')) {
      const match = lowerTranscript.match(/(\d+)/);
      if (match) {
        const level = parseInt(match[1]) / 100;
        window.chinazes.airi.mediaControl('current', 'volume', { level });
      }
    }
    // Web search
    else if (lowerTranscript.includes('найди') || lowerTranscript.includes('search')) {
      const query = transcript.replace(/найди|search|в интернете/gi, '').trim();
      const openWindow = lowerTranscript.includes('открой') || lowerTranscript.includes('open');
      await window.chinazes.airi.webSearch(query, openWindow);
    }
    // Discord
    else if (lowerTranscript.includes('дискорд') || lowerTranscript.includes('discord')) {
      // Extract message after "say" or "скажи"
      const messageMatch = transcript.match(/(?:say|скажи|напиши)\s+(.+)/i);
      if (messageMatch) {
        // This would need channel ID - could open UI for user to select
        setCommandMode(true);
        setCommandInput(`discord:send "${messageMatch[1]}"`);
      }
    }
    else {
      // Process as general query
      handleCommandSubmit({ preventDefault: () => {} });
    }
  };

  // Quick action handlers
  const quickActions = [
    { icon: MusicIcon, label: 'Play/Pause', action: () => window.chinazes.airi.mediaControl('current', 'toggle') },
    { icon: SearchIcon, label: 'Search', action: () => { setCommandMode(true); setCommandInput('search '); } },
    { icon: DiscordIcon, label: 'Discord', action: () => { setCommandMode(true); setCommandInput('discord:send '); } },
    { icon: TelegramIcon, label: 'Telegram', action: () => { setCommandMode(true); setCommandInput('telegram:send '); } },
  ];

  // Effect to check Discord status
  useEffect(() => {
    if (!isOpen) return;
    
    const checkDiscordStatus = async () => {
      try {
        const status = await window.chinazes.airi.getDiscordStatus();
        setDiscordStatus(status);
      } catch (e) {
        // Discord not available
      }
    };
    
    checkDiscordStatus();
    const interval = setInterval(checkDiscordStatus, 30000); // Check every 30s
    return () => clearInterval(interval);
  }, [isOpen]);

  // Effect to listen for AIRI commands
  useEffect(() => {
    const cleanup = window.chinazes.airi.onCommand((cmd) => {
      console.log('[AIRI] Command received:', cmd);
      setLastCommand({ type: 'command', cmd });
    });
    
    return cleanup;
  }, []);

  // Listen for voice commands from AIChatPanel
  useEffect(() => {
    if (aiChatPanelRef?.current) {
      aiChatPanelRef.current.onVoiceResult = handleVoiceCommand;
    }
  }, [aiChatPanelRef]);

  // Drag handlers
  const handleMouseDown = (e) => {
    // Only drag from header
    if (e.target.closest('.airi-panel-header')) {
      setIsDragging(true);
      const rect = panelRef.current?.getBoundingClientRect();
      dragOffset.current = {
        x: e.clientX - (rect?.left || 0),
        y: e.clientY - (rect?.top || 0)
      };
    }
  };

  const handleMouseMove = (e) => {
    if (isDragging) {
      setPosition({
        x: e.clientX - dragOffset.current.x,
        y: e.clientY - dragOffset.current.y
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging]);

  if (!enabled) return null;

  return (
    <>
      <motion.button
        className="airi-fab"
        onClick={() => setIsOpen(true)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        title="Open Project AIri"
      >
        <SparklesIcon width={28} height={28} />
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            ref={panelRef}
            className={`airi-panel ${compactMode ? 'compact-mode' : ''} ${isDragging ? 'dragging' : ''}`}
            style={{ 
              left: position.x, 
              top: position.y,
              cursor: isDragging ? 'grabbing' : 'default'
            }}
            onMouseDown={handleMouseDown}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
          >
              <div className="airi-panel-header" style={{ cursor: 'grab' }}>
                <div className="airi-panel-title">
                  <SparklesIcon width={20} height={20} />
                  <span>Project AIri</span>
                </div>
                <div className="airi-panel-actions">
                  {!isRunning ? (
                    <button className="airi-action-btn primary" onClick={launchAIri}>
                      <PlayIcon width={16} height={16} /> Launch
                    </button>
                  ) : (
                    <>
                      <button 
                        className={`airi-action-btn ${commandMode ? 'active' : ''}`}
                        onClick={() => setCommandMode(!commandMode)}
                        title="Command Mode"
                      >
                        <MessageIcon width={16} height={16} />
                      </button>
                      <button className="airi-action-btn" onClick={refreshWebview} title="Refresh">
                        <ReloadIcon width={16} height={16} />
                      </button>
                      <button 
                        className={`airi-action-btn ${compactMode ? 'active' : ''}`}
                        onClick={() => setCompactMode(!compactMode)}
                        title={compactMode ? 'Expand' : 'Compact'}
                      >
                        {compactMode ? <MaximizeIcon width={16} height={16} /> : <MinimizeIcon width={16} height={16} />}
                      </button>
                      <button className="airi-action-btn danger" onClick={stopAIri}>
                        <PauseIcon width={16} height={16} /> Stop
                      </button>
                    </>
                  )}
                  <button className="airi-action-btn" onClick={() => setIsOpen(false)} title="Close">
                    <XIcon width={16} height={16} />
                  </button>
                </div>
              </div>

              <div className="airi-panel-content" style={{ height: 'calc(100% - 60px)' }}>
                {isRunning ? (
                  <webview ref={webviewRef} src={airiUrl} className="airi-webview" allowpopups />
                ) : (
                  <div className="airi-placeholder">
                    <SparklesIcon width={64} height={64} />
                    <h3>Project AIri</h3>
                    <p>Your AI companion with Live2D/3D avatars</p>
                    <button className="airi-action-btn primary" onClick={launchAIri}>
                      <PlayIcon width={20} height={20} /> Launch AIri
                    </button>
                  </div>
                )}
              </div>
              
              {/* Command Mode Panel */}
              {commandMode && (
                <div className="airi-command-panel">
                  <div className="airi-status-bar">
                    {discordStatus.connected && (
                      <span className="airi-status-item airi-status-online">
                        Discord: {discordStatus.tag} ({discordStatus.autoReplyChannels} channels)
                      </span>
                    )}
                    {lastCommand && (
                      <span className="airi-status-item">
                        Last: {lastCommand.type === 'airi' ? 'AI' : lastCommand.type === 'error' ? 'Error' : 'You'}
                      </span>
                    )}
                  </div>
                  
                  {/* Quick Actions */}
                  <div className="airi-quick-actions">
                    {quickActions.map((action, idx) => (
                      <button 
                        key={idx} 
                        className="airi-quick-btn"
                        onClick={action.action}
                        title={action.label}
                      >
                        <action.icon width={16} height={16} />
                        <span>{action.label}</span>
                      </button>
                    ))}
                  </div>
                  
                  {/* Command Input */}
                  <form className="airi-command-form" onSubmit={handleCommandSubmit}>
                    <input
                      type="text"
                      value={commandInput}
                      onChange={(e) => setCommandInput(e.target.value)}
                      placeholder="Ask AIRI... (e.g., play music, search, send message)"
                      className="airi-command-input"
                      disabled={isProcessing}
                    />
                    <button 
                      type="submit" 
                      className="airi-command-submit"
                      disabled={isProcessing || !commandInput.trim()}
                    >
                      {isProcessing ? (
                        <span className="airi-spinner">⟳</span>
                      ) : (
                        <SendIcon width={16} height={16} />
                      )}
                    </button>
                  </form>
                  
                  {/* Last command display */}
                  {lastCommand && (
                    <div className={`airi-last-command airi-last-${lastCommand.type}`}>
                      <strong>{lastCommand.type === 'user' ? 'You:' : 'AIRI:'}</strong>
                      <span>{lastCommand.text || JSON.stringify(lastCommand.cmd)}</span>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
