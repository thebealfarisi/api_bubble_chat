/**
 * Talita Text-Only Chat Widget
 * Lightweight embeddable chat widget for text-only conversations
 * Supports custom JSON payloads, streaming, and flexible configuration
 * 
 * @version 2.2.0
 * @author Talita Team
 */

(function() {
  'use strict';

  // ============================================
  // DEFAULT CONFIGURATION
  // ============================================
  const DEFAULTS = {
    apiEndpoint: '',
    apiMethod: 'POST',
    apiHeaders: { 'Content-Type': 'application/json' },
    payloadTemplate: '{"message": "{{input}}"}',
    responsePath: 'message',
    sessionKey: 'talita_session',
    enableSession: true,
    widgetTitle: 'Chat Assistant',
    widgetPosition: 'bottom-right',
    primaryColor: '#2563eb',
    autoOpen: false,
    placeholder: 'Type a message...',
    welcomeMessage: 'Hello! How can I help you today?',
    enableMarkdown: true,
    enableTypingIndicator: true,
    typingIndicatorText: 'Typing...',
    errorMessage: 'Sorry, something went wrong. Please try again.',
    networkErrorMessage: 'Network error. Please check your connection.',
    scrollBehavior: 'smooth',
    streamMode: 'fetch',
    streamPath: 'message',
    streamEventName: 'message',
    websocketUrl: '',
    enableStreamBuffer: true,
    streamBufferInterval: 50,
    streamEndMarker: null,
    // Security
    allowedDomains: '',
    enforceHttps: false,
    sandboxMode: false,
    enablePIIMasking: true,
    enableInputSanitization: true,
    enableTamperDetection: true,
    maxInputLength: 4000,
    allowedIframeParents: '',
    recaptchaEnabled: false,
    recaptchaSiteKey: ''
  };

  // ============================================
  // UTILITY FUNCTIONS
  // ============================================
  const Utils = {
    uuid() {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    },

    getValueByPath(obj, path) {
      if (!path) return obj;
      return path.split('.').reduce((current, key) => {
        return current && current[key] !== undefined ? current[key] : null;
      }, obj);
    },

    escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    },

    parseMarkdown(text) {
      if (!text) return '';
      let html = this.escapeHtml(text);
      html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
      html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
      html = html.replace(/_(.+?)_/g, '<em>$1</em>');
      html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      html = html.replace(/\n/g, '<br>');
      return html;
    }
  };

  // ============================================
  // SECURITY MODULE
  // ============================================
  const Security = {
    deriveKey() {
      const domain = window.location.origin || 'unknown';
      const ua = navigator.userAgent || 'unknown';
      const salt = 'talita_v2';
      let hash = 0;
      const str = domain + ua + salt;
      for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
      }
      return Math.abs(hash).toString(16).padStart(16, '0');
    },

    encrypt(text) {
      if (!text) return '';
      const key = this.deriveKey();
      let result = '';
      for (let i = 0; i < text.length; i++) {
        result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      }
      return btoa(result);
    },

    decrypt(encrypted) {
      if (!encrypted) return '';
      try {
        const key = this.deriveKey();
        const text = atob(encrypted);
        let result = '';
        for (let i = 0; i < text.length; i++) {
          result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
        }
        return result;
      } catch (e) {
        return '';
      }
    },

    sanitizeInput(text, maxLength = 4000) {
      if (!text || typeof text !== 'string') return '';
      text = text.replace(/\x00/g, '');
      text = text.substring(0, maxLength);
      const dangerousPatterns = [
        /<script[^>]*>.*?<\/script>/gi,
        /javascript:/gi,
        /on\w+\s*=/gi,
        /data:text\/html/gi,
        /<iframe/gi,
        /<object/gi,
        /<embed/gi
      ];
      dangerousPatterns.forEach(pattern => {
        text = text.replace(pattern, '');
      });
      return text.trim();
    },

    detectPII(text) {
      if (!text || typeof text !== 'string') return text;
      text = text.replace(/\b\d{16}\b/g, '[NIK-MASKED]');
      text = text.replace(/\b(?:\d[\s-]*?){13,19}\b/g, '[CC-MASKED]');
      text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[EMAIL-MASKED]');
      text = text.replace(/\b(?:\+62|62|0)[\s-]?8\d{1}[\s-]?\d{3}[\s-]?\d{4}[\s-]?\d{0,4}\b/g, '[PHONE-MASKED]');
      return text;
    },

    checkDomainWhitelist(allowedDomains) {
      if (!allowedDomains || allowedDomains === '*') return { allowed: true };
      const currentDomain = window.location.origin;
      const domains = allowedDomains.split(',').map(d => d.trim()).filter(d => d);
      if (domains.length === 0) return { allowed: true };
      const allowed = domains.some(domain => {
        if (domain === '*') return true;
        return currentDomain.includes(domain);
      });
      return { allowed, currentDomain, allowedDomains: domains };
    },

    checkHttps(enforceHttps) {
      if (!enforceHttps) return { secure: true };
      const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const isHttps = window.location.protocol === 'https:';
      return { secure: isLocalhost || isHttps, isLocalhost, isHttps };
    },

    checkClickjacking(sandboxMode, allowedParents) {
      const isInIframe = window.self !== window.top;
      if (!isInIframe) return { allowed: true };
      if (sandboxMode) return { allowed: true, sandboxed: true };
      if (allowedParents) {
        const parents = allowedParents.split(',').map(d => d.trim()).filter(d => d);
        try {
          const parentOrigin = document.referrer ? new URL(document.referrer).origin : '';
          const allowed = parents.some(parent => parentOrigin.includes(parent));
          if (allowed) return { allowed: true, parentOrigin };
        } catch (e) {}
      }
      return {
        allowed: false,
        reason: 'Widget cannot run in iframe. Use data-sandbox-mode="true" for iframe embedding.'
      };
    },

    computeHash(element) {
      if (!element) return '';
      const html = element.outerHTML || '';
      let hash = 0;
      for (let i = 0; i < html.length; i++) {
        const char = html.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
      }
      return hash.toString(16);
    },

    verifyIntegrity(containerElement, expectedHash) {
      if (!expectedHash || !containerElement) return { tampered: false };
      const currentHash = this.computeHash(containerElement);
      return { tampered: currentHash !== expectedHash, currentHash, expectedHash };
    }
  };

  // ============================================
  // TEMPLATE ENGINE
  // ============================================
  class TemplateEngine {
    constructor(template, placeholders) {
      this.template = template;
      this.placeholders = placeholders;
    }

    render() {
      let result = this.template;
      for (const [key, value] of Object.entries(this.placeholders)) {
        const regex = new RegExp(`{{${key}}}`, 'g');
        result = result.replace(regex, value);
      }
      result = result.replace(/{{[^}]+}}/g, '');
      return result;
    }

    renderAsJson() {
      const rendered = this.render();
      try {
        return JSON.parse(rendered);
      } catch (e) {
        console.error('Template rendered invalid JSON:', rendered);
        throw new Error('Invalid JSON payload template');
      }
    }
  }

  // ============================================
  // SESSION MANAGER
  // ============================================
  class SessionManager {
    constructor(config) {
      this.enabled = config.enableSession;
      this.key = config.sessionKey;
      this.storage = window.sessionStorage;
      this.useEncryption = true;
    }

    get() {
      if (!this.enabled) return null;
      try {
        const data = this.storage.getItem(this.key);
        if (!data) return null;
        const decrypted = Security.decrypt(data);
        return decrypted ? JSON.parse(decrypted) : null;
      } catch (e) {
        return null;
      }
    }

    set(value) {
      if (!this.enabled) return;
      const encrypted = Security.encrypt(JSON.stringify(value));
      this.storage.setItem(this.key, encrypted);
    }

    clear() {
      this.storage.removeItem(this.key);
    }
  }

  // ============================================
  // STREAM CLIENT
  // ============================================
  class StreamClient {
    constructor(config) {
      this.endpoint = config.apiEndpoint;
      this.method = config.apiMethod;
      this.headers = config.apiHeaders;
      this.responsePath = config.responsePath;
      this.streamPath = config.streamPath;
      this.streamEventName = config.streamEventName;
      this.websocketUrl = config.websocketUrl || config.apiEndpoint;
      this.streamMode = config.streamMode;
      this.streamEndMarker = config.streamEndMarker;
      this.config = config;
      this.ws = null;
      this.eventSource = null;
    }

    async send(payload, callbacks = {}) {
      switch (this.streamMode) {
        case 'sse':
          return this.sendSSE(payload, callbacks);
        case 'websocket':
          return this.sendWebSocket(payload, callbacks);
        case 'fetch':
        default:
          return this.sendFetch(payload, callbacks);
      }
    }

    async sendFetch(payload, callbacks) {
      const options = {
        method: this.method,
        headers: this.headers,
        body: JSON.stringify(payload)
      };

      const response = await fetch(this.endpoint, options);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      const message = Utils.getValueByPath(data, this.responsePath);
      
      if (callbacks.onComplete) {
        callbacks.onComplete({
          raw: data,
          message: message || JSON.stringify(data),
          sessionToken: data.session_token || data.session || null
        });
      }
      
      return {
        raw: data,
        message: message || JSON.stringify(data),
        sessionToken: data.session_token || data.session || null
      };
    }

    sendSSE(payload, callbacks) {
      return new Promise((resolve, reject) => {
        let fullMessage = '';
        let sessionToken = null;
        let buffer = '';
        let bufferTimer = null;

        const flushBuffer = () => {
          if (buffer && callbacks.onChunk) {
            callbacks.onChunk(buffer);
            fullMessage += buffer;
            buffer = '';
          }
        };

        if (this.method.toUpperCase() === 'GET') {
          const params = new URLSearchParams();
          Object.entries(payload).forEach(([key, value]) => {
            params.append(key, typeof value === 'object' ? JSON.stringify(value) : value);
          });
          const url = `${this.endpoint}?${params.toString()}`;
          this.eventSource = new EventSource(url);
        } else {
          this.sendSSEPost(payload, callbacks, resolve, reject);
          return;
        }

        this.eventSource.addEventListener(this.streamEventName, (event) => {
          try {
            const data = JSON.parse(event.data);
            if (this.streamEndMarker && event.data === this.streamEndMarker) {
              flushBuffer();
              this.close();
              if (callbacks.onComplete) {
                callbacks.onComplete({ raw: data, message: fullMessage, sessionToken });
              }
              resolve({ raw: data, message: fullMessage, sessionToken });
              return;
            }
            const chunk = Utils.getValueByPath(data, this.streamPath) || event.data;
            if (this.config.enableStreamBuffer) {
              buffer += chunk;
              if (bufferTimer) clearTimeout(bufferTimer);
              bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
            } else {
              if (callbacks.onChunk) callbacks.onChunk(chunk);
              fullMessage += chunk;
            }
            if (data.session_token || data.session) {
              sessionToken = data.session_token || data.session;
            }
          } catch (e) {
            const chunk = event.data;
            if (this.streamEndMarker && chunk === this.streamEndMarker) {
              flushBuffer();
              this.close();
              if (callbacks.onComplete) {
                callbacks.onComplete({ raw: {}, message: fullMessage, sessionToken });
              }
              resolve({ raw: {}, message: fullMessage, sessionToken });
              return;
            }
            if (this.config.enableStreamBuffer) {
              buffer += chunk;
              if (bufferTimer) clearTimeout(bufferTimer);
              bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
            } else {
              if (callbacks.onChunk) callbacks.onChunk(chunk);
              fullMessage += chunk;
            }
          }
        });

        this.eventSource.onerror = (error) => {
          flushBuffer();
          this.close();
          if (callbacks.onError) callbacks.onError(error);
          reject(new Error('SSE connection error'));
        };
      });
    }

    async sendSSEPost(payload, callbacks, resolve, reject) {
      let fullMessage = '';
      let sessionToken = null;
      let buffer = '';
      let bufferTimer = null;

      const flushBuffer = () => {
        if (buffer && callbacks.onChunk) {
          callbacks.onChunk(buffer);
          fullMessage += buffer;
          buffer = '';
        }
      };

      try {
        const response = await fetch(this.endpoint, {
          method: this.method,
          headers: this.headers,
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const dataStr = line.slice(6);
              
              if (this.streamEndMarker && dataStr === this.streamEndMarker) {
                flushBuffer();
                if (callbacks.onComplete) {
                  callbacks.onComplete({ raw: {}, message: fullMessage, sessionToken });
                }
                resolve({ raw: {}, message: fullMessage, sessionToken });
                return;
              }
              
              try {
                const data = JSON.parse(dataStr);
                const content = Utils.getValueByPath(data, this.streamPath) || dataStr;
                
                if (data.session_token || data.session) {
                  sessionToken = data.session_token || data.session;
                }
                
                if (this.config.enableStreamBuffer) {
                  buffer += content;
                  if (bufferTimer) clearTimeout(bufferTimer);
                  bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
                } else {
                  if (callbacks.onChunk) callbacks.onChunk(content);
                  fullMessage += content;
                }
              } catch (e) {
                if (this.config.enableStreamBuffer) {
                  buffer += dataStr;
                  if (bufferTimer) clearTimeout(bufferTimer);
                  bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
                } else {
                  if (callbacks.onChunk) callbacks.onChunk(dataStr);
                  fullMessage += dataStr;
                }
              }
            }
          }
        }

        flushBuffer();
        if (callbacks.onComplete) {
          callbacks.onComplete({ raw: {}, message: fullMessage, sessionToken });
        }
        resolve({ raw: {}, message: fullMessage, sessionToken });
      } catch (error) {
        if (callbacks.onError) callbacks.onError(error);
        reject(error);
      }
    }

    sendWebSocket(payload, callbacks) {
      return new Promise((resolve, reject) => {
        let fullMessage = '';
        let sessionToken = null;
        let buffer = '';
        let bufferTimer = null;
        let isResolved = false;

        const flushBuffer = () => {
          if (buffer && callbacks.onChunk) {
            callbacks.onChunk(buffer);
            fullMessage += buffer;
            buffer = '';
          }
        };

        const wsUrl = this.websocketUrl.replace(/^http/, 'ws').replace(/^https/, 'wss');
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
          this.ws.send(JSON.stringify(payload));
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            
            if (this.streamEndMarker && event.data === this.streamEndMarker) {
              flushBuffer();
              if (!isResolved) {
                isResolved = true;
                if (callbacks.onComplete) {
                  callbacks.onComplete({ raw: data, message: fullMessage, sessionToken });
                }
                resolve({ raw: data, message: fullMessage, sessionToken });
              }
              return;
            }
            
            if (data.end_of_stream || data.done || data.finished) {
              flushBuffer();
              if (!isResolved) {
                isResolved = true;
                if (callbacks.onComplete) {
                  callbacks.onComplete({ raw: data, message: fullMessage, sessionToken });
                }
                resolve({ raw: data, message: fullMessage, sessionToken });
              }
              return;
            }
            
            const chunk = Utils.getValueByPath(data, this.streamPath) || 
                         Utils.getValueByPath(data, this.responsePath) || 
                         event.data;
            
            if (data.session_token || data.session) {
              sessionToken = data.session_token || data.session;
            }
            
            if (this.config.enableStreamBuffer) {
              buffer += chunk;
              if (bufferTimer) clearTimeout(bufferTimer);
              bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
            } else {
              if (callbacks.onChunk) callbacks.onChunk(chunk);
              fullMessage += chunk;
            }
          } catch (e) {
            const chunk = event.data;
            
            if (this.streamEndMarker && chunk === this.streamEndMarker) {
              flushBuffer();
              if (!isResolved) {
                isResolved = true;
                if (callbacks.onComplete) {
                  callbacks.onComplete({ raw: {}, message: fullMessage, sessionToken });
                }
                resolve({ raw: {}, message: fullMessage, sessionToken });
              }
              return;
            }
            
            if (this.config.enableStreamBuffer) {
              buffer += chunk;
              if (bufferTimer) clearTimeout(bufferTimer);
              bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
            } else {
              if (callbacks.onChunk) callbacks.onChunk(chunk);
              fullMessage += chunk;
            }
          }
        };

        this.ws.onerror = (error) => {
          flushBuffer();
          if (!isResolved) {
            isResolved = true;
            if (callbacks.onError) callbacks.onError(error);
            reject(new Error('WebSocket error'));
          }
        };

        this.ws.onclose = () => {
          flushBuffer();
          if (!isResolved) {
            isResolved = true;
            if (callbacks.onComplete) {
              callbacks.onComplete({ raw: {}, message: fullMessage, sessionToken });
            }
            resolve({ raw: {}, message: fullMessage, sessionToken });
          }
        };
      });
    }

    close() {
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }
    }
  }

  // ============================================
  // UI COMPONENTS
  // ============================================
  class WidgetUI {
    constructor(config) {
      this.config = config;
      this.elements = {};
      this.isOpen = false;
      this.isTyping = false;
    }

    create() {
      this.createStyles();
      this.createContainer();
      this.createToggleButton();
      this.createChatWindow();
      this.createHeader();
      this.createMessagesArea();
      this.createInputArea();
      this.createLoadingOverlay();
      this.attachToDOM();
    }

    createStyles() {
      const style = document.createElement('style');
      style.id = 'talita-text-widget-styles';
      
      const position = this.config.widgetPosition;
      const [vertical, horizontal] = position.split('-');
      
      style.textContent = `
        .talita-text-widget-container {
          --talita-primary: ${this.config.primaryColor};
          --talita-primary-hover: ${this.adjustColor(this.config.primaryColor, -20)};
          --talita-bg: #ffffff;
          --talita-text: #1f2937;
          --talita-border: #e5e7eb;
          --talita-user-bg: ${this.config.primaryColor};
          --talita-user-text: #ffffff;
          --talita-bot-bg: #f3f4f6;
          --talita-bot-text: #1f2937;
          --talita-shadow: 0 10px 40px rgba(0,0,0,0.15);
          --talita-radius: 16px;
          --talita-radius-sm: 12px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        }

        .talita-text-widget-container * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .talita-text-toggle-btn {
          position: fixed;
          ${vertical}: 20px;
          ${horizontal}: 20px;
          width: 56px;
          height: 56px;
          border-radius: 50%;
          background: var(--talita-primary);
          color: white;
          border: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 20px rgba(0,0,0,0.2);
          transition: all 0.3s ease;
          z-index: 999999;
          font-size: 24px;
        }

        .talita-text-toggle-btn:hover {
          transform: scale(1.1);
          background: var(--talita-primary-hover);
        }

        .talita-text-toggle-btn.hidden {
          opacity: 0;
          pointer-events: none;
          transform: scale(0.8);
        }

        .talita-text-chat-window {
          position: fixed;
          ${vertical}: 90px;
          ${horizontal}: 20px;
          width: 380px;
          height: 550px;
          background: var(--talita-bg);
          border-radius: var(--talita-radius);
          box-shadow: var(--talita-shadow);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          z-index: 999998;
          opacity: 0;
          transform: translateY(20px) scale(0.95);
          pointer-events: none;
        }

        .talita-text-chat-window.open {
          opacity: 1;
          transform: translateY(0) scale(1);
          pointer-events: all;
        }

        .talita-text-chat-header {
          background: var(--talita-primary);
          color: white;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-shrink: 0;
        }

        .talita-text-chat-header h3 {
          font-size: 16px;
          font-weight: 600;
          margin: 0;
        }

        .talita-text-chat-header .talita-text-close-btn {
          background: none;
          border: none;
          color: white;
          font-size: 20px;
          cursor: pointer;
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          transition: background 0.2s;
        }

        .talita-text-chat-header .talita-text-close-btn:hover {
          background: rgba(255,255,255,0.2);
        }

        .talita-text-messages {
          flex: 1;
          overflow-y: auto;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          scroll-behavior: ${this.config.scrollBehavior};
        }

        .talita-text-messages::-webkit-scrollbar {
          width: 6px;
        }

        .talita-text-messages::-webkit-scrollbar-track {
          background: transparent;
        }

        .talita-text-messages::-webkit-scrollbar-thumb {
          background: #d1d5db;
          border-radius: 3px;
        }

        .talita-text-message {
          max-width: 85%;
          padding: 12px 16px;
          border-radius: var(--talita-radius-sm);
          font-size: 14px;
          line-height: 1.5;
          word-wrap: break-word;
          animation: talitaTextMessageIn 0.3s ease;
        }

        @keyframes talitaTextMessageIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .talita-text-message.user {
          background: var(--talita-user-bg);
          color: var(--talita-user-text);
          align-self: flex-end;
          border-bottom-right-radius: 4px;
        }

        .talita-text-message.bot {
          background: var(--talita-bot-bg);
          color: var(--talita-bot-text);
          align-self: flex-start;
          border-bottom-left-radius: 4px;
        }

        .talita-text-message.error {
          background: #fef2f2;
          color: #dc2626;
          align-self: center;
          font-size: 13px;
          border: 1px solid #fecaca;
        }

        .talita-text-message.typing {
          background: var(--talita-bot-bg);
          color: var(--talita-bot-text);
          align-self: flex-start;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 16px;
        }

        .talita-text-message[data-is-stream="true"] {
          min-height: 44px;
        }

        .talita-text-message[data-is-stream="true"]::after {
          content: '';
          display: inline-block;
          width: 2px;
          height: 1em;
          background: var(--talita-primary);
          margin-left: 4px;
          animation: talitaTextCursorBlink 1s infinite;
          vertical-align: text-bottom;
        }

        @keyframes talitaTextCursorBlink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }

        .talita-text-typing-dots {
          display: flex;
          gap: 4px;
        }

        .talita-text-typing-dots span {
          width: 8px;
          height: 8px;
          background: currentColor;
          border-radius: 50%;
          animation: talitaTextTypingBounce 1.4s infinite ease-in-out both;
          opacity: 0.6;
        }

        .talita-text-typing-dots span:nth-child(1) { animation-delay: -0.32s; }
        .talita-text-typing-dots span:nth-child(2) { animation-delay: -0.16s; }

        @keyframes talitaTextTypingBounce {
          0%, 80%, 100% { transform: scale(0); }
          40% { transform: scale(1); }
        }

        .talita-text-message pre {
          background: #1f2937;
          color: #e5e7eb;
          padding: 12px;
          border-radius: 8px;
          overflow-x: auto;
          font-size: 13px;
          margin: 8px 0;
        }

        .talita-text-message code {
          background: rgba(0,0,0,0.05);
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 13px;
          font-family: 'Monaco', 'Menlo', monospace;
        }

        .talita-text-message a {
          color: var(--talita-primary);
          text-decoration: underline;
        }

        .talita-text-input-area {
          padding: 12px 16px;
          border-top: 1px solid var(--talita-border);
          display: flex;
          gap: 8px;
          align-items: flex-end;
          flex-shrink: 0;
          background: var(--talita-bg);
        }

        .talita-text-input-wrapper {
          flex: 1;
          position: relative;
        }

        .talita-text-textarea {
          width: 100%;
          min-height: 44px;
          max-height: 120px;
          padding: 10px 14px;
          border: 1px solid var(--talita-border);
          border-radius: var(--talita-radius-sm);
          font-size: 14px;
          resize: none;
          outline: none;
          transition: border-color 0.2s;
          font-family: inherit;
        }

        .talita-text-textarea:focus {
          border-color: var(--talita-primary);
        }

        .talita-text-textarea::placeholder {
          color: #9ca3af;
        }

        .talita-text-send-btn {
          width: 44px;
          height: 44px;
          border-radius: var(--talita-radius-sm);
          border: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
          flex-shrink: 0;
          background: var(--talita-primary);
          color: white;
        }

        .talita-text-send-btn:hover {
          background: var(--talita-primary-hover);
        }

        .talita-text-send-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .talita-text-loading-overlay {
          position: absolute;
          inset: 0;
          background: rgba(255,255,255,0.9);
          display: none;
          align-items: center;
          justify-content: center;
          z-index: 10;
          border-radius: var(--talita-radius);
        }

        .talita-text-loading-overlay.active {
          display: flex;
        }

        .talita-text-spinner {
          width: 40px;
          height: 40px;
          border: 3px solid #e5e7eb;
          border-top-color: var(--talita-primary);
          border-radius: 50%;
          animation: talitaTextSpin 0.8s linear infinite;
        }

        @keyframes talitaTextSpin {
          to { transform: rotate(360deg); }
        }

        .talita-text-toast {
          position: absolute;
          top: 16px;
          left: 50%;
          transform: translateX(-50%) translateY(-100px);
          background: #1f2937;
          color: white;
          padding: 10px 20px;
          border-radius: 8px;
          font-size: 13px;
          z-index: 30;
          transition: transform 0.3s ease;
          white-space: nowrap;
        }

        .talita-text-toast.show {
          transform: translateX(-50%) translateY(0);
        }

        .talita-text-toast.error {
          background: #dc2626;
        }

        @media (max-width: 480px) {
          .talita-text-chat-window {
            width: 100%;
            height: 100%;
            ${vertical}: 0;
            ${horizontal}: 0;
            border-radius: 0;
            max-height: 100vh;
          }
          
          .talita-text-toggle-btn {
            ${vertical}: 16px;
            ${horizontal}: 16px;
          }
        }
      `;
      
      if (!document.getElementById('talita-text-widget-styles')) {
        document.head.appendChild(style);
      }
    }

    adjustColor(hex, amount) {
      const num = parseInt(hex.replace('#', ''), 16);
      const r = Math.max(0, Math.min(255, (num >> 16) + amount));
      const g = Math.max(0, Math.min(255, ((num >> 8) & 0x00FF) + amount));
      const b = Math.max(0, Math.min(255, (num & 0x0000FF) + amount));
      return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
    }

    createContainer() {
      this.elements.container = document.createElement('div');
      this.elements.container.className = 'talita-text-widget-container';
    }

    createToggleButton() {
      const btn = document.createElement('button');
      btn.className = 'talita-text-toggle-btn';
      btn.innerHTML = '💬';
      btn.setAttribute('aria-label', 'Open chat');
      this.elements.toggleBtn = btn;
    }

    createChatWindow() {
      const window = document.createElement('div');
      window.className = 'talita-text-chat-window';
      if (this.config.autoOpen) window.classList.add('open');
      this.elements.chatWindow = window;
    }

    createHeader() {
      const header = document.createElement('div');
      header.className = 'talita-text-chat-header';
      header.innerHTML = `
        <h3>${Utils.escapeHtml(this.config.widgetTitle)}</h3>
        <button class="talita-text-close-btn" aria-label="Close chat">×</button>
      `;
      this.elements.header = header;
      this.elements.closeBtn = header.querySelector('.talita-text-close-btn');
    }

    createMessagesArea() {
      const messages = document.createElement('div');
      messages.className = 'talita-text-messages';
      this.elements.messages = messages;
    }

    createInputArea() {
      const area = document.createElement('div');
      area.className = 'talita-text-input-area';
      
      const wrapper = document.createElement('div');
      wrapper.className = 'talita-text-input-wrapper';
      
      const textarea = document.createElement('textarea');
      textarea.className = 'talita-text-textarea';
      textarea.placeholder = this.config.placeholder;
      textarea.rows = 1;
      
      const sendBtn = document.createElement('button');
      sendBtn.className = 'talita-text-send-btn';
      sendBtn.innerHTML = '➤';
      sendBtn.setAttribute('aria-label', 'Send message');
      
      wrapper.appendChild(textarea);
      area.appendChild(wrapper);
      area.appendChild(sendBtn);
      
      this.elements.inputArea = area;
      this.elements.textarea = textarea;
      this.elements.sendBtn = sendBtn;
    }

    createLoadingOverlay() {
      const overlay = document.createElement('div');
      overlay.className = 'talita-text-loading-overlay';
      overlay.innerHTML = '<div class="talita-text-spinner"></div>';
      
      const toast = document.createElement('div');
      toast.className = 'talita-text-toast';
      
      this.elements.loadingOverlay = overlay;
      this.elements.toast = toast;
    }

    attachToDOM() {
      const chatBody = document.createElement('div');
      chatBody.style.position = 'relative';
      chatBody.style.flex = '1';
      chatBody.style.display = 'flex';
      chatBody.style.flexDirection = 'column';
      chatBody.style.overflow = 'hidden';
      
      chatBody.appendChild(this.elements.messages);
      chatBody.appendChild(this.elements.loadingOverlay);
      chatBody.appendChild(this.elements.toast);
      
      this.elements.chatWindow.appendChild(this.elements.header);
      this.elements.chatWindow.appendChild(chatBody);
      this.elements.chatWindow.appendChild(this.elements.inputArea);
      
      this.elements.container.appendChild(this.elements.toggleBtn);
      this.elements.container.appendChild(this.elements.chatWindow);
      
      document.body.appendChild(this.elements.container);
    }

    toggle() {
      this.isOpen = !this.isOpen;
      this.elements.chatWindow.classList.toggle('open', this.isOpen);
      this.elements.toggleBtn.classList.toggle('hidden', this.isOpen);
      
      if (this.isOpen) {
        setTimeout(() => this.elements.textarea.focus(), 300);
      }
    }

    open() {
      if (!this.isOpen) this.toggle();
    }

    close() {
      if (this.isOpen) this.toggle();
    }

    addMessage(content, sender = 'bot', options = {}) {
      const msg = document.createElement('div');
      msg.className = `talita-text-message ${sender}`;
      
      if (options.isStream) {
        msg.dataset.rawText = '';
        msg.dataset.isStream = 'true';
      } else if (options.isHtml) {
        msg.innerHTML = content;
      } else {
        msg.innerHTML = this.config.enableMarkdown 
          ? Utils.parseMarkdown(content) 
          : Utils.escapeHtml(content);
      }
      
      this.elements.messages.appendChild(msg);
      this.scrollToBottom();
      
      return msg;
    }

    appendToStreamMessage(msgElement, chunk) {
      if (!msgElement || !msgElement.dataset.isStream) return;
      
      let rawText = msgElement.dataset.rawText || '';
      rawText += chunk;
      msgElement.dataset.rawText = rawText;
      
      if (this.config.enableMarkdown) {
        msgElement.innerHTML = Utils.parseMarkdown(rawText);
      } else {
        msgElement.textContent = rawText;
      }
      
      this.scrollToBottom();
    }

    showTyping() {
      if (this.isTyping) return;
      this.isTyping = true;
      
      const typing = document.createElement('div');
      typing.className = 'talita-text-message typing';
      typing.id = 'talita-text-typing-indicator';
      typing.innerHTML = `
        <span>${this.config.typingIndicatorText}</span>
        <div class="talita-text-typing-dots">
          <span></span><span></span><span></span>
        </div>
      `;
      
      this.elements.messages.appendChild(typing);
      this.scrollToBottom();
    }

    hideTyping() {
      this.isTyping = false;
      const typing = document.getElementById('talita-text-typing-indicator');
      if (typing) typing.remove();
    }

    showLoading() {
      this.elements.loadingOverlay.classList.add('active');
    }

    hideLoading() {
      this.elements.loadingOverlay.classList.remove('active');
    }

    showToast(message, type = 'info') {
      this.elements.toast.textContent = message;
      this.elements.toast.className = `talita-text-toast ${type} show`;
      
      setTimeout(() => {
        this.elements.toast.classList.remove('show');
      }, 3000);
    }

    scrollToBottom() {
      this.elements.messages.scrollTop = this.elements.messages.scrollHeight;
    }

    clearInput() {
      this.elements.textarea.value = '';
      this.elements.textarea.style.height = 'auto';
    }

    getInputValue() {
      return this.elements.textarea.value.trim();
    }

    setInputValue(value) {
      this.elements.textarea.value = value;
    }

    disableInput() {
      this.elements.textarea.disabled = true;
      this.elements.sendBtn.disabled = true;
    }

    enableInput() {
      this.elements.textarea.disabled = false;
      this.elements.sendBtn.disabled = false;
      this.elements.textarea.focus();
    }
  }

  // ============================================
  // MAIN WIDGET CLASS
  // ============================================
  class TalitaTextWidget {
    constructor(config) {
      this.config = { ...DEFAULTS, ...config };
      this.session = new SessionManager(this.config);
      this.api = new StreamClient(this.config);
      this.ui = new WidgetUI(this.config);
      
      this.init();
    }

    init() {
      const securityResult = this.runSecurityChecks();
      if (!securityResult.passed) {
        console.error('TalitaTextWidget Security Error:', securityResult.reason);
        this.showSecurityError(securityResult.reason);
        return;
      }
      
      this.ui.create();
      this.bindEvents();
      
      if (this.config.welcomeMessage) {
        this.ui.addMessage(this.config.welcomeMessage, 'bot');
      }
      
      if (this.config.autoOpen) {
        this.ui.open();
      }
      
      if (this.config.enableTamperDetection) {
        this.initialHash = Security.computeHash(this.ui.elements.container);
      }
    }

    runSecurityChecks() {
      const domainCheck = Security.checkDomainWhitelist(this.config.allowedDomains);
      if (!domainCheck.allowed) {
        return {
          passed: false,
          reason: `Domain not authorized. Current: ${domainCheck.currentDomain}. Allowed: ${domainCheck.allowedDomains.join(', ')}`
        };
      }
      
      const httpsCheck = Security.checkHttps(this.config.enforceHttps);
      if (!httpsCheck.secure) {
        return {
          passed: false,
          reason: 'HTTPS is required. Please access this page via HTTPS.'
        };
      }
      
      const iframeCheck = Security.checkClickjacking(
        this.config.sandboxMode,
        this.config.allowedIframeParents
      );
      if (!iframeCheck.allowed) {
        return {
          passed: false,
          reason: iframeCheck.reason
        };
      }
      
      return { passed: true };
    }

    showSecurityError(reason) {
      const errorDiv = document.createElement('div');
      errorDiv.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: #dc2626;
        color: white;
        padding: 16px 20px;
        border-radius: 12px;
        font-family: sans-serif;
        font-size: 14px;
        max-width: 300px;
        z-index: 999999;
        box-shadow: 0 4px 20px rgba(0,0,0,0.2);
      `;
      errorDiv.innerHTML = `
        <strong>Security Error</strong><br>
        <span style="font-size: 12px; opacity: 0.9;">${Utils.escapeHtml(reason)}</span>
      `;
      document.body.appendChild(errorDiv);
    }

    bindEvents() {
      this.ui.elements.toggleBtn.addEventListener('click', () => this.ui.toggle());
      this.ui.elements.closeBtn.addEventListener('click', () => {
        this.ui.close();
        this.api.close();
      });
      
      this.ui.elements.sendBtn.addEventListener('click', () => this.sendMessage());
      
      this.ui.elements.textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.sendMessage();
        }
      });
      
      this.ui.elements.textarea.addEventListener('input', () => {
        const ta = this.ui.elements.textarea;
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
      });
    }

    async sendMessage() {
      let text = this.ui.getInputValue();
      
      if (!text) return;
      
      if (this.config.enableInputSanitization) {
        text = Security.sanitizeInput(text, this.config.maxInputLength);
      }
      
      if (this.config.enablePIIMasking && text) {
        text = Security.detectPII(text);
      }
      
      if (this.config.enableTamperDetection && this.initialHash) {
        const integrity = Security.verifyIntegrity(this.ui.elements.container, this.initialHash);
        if (integrity.tampered) {
          console.error('TalitaTextWidget: DOM tampering detected');
          this.ui.showToast('Security warning: Widget may have been modified', 'error');
        }
      }
      
      this.ui.addMessage(text, 'user');
      this.ui.clearInput();
      this.ui.disableInput();
      
      try {
        const payload = await this.buildPayload(text);
        
        const isStreaming = this.config.streamMode !== 'fetch';
        
        if (isStreaming) {
          const streamMsg = this.ui.addMessage('', 'bot', { isStream: true });
          
          const callbacks = {
            onChunk: (chunk) => {
              this.ui.appendToStreamMessage(streamMsg, chunk);
              this.ui.scrollToBottom();
            },
            onComplete: (response) => {
              if (response.sessionToken) {
                this.session.set(response.sessionToken);
              }
              this.ui.enableInput();
            },
            onError: (error) => {
              console.error('TalitaTextWidget Stream Error:', error);
              const errorMsg = error.message.includes('Network') || error.message.includes('fetch')
                ? this.config.networkErrorMessage 
                : this.config.errorMessage;
              this.ui.addMessage(errorMsg, 'error');
              this.ui.showToast(errorMsg, 'error');
              this.ui.enableInput();
            }
          };
          
          await this.api.send(payload, callbacks);
          
        } else {
          if (this.config.enableTypingIndicator) {
            this.ui.showTyping();
          } else {
            this.ui.showLoading();
          }
          
          const response = await this.api.send(payload);
          
          if (response.sessionToken) {
            this.session.set(response.sessionToken);
          }
          
          this.ui.hideTyping();
          this.ui.hideLoading();
          this.ui.addMessage(response.message, 'bot');
        }
        
      } catch (error) {
        console.error('TalitaTextWidget Error:', error);
        this.ui.hideTyping();
        this.ui.hideLoading();
        
        const errorMsg = error.message.includes('Network') || error.message.includes('fetch')
          ? this.config.networkErrorMessage 
          : this.config.errorMessage;
        
        this.ui.addMessage(errorMsg, 'error');
        this.ui.showToast(errorMsg, 'error');
      } finally {
        if (this.config.streamMode === 'fetch') {
          this.ui.enableInput();
        }
      }
    }

    async buildPayload(text) {
      const sessionToken = this.session.get();
      const timestamp = new Date().toISOString();
      
      const placeholders = {
        'input': text || '',
        'message': text || '',
        'query': text || '',
        'prompt': text || '',
        'session': sessionToken || '',
        'session_token': sessionToken || '',
        'timestamp': timestamp,
        'uuid': Utils.uuid()
      };
      
      Object.keys(this.config).forEach(key => {
        if (key.startsWith('custom')) {
          const placeholderName = key.replace('custom', '').toLowerCase();
          placeholders[placeholderName] = this.config[key];
        }
      });
      
      const template = new TemplateEngine(this.config.payloadTemplate, placeholders);
      return template.renderAsJson();
    }
  }

  // ============================================
  // INITIALIZATION
  // ============================================
  function init() {
    const scriptTag = document.querySelector('script[data-chat-widget]');
    if (!scriptTag) {
      console.error('TalitaTextWidget: No script tag with [data-chat-widget] found');
      return;
    }

    const config = {};
    const attributes = scriptTag.attributes;
    
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes[i];
      if (attr.name.startsWith('data-')) {
        const key = attr.name
          .replace('data-', '')
          .replace(/-([a-z])/g, (match, letter) => letter.toUpperCase());
        
        let value = attr.value;
        
        if (value.startsWith('{') || value.startsWith('[')) {
          try {
            value = JSON.parse(value);
          } catch (e) {}
        }
        
        if (value === 'true') value = true;
        if (value === 'false') value = false;
        
        if (!isNaN(value) && value !== '') {
          const num = Number(value);
          if (!isNaN(num)) value = num;
        }
        
        config[key] = value;
      }
    }

    if (!config.apiEndpoint) {
      console.error('TalitaTextWidget: data-api-endpoint is required');
      return;
    }

    window.talitaTextWidget = new TalitaTextWidget(config);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
