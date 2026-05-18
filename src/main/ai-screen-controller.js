/**
 * AI Screen Controller
 * Handles screen capture, mouse/keyboard control for AI automation
 */

const { desktopCapturer, screen, clipboard } = require('electron');

class AIScreenController {
  constructor() {
    this.nut = null; // Lazy loaded
  }

  async initNutJs() {
    if (!this.nut) {
      try {
        this.nut = await import('@nut-tree/nut-js');
        this.nut.configure({
          logLevel: this.nut.LogLevel.ERROR
        });
      } catch (e) {
        console.error('[ScreenController] nut-js not available:', e.message);
        return null;
      }
    }
    return this.nut;
  }

  /**
   * Take a screenshot of the primary display
   * Returns base64 PNG data URL
   */
  async takeScreenshot() {
    try {
      const primaryDisplay = screen.getPrimaryDisplay();
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: primaryDisplay.size
      });
      
      const primary = sources.find(s => s.display_id === String(primaryDisplay.id)) || sources[0];
      
      return {
        success: true,
        dataUrl: primary.thumbnail.toDataURL(),
        width: primaryDisplay.size.width,
        height: primaryDisplay.size.height,
        scaleFactor: primaryDisplay.scaleFactor
      };
    } catch (error) {
      console.error('[ScreenController] Screenshot failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get screen dimensions and info
   */
  async getScreenInfo() {
    const displays = screen.getAllDisplays();
    const primary = screen.getPrimaryDisplay();
    
    return {
      success: true,
      primary: {
        id: primary.id,
        width: primary.size.width,
        height: primary.size.height,
        x: primary.bounds.x,
        y: primary.bounds.y,
        scaleFactor: primary.scaleFactor
      },
      displays: displays.map(d => ({
        id: d.id,
        width: d.size.width,
        height: d.size.height,
        x: d.bounds.x,
        y: d.bounds.y,
        isPrimary: d.id === primary.id
      }))
    };
  }

  /**
   * Move mouse to coordinates (using nut-js if available)
   */
  async moveMouse(x, y) {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Mouse control not available (nut-js not installed)' };
    }
    
    try {
      await nut.move(nut.straightTo(nut.point(x, y)));
      return { success: true, x, y };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Click at coordinates
   */
  async click(x, y, button = 'left') {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Mouse control not available' };
    }
    
    try {
      if (x !== undefined && y !== undefined) {
        await nut.move(nut.straightTo(nut.point(x, y)));
      }
      
      const mouseButton = button === 'right' ? nut.Button.RIGHT : 
                         button === 'middle' ? nut.Button.MIDDLE : 
                         nut.Button.LEFT;
      
      await nut.mouseClick(mouseButton);
      return { success: true, x, y, button };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Double click at coordinates
   */
  async doubleClick(x, y) {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Mouse control not available' };
    }
    
    try {
      if (x !== undefined && y !== undefined) {
        await nut.move(nut.straightTo(nut.point(x, y)));
      }
      await nut.mouseDoubleClick(nut.Button.LEFT);
      return { success: true, x, y };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Scroll mouse wheel
   */
  async scroll(direction, amount = 3) {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Mouse control not available' };
    }
    
    try {
      const scrollAmount = direction === 'up' ? amount : -amount;
      await nut.scroll(-scrollAmount, nut.Axis.VERTICAL); // Negative for up
      return { success: true, direction, amount };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Type text
   */
  async typeText(text) {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Keyboard control not available' };
    }
    
    try {
      await nut.type(text);
      return { success: true, textLength: text.length };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Press a key
   */
  async pressKey(key) {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Keyboard control not available' };
    }
    
    try {
      // Map common keys to nut-js Key enum
      const keyMap = {
        'enter': nut.Key.Enter,
        'escape': nut.Key.Escape,
        'tab': nut.Key.Tab,
        'space': nut.Key.Space,
        'backspace': nut.Key.Backspace,
        'delete': nut.Key.Delete,
        'arrowup': nut.Key.Up,
        'arrowdown': nut.Key.Down,
        'arrowleft': nut.Key.Left,
        'arrowright': nut.Key.Right,
        'ctrl': nut.Key.LeftControl,
        'alt': nut.Key.LeftAlt,
        'shift': nut.Key.LeftShift,
        'f1': nut.Key.F1,
        'f2': nut.Key.F2,
        'f3': nut.Key.F3,
        'f4': nut.Key.F4,
        'f5': nut.Key.F5,
      };
      
      const nutKey = keyMap[key.toLowerCase()] || nut.Key[key.toUpperCase()];
      if (!nutKey) {
        return { success: false, error: `Unknown key: ${key}` };
      }
      
      await nut.keyTap(nutKey);
      return { success: true, key };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Press key combination (e.g., Ctrl+C)
   */
  async pressCombination(keys) {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Keyboard control not available' };
    }
    
    try {
      const keyArray = keys.map(k => {
        const keyMap = {
          'ctrl': nut.Key.LeftControl,
          'alt': nut.Key.LeftAlt,
          'shift': nut.Key.LeftShift,
          'command': nut.Key.LeftCommand,
        };
        return keyMap[k.toLowerCase()] || nut.Key[k.toUpperCase()];
      }).filter(Boolean);
      
      await nut.keyTap(keyArray[keyArray.length - 1], keyArray.slice(0, -1));
      return { success: true, keys };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Get current mouse position
   */
  async getMousePosition() {
    const nut = await this.initNutJs();
    if (!nut) {
      return { success: false, error: 'Mouse control not available' };
    }
    
    try {
      const pos = await nut.getMousePosition();
      return { success: true, x: pos.x, y: pos.y };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Get clipboard text
   */
  getClipboard() {
    try {
      const text = clipboard.readText();
      return { success: true, text, hasContent: !!text };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Set clipboard text
   */
  setClipboard(text) {
    try {
      clipboard.writeText(text);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Get active window info (if supported)
   */
  async getActiveWindow() {
    return { 
      success: false, 
      error: 'getActiveWindow not implemented - requires additional native dependencies' 
    };
  }
}

module.exports = { AIScreenController };
