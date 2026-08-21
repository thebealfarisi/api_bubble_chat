/**
 * Talita Universal Chat Widget
 * Versatile embeddable chat widget for any API endpoint
 * Supports custom JSON payloads, file uploads, and flexible configuration
 * 
 * @version 2.0.0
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
    fileTypes: '*',
    widgetTitle: 'Chat Assistant',
    widgetPosition: 'bottom-right',
    primaryColor: '#2563eb',
    autoOpen: false,
    placeholder: 'Type a message...',
    welcomeMessage: 'Hello! How can I help you today?',
    maxFileSize: 10 * 1024 * 1024, // 10MB
    enableMarkdown: true,
    enableDragDrop: true,
    enableTypingIndicator: true,
    typingIndicatorText: 'Typing...',
    errorMessage: 'Sorry, something went wrong. Please try again.',
    networkErrorMessage: 'Network error. Please check your connection.',
    fileTooLargeMessage: 'File is too large. Maximum size is {{maxSize}}.',
    unsupportedFileMessage: 'Unsupported file type.',
    scrollBehavior: 'smooth',
    streamMode: 'fetch', // 'fetch' | 'sse' | 'websocket'
    streamPath: 'message', // Path to extract streaming chunk content
    streamEventName: 'message', // SSE event name
    websocketUrl: '', // WebSocket URL (if different from apiEndpoint)
    enableStreamBuffer: true, // Buffer stream chunks for smoother rendering
    streamBufferInterval: 50, // ms between buffer flushes
    streamEndMarker: null, // Marker to detect end of stream (e.g., '[DONE]')
    // Security Configuration
    allowedDomains: '', // Comma-separated list of allowed domains (empty = allow all)
    enforceHttps: false, // Refuse to run on non-HTTPS (except localhost)
    sandboxMode: false, // Enable sandboxed iframe mode
    enablePIIMasking: true, // Mask PII in messages
    enableInputSanitization: true, // Sanitize user input
    enableTamperDetection: true, // Detect DOM tampering
    enableEncryption: false, // E2E message encryption
    recaptchaEnabled: false, // Enable reCAPTCHA v3
    recaptchaSiteKey: '', // reCAPTCHA site key
    maxInputLength: 4000, // Maximum input length
    allowedIframeParents: '' // Comma-separated allowed parent domains for iframe
  };

  // ============================================
  // UTILITY FUNCTIONS
  // ============================================
  const Utils = {
    /**
     * Generate unique ID
     */
    uuid() {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    },

    /**
     * Format bytes to human readable
     */
    formatBytes(bytes, decimals = 2) {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const dm = decimals < 0 ? 0 : decimals;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    },

    /**
     * Get MIME type from filename
     */
    getMimeType(filename) {
      const ext = filename.split('.').pop().toLowerCase();
      const mimeTypes = {
        'pdf': 'application/pdf',
        'doc': 'application/msword',
        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'ppt': 'application/vnd.ms-powerpoint',
        'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'xls': 'application/vnd.ms-excel',
        'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'png': 'image/png',
        'gif': 'image/gif',
        'webp': 'image/webp',
        'svg': 'image/svg+xml',
        'bmp': 'image/bmp',
        'txt': 'text/plain',
        'csv': 'text/csv',
        'json': 'application/json',
        'xml': 'application/xml',
        'zip': 'application/zip',
        'mp4': 'video/mp4',
        'mp3': 'audio/mpeg',
        'wav': 'audio/wav'
      };
      return mimeTypes[ext] || 'application/octet-stream';
    },

    /**
     * Deep get value from object by path
     */
    getValueByPath(obj, path) {
      if (!path) return obj;
      return path.split('.').reduce((current, key) => {
        return current && current[key] !== undefined ? current[key] : null;
      }, obj);
    },

    /**
     * Escape HTML to prevent XSS
     */
    escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    },

    /**
     * Simple markdown parser (lightweight alternative to marked)
     */
    parseMarkdown(text) {
      if (!text) return '';
      
      // Escape HTML first
      let html = this.escapeHtml(text);
      
      // Code blocks
      html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
      
      // Inline code
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      
      // Bold
      html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
      
      // Italic
      html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
      html = html.replace(/_(.+?)_/g, '<em>$1</em>');
      
      // Links
      html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      
      // Line breaks
      html = html.replace(/\n/g, '<br>');
      
      return html;
    },

    /**
     * Debounce function
     */
    debounce(func, wait) {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    }
  };

  // ============================================
  // SECURITY MODULE
  // ============================================
  const Security = {
    /**
     * Generate encryption key from domain + user agent
     */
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

    /**
     * Simple XOR encryption for session storage
     */
    encrypt(text) {
      if (!text) return '';
      const key = this.deriveKey();
      let result = '';
      for (let i = 0; i < text.length; i++) {
        result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      }
      return btoa(result);
    },

    /**
     * Decrypt XOR encrypted text
     */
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

    /**
     * Sanitize user input to prevent XSS and injection
     */
    sanitizeInput(text, maxLength = 4000) {
      if (!text || typeof text !== 'string') return '';
      
      // Remove null bytes
      text = text.replace(/\x00/g, '');
      
      // Limit length
      text = text.substring(0, maxLength);
      
      // Remove dangerous patterns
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

    /**
     * Detect and mask PII (Personally Identifiable Information)
     */
    detectPII(text) {
      if (!text || typeof text !== 'string') return text;
      
      // Indonesian NIK (16 digits)
      text = text.replace(/\b\d{16}\b/g, '[NIK-MASKED]');
      
      // Credit Card (13-19 digits with optional spaces/dashes)
      text = text.replace(/\b(?:\d[\s-]*?){13,19}\b/g, '[CC-MASKED]');
      
      // Email addresses
      text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[EMAIL-MASKED]');
      
      // Indonesian phone numbers
      text = text.replace(/\b(?:\+62|62|0)[\s-]?8\d{1}[\s-]?\d{3}[\s-]?\d{4}[\s-]?\d{0,4}\b/g, '[PHONE-MASKED]');
      
      return text;
    },

    /**
     * Check domain whitelist
     */
    checkDomainWhitelist(allowedDomains) {
      if (!allowedDomains || allowedDomains === '*') return { allowed: true };
      
      const currentDomain = window.location.origin;
      const domains = allowedDomains.split(',').map(d => d.trim()).filter(d => d);
      
      if (domains.length === 0) return { allowed: true };
      
      const allowed = domains.some(domain => {
        if (domain === '*') return true;
        return currentDomain.includes(domain);
      });
      
      return {
        allowed,
        currentDomain,
        allowedDomains: domains
      };
    },

    /**
     * Check HTTPS enforcement
     */
    checkHttps(enforceHttps) {
      if (!enforceHttps) return { secure: true };
      
      const isLocalhost = window.location.hostname === 'localhost' || 
                          window.location.hostname === '127.0.0.1';
      const isHttps = window.location.protocol === 'https:';
      
      return {
        secure: isLocalhost || isHttps,
        isLocalhost,
        isHttps
      };
    },

    /**
     * Check clickjacking (iframe embedding)
     */
    checkClickjacking(sandboxMode, allowedParents) {
      const isInIframe = window.self !== window.top;
      
      if (!isInIframe) return { allowed: true };
      
      // If sandbox mode is enabled, allow iframe
      if (sandboxMode) return { allowed: true, sandboxed: true };
      
      // Check allowed parent domains
      if (allowedParents) {
        const parents = allowedParents.split(',').map(d => d.trim()).filter(d => d);
        try {
          const parentOrigin = document.referrer ? new URL(document.referrer).origin : '';
          const allowed = parents.some(parent => parentOrigin.includes(parent));
          if (allowed) return { allowed: true, parentOrigin };
        } catch (e) {
          // Invalid referrer
        }
      }
      
      return {
        allowed: false,
        reason: 'Widget cannot run in iframe. Use data-sandbox-mode="true" for iframe embedding.'
      };
    },

    /**
     * Compute simple hash of DOM element
     */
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

    /**
     * Verify widget hasn't been tampered with
     */
    verifyIntegrity(containerElement, expectedHash) {
      if (!expectedHash || !containerElement) return { tampered: false };
      const currentHash = this.computeHash(containerElement);
      return {
        tampered: currentHash !== expectedHash,
        currentHash,
        expectedHash
      };
    },

    /**
     * Load reCAPTCHA v3
     */
    loadRecaptcha(siteKey) {
      return new Promise((resolve, reject) => {
        if (!siteKey) {
          resolve(null);
          return;
        }
        
        if (window.grecaptcha) {
          resolve(window.grecaptcha);
          return;
        }
        
        const script = document.createElement('script');
        script.src = `https://www.google.com/recaptcha/api.js?render=${siteKey}`;
        script.async = true;
        script.onload = () => resolve(window.grecaptcha);
        script.onerror = () => reject(new Error('Failed to load reCAPTCHA'));
        document.head.appendChild(script);
      });
    },

    /**
     * Execute reCAPTCHA
     */
    async executeRecaptcha(siteKey, action = 'chat_submit') {
      try {
        const grecaptcha = await this.loadRecaptcha(siteKey);
        if (!grecaptcha) return null;
        
        return await grecaptcha.execute(siteKey, { action });
      } catch (e) {
        console.warn('reCAPTCHA error:', e);
        return null;
      }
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
      
      // Remove unreplaced placeholders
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
      this.useEncryption = true; // Always encrypt session data
    }

    get() {
      if (!this.enabled) return null;
      try {
        const data = this.storage.getItem(this.key);
        if (!data) return null;
        
        // Decrypt if encrypted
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
  // FILE UPLOAD HANDLER
  // ============================================
  class FileUploadHandler {
    constructor(config) {
      this.config = config;
      this.maxSize = config.maxFileSize;
      this.allowedTypes = config.fileTypes;
    }

    validate(file) {
      if (file.size > this.maxSize) {
        return {
          valid: false,
          error: this.config.fileTooLargeMessage.replace('{{maxSize}}', Utils.formatBytes(this.maxSize))
        };
      }

      if (this.allowedTypes !== '*') {
        const allowed = this.allowedTypes.split(',').map(t => t.trim());
        const fileType = file.type || Utils.getMimeType(file.name);
        const isAllowed = allowed.some(type => {
          if (type === '*') return true;
          if (type.endsWith('/*')) {
            return fileType.startsWith(type.replace('/*', ''));
          }
          return type === fileType;
        });

        if (!isAllowed) {
          return { valid: false, error: this.config.unsupportedFileMessage };
        }
      }

      return { valid: true };
    }

    async readAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const base64 = e.target.result.split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
  }

  // ============================================
  // STREAM CLIENT (Fetch + SSE + WebSocket)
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

    /**
     * Send request based on stream mode
     * @param {Object} payload - Request payload
     * @param {Object} callbacks - { onChunk, onComplete, onError }
     */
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

    /**
     * Standard fetch (non-streaming)
     */
    async sendFetch(payload, callbacks) {
      const options = {
        method: this.method,
        headers: this.headers,
        body: JSON.stringify(payload)
      };

      if (payload instanceof FormData) {
        delete options.headers['Content-Type'];
      }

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

    /**
     * Server-Sent Events (SSE) streaming
     */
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

        // Build SSE URL with query params for GET, or use POST via fetch + ReadableStream
        if (this.method.toUpperCase() === 'GET') {
          // Convert payload to query params
          const params = new URLSearchParams();
          Object.entries(payload).forEach(([key, value]) => {
            params.append(key, typeof value === 'object' ? JSON.stringify(value) : value);
          });
          const url = `${this.endpoint}?${params.toString()}`;
          
          this.eventSource = new EventSource(url);
        } else {
          // For POST SSE, we need to use fetch with ReadableStream
          this.sendSSEPost(payload, callbacks, resolve, reject);
          return;
        }

        this.eventSource.addEventListener(this.streamEventName, (event) => {
          try {
            const data = JSON.parse(event.data);
            
            // Check for end marker
            if (this.streamEndMarker && event.data === this.streamEndMarker) {
              flushBuffer();
              this.close();
              if (callbacks.onComplete) {
                callbacks.onComplete({ raw: data, message: fullMessage, sessionToken });
              }
              resolve({ raw: data, message: fullMessage, sessionToken });
              return;
            }
            
            // Extract chunk content
            const chunk = Utils.getValueByPath(data, this.streamPath) || event.data;
            
            if (this.config.enableStreamBuffer) {
              buffer += chunk;
              if (bufferTimer) clearTimeout(bufferTimer);
              bufferTimer = setTimeout(flushBuffer, this.config.streamBufferInterval);
            } else {
              if (callbacks.onChunk) callbacks.onChunk(chunk);
              fullMessage += chunk;
            }
            
            // Check for session token in any chunk
            if (data.session_token || data.session) {
              sessionToken = data.session_token || data.session;
            }
          } catch (e) {
            // If not JSON, treat as plain text chunk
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

        this.eventSource.onopen = () => {
          // Connection opened
        };
      });
    }

    /**
     * POST SSE using fetch with ReadableStream
     */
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
              
              // Check for end marker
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
                // Plain text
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

    /**
     * WebSocket streaming
     */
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
          // Send payload as JSON string
          this.ws.send(JSON.stringify(payload));
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            
            // Check for end marker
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
            
            // Check for explicit end signal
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
            
            // Extract chunk content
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
            // Plain text message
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

    /**
     * Close any active streaming connection
     */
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
      style.id = 'talita-widget-styles';
      
      const position = this.config.widgetPosition;
      const [vertical, horizontal] = position.split('-');
      
      style.textContent = `
        .talita-widget-container {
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

        .talita-widget-container * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .talita-toggle-btn {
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

        .talita-toggle-btn:hover {
          transform: scale(1.1);
          background: var(--talita-primary-hover);
        }

        .talita-toggle-btn.hidden {
          opacity: 0;
          pointer-events: none;
          transform: scale(0.8);
        }

        .talita-chat-window {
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

        .talita-chat-window.open {
          opacity: 1;
          transform: translateY(0) scale(1);
          pointer-events: all;
        }

        .talita-chat-header {
          background: var(--talita-primary);
          color: white;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-shrink: 0;
        }

        .talita-chat-header h3 {
          font-size: 16px;
          font-weight: 600;
          margin: 0;
        }

        .talita-chat-header .talita-close-btn {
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

        .talita-chat-header .talita-close-btn:hover {
          background: rgba(255,255,255,0.2);
        }

        .talita-messages {
          flex: 1;
          overflow-y: auto;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          scroll-behavior: ${this.config.scrollBehavior};
        }

        .talita-messages::-webkit-scrollbar {
          width: 6px;
        }

        .talita-messages::-webkit-scrollbar-track {
          background: transparent;
        }

        .talita-messages::-webkit-scrollbar-thumb {
          background: #d1d5db;
          border-radius: 3px;
        }

        .talita-message {
          max-width: 85%;
          padding: 12px 16px;
          border-radius: var(--talita-radius-sm);
          font-size: 14px;
          line-height: 1.5;
          word-wrap: break-word;
          animation: talitaMessageIn 0.3s ease;
        }

        @keyframes talitaMessageIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .talita-message.user {
          background: var(--talita-user-bg);
          color: var(--talita-user-text);
          align-self: flex-end;
          border-bottom-right-radius: 4px;
        }

        .talita-message.bot {
          background: var(--talita-bot-bg);
          color: var(--talita-bot-text);
          align-self: flex-start;
          border-bottom-left-radius: 4px;
        }

        .talita-message.error {
          background: #fef2f2;
          color: #dc2626;
          align-self: center;
          font-size: 13px;
          border: 1px solid #fecaca;
        }

        .talita-message[data-is-stream="true"] {
          min-height: 44px;
        }

        .talita-message[data-is-stream="true"]::after {
          content: '';
          display: inline-block;
          width: 2px;
          height: 1em;
          background: var(--talita-primary);
          margin-left: 4px;
          animation: talitaCursorBlink 1s infinite;
          vertical-align: text-bottom;
        }

        @keyframes talitaCursorBlink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }

        .talita-message.typing {
          background: var(--talita-bot-bg);
          color: var(--talita-bot-text);
          align-self: flex-start;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 16px;
        }

        .talita-typing-dots {
          display: flex;
          gap: 4px;
        }

        .talita-typing-dots span {
          width: 8px;
          height: 8px;
          background: currentColor;
          border-radius: 50%;
          animation: talitaTypingBounce 1.4s infinite ease-in-out both;
          opacity: 0.6;
        }

        .talita-typing-dots span:nth-child(1) { animation-delay: -0.32s; }
        .talita-typing-dots span:nth-child(2) { animation-delay: -0.16s; }

        @keyframes talitaTypingBounce {
          0%, 80%, 100% { transform: scale(0); }
          40% { transform: scale(1); }
        }

        .talita-message pre {
          background: #1f2937;
          color: #e5e7eb;
          padding: 12px;
          border-radius: 8px;
          overflow-x: auto;
          font-size: 13px;
          margin: 8px 0;
        }

        .talita-message code {
          background: rgba(0,0,0,0.05);
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 13px;
          font-family: 'Monaco', 'Menlo', monospace;
        }

        .talita-message a {
          color: var(--talita-primary);
          text-decoration: underline;
        }

        .talita-file-preview {
          display: flex;
          align-items: center;
          gap: 8px;
          background: rgba(255,255,255,0.2);
          padding: 8px 12px;
          border-radius: 8px;
          margin-top: 4px;
          font-size: 12px;
        }

        .talita-file-preview img {
          max-width: 100%;
          max-height: 200px;
          border-radius: 8px;
          margin-top: 8px;
        }

        .talita-input-area {
          padding: 12px 16px;
          border-top: 1px solid var(--talita-border);
          display: flex;
          gap: 8px;
          align-items: flex-end;
          flex-shrink: 0;
          background: var(--talita-bg);
        }

        .talita-input-wrapper {
          flex: 1;
          position: relative;
        }

        .talita-textarea {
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

        .talita-textarea:focus {
          border-color: var(--talita-primary);
        }

        .talita-textarea::placeholder {
          color: #9ca3af;
        }

        .talita-send-btn, .talita-attach-btn {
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
        }

        .talita-send-btn {
          background: var(--talita-primary);
          color: white;
        }

        .talita-send-btn:hover {
          background: var(--talita-primary-hover);
        }

        .talita-send-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .talita-attach-btn {
          background: #f3f4f6;
          color: #6b7280;
        }

        .talita-attach-btn:hover {
          background: #e5e7eb;
        }

        .talita-loading-overlay {
          position: absolute;
          inset: 0;
          background: rgba(255,255,255,0.9);
          display: none;
          align-items: center;
          justify-content: center;
          z-index: 10;
          border-radius: var(--talita-radius);
        }

        .talita-loading-overlay.active {
          display: flex;
        }

        .talita-spinner {
          width: 40px;
          height: 40px;
          border: 3px solid #e5e7eb;
          border-top-color: var(--talita-primary);
          border-radius: 50%;
          animation: talitaSpin 0.8s linear infinite;
        }

        @keyframes talitaSpin {
          to { transform: rotate(360deg); }
        }

        .talita-drag-overlay {
          position: absolute;
          inset: 0;
          background: rgba(37, 99, 235, 0.1);
          border: 2px dashed var(--talita-primary);
          border-radius: var(--talita-radius);
          display: none;
          align-items: center;
          justify-content: center;
          flex-direction: column;
          gap: 12px;
          z-index: 20;
          color: var(--talita-primary);
          font-weight: 500;
        }

        .talita-drag-overlay.active {
          display: flex;
        }

        .talita-toast {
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

        .talita-toast.show {
          transform: translateX(-50%) translateY(0);
        }

        .talita-toast.error {
          background: #dc2626;
        }

        /* Mobile responsive */
        @media (max-width: 480px) {
          .talita-chat-window {
            width: 100%;
            height: 100%;
            ${vertical}: 0;
            ${horizontal}: 0;
            border-radius: 0;
            max-height: 100vh;
          }
          
          .talita-toggle-btn {
            ${vertical}: 16px;
            ${horizontal}: 16px;
          }
        }
      `;
      
      // Prevent duplicate styles
      if (!document.getElementById('talita-widget-styles')) {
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
      this.elements.container.className = 'talita-widget-container';
    }

    createToggleButton() {
      const btn = document.createElement('button');
      btn.className = 'talita-toggle-btn';
      btn.innerHTML = '💬';
      btn.setAttribute('aria-label', 'Open chat');
      this.elements.toggleBtn = btn;
    }

    createChatWindow() {
      const window = document.createElement('div');
      window.className = 'talita-chat-window';
      if (this.config.autoOpen) window.classList.add('open');
      this.elements.chatWindow = window;
    }

    createHeader() {
      const header = document.createElement('div');
      header.className = 'talita-chat-header';
      header.innerHTML = `
        <h3>${Utils.escapeHtml(this.config.widgetTitle)}</h3>
        <button class="talita-close-btn" aria-label="Close chat">×</button>
      `;
      this.elements.header = header;
      this.elements.closeBtn = header.querySelector('.talita-close-btn');
    }

    createMessagesArea() {
      const messages = document.createElement('div');
      messages.className = 'talita-messages';
      this.elements.messages = messages;
    }

    createInputArea() {
      const area = document.createElement('div');
      area.className = 'talita-input-area';
      
      const wrapper = document.createElement('div');
      wrapper.className = 'talita-input-wrapper';
      
      const textarea = document.createElement('textarea');
      textarea.className = 'talita-textarea';
      textarea.placeholder = this.config.placeholder;
      textarea.rows = 1;
      
      const attachBtn = document.createElement('button');
      attachBtn.className = 'talita-attach-btn';
      attachBtn.innerHTML = '📎';
      attachBtn.setAttribute('aria-label', 'Attach file');
      
      const sendBtn = document.createElement('button');
      sendBtn.className = 'talita-send-btn';
      sendBtn.innerHTML = '➤';
      sendBtn.setAttribute('aria-label', 'Send message');
      
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.style.display = 'none';
      if (this.config.fileTypes !== '*') {
        fileInput.accept = this.config.fileTypes;
      }
      
      wrapper.appendChild(textarea);
      area.appendChild(attachBtn);
      area.appendChild(wrapper);
      area.appendChild(sendBtn);
      area.appendChild(fileInput);
      
      this.elements.inputArea = area;
      this.elements.textarea = textarea;
      this.elements.sendBtn = sendBtn;
      this.elements.attachBtn = attachBtn;
      this.elements.fileInput = fileInput;
    }

    createLoadingOverlay() {
      const overlay = document.createElement('div');
      overlay.className = 'talita-loading-overlay';
      overlay.innerHTML = '<div class="talita-spinner"></div>';
      
      const dragOverlay = document.createElement('div');
      dragOverlay.className = 'talita-drag-overlay';
      dragOverlay.innerHTML = `
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </svg>
        <span>Drop file here</span>
      `;
      
      const toast = document.createElement('div');
      toast.className = 'talita-toast';
      
      this.elements.loadingOverlay = overlay;
      this.elements.dragOverlay = dragOverlay;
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
      chatBody.appendChild(this.elements.dragOverlay);
      chatBody.appendChild(this.elements.toast);
      
      this.elements.chatWindow.appendChild(this.elements.header);
      this.elements.chatWindow.appendChild(chatBody);
      this.elements.chatWindow.appendChild(this.elements.inputArea);
      
      this.elements.container.appendChild(this.elements.toggleBtn);
      this.elements.container.appendChild(this.elements.chatWindow);
      
      document.body.appendChild(this.elements.container);
    }

    // Public methods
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
      msg.className = `talita-message ${sender}`;
      
      if (options.isStream) {
        // Streaming message: create container with raw text tracking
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
      
      // Append raw text
      let rawText = msgElement.dataset.rawText || '';
      rawText += chunk;
      msgElement.dataset.rawText = rawText;
      
      // Render with markdown
      if (this.config.enableMarkdown) {
        msgElement.innerHTML = Utils.parseMarkdown(rawText);
      } else {
        msgElement.textContent = rawText;
      }
      
      this.scrollToBottom();
    }

    addFilePreview(filename, fileType, base64Data) {
      const isImage = fileType.startsWith('image/');
      let preview = '';
      
      if (isImage) {
        preview = `<img src="data:${fileType};base64,${base64Data}" alt="${Utils.escapeHtml(filename)}" />`;
      } else {
        const icon = this.getFileIcon(fileType);
        preview = `
          <div class="talita-file-preview">
            <span style="font-size: 20px;">${icon}</span>
            <span>${Utils.escapeHtml(filename)}</span>
          </div>
        `;
      }
      
      return preview;
    }

    getFileIcon(mimeType) {
      if (mimeType.includes('pdf')) return '📄';
      if (mimeType.includes('word') || mimeType.includes('document')) return '📝';
      if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return '📊';
      if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return '📈';
      if (mimeType.includes('image')) return '🖼️';
      if (mimeType.includes('video')) return '🎬';
      if (mimeType.includes('audio')) return '🎵';
      if (mimeType.includes('zip')) return '📦';
      return '📎';
    }

    showTyping() {
      if (this.isTyping) return;
      this.isTyping = true;
      
      const typing = document.createElement('div');
      typing.className = 'talita-message typing';
      typing.id = 'talita-typing-indicator';
      typing.innerHTML = `
        <span>${this.config.typingIndicatorText}</span>
        <div class="talita-typing-dots">
          <span></span><span></span><span></span>
        </div>
      `;
      
      this.elements.messages.appendChild(typing);
      this.scrollToBottom();
    }

    hideTyping() {
      this.isTyping = false;
      const typing = document.getElementById('talita-typing-indicator');
      if (typing) typing.remove();
    }

    showLoading() {
      this.elements.loadingOverlay.classList.add('active');
    }

    hideLoading() {
      this.elements.loadingOverlay.classList.remove('active');
    }

    showDragOverlay() {
      this.elements.dragOverlay.classList.add('active');
    }

    hideDragOverlay() {
      this.elements.dragOverlay.classList.remove('active');
    }

    showToast(message, type = 'info') {
      this.elements.toast.textContent = message;
      this.elements.toast.className = `talita-toast ${type} show`;
      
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
      this.elements.attachBtn.disabled = true;
    }

    enableInput() {
      this.elements.textarea.disabled = false;
      this.elements.sendBtn.disabled = false;
      this.elements.attachBtn.disabled = false;
      this.elements.textarea.focus();
    }
  }

  // ============================================
  // MAIN WIDGET CLASS
  // ============================================
  class TalitaWidget {
    constructor(config) {
      this.config = { ...DEFAULTS, ...config };
      this.session = new SessionManager(this.config);
      this.fileHandler = new FileUploadHandler(this.config);
      this.api = new StreamClient(this.config);
      this.ui = new WidgetUI(this.config);
      
      this.pendingFile = null;
      
      this.init();
    }

    init() {
      // Security checks before initialization
      const securityResult = this.runSecurityChecks();
      if (!securityResult.passed) {
        console.error('TalitaWidget Security Error:', securityResult.reason);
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
      
      // Store initial hash for tamper detection
      if (this.config.enableTamperDetection) {
        this.initialHash = Security.computeHash(this.ui.elements.container);
      }
    }

    runSecurityChecks() {
      // 1. Domain whitelist check
      const domainCheck = Security.checkDomainWhitelist(this.config.allowedDomains);
      if (!domainCheck.allowed) {
        return {
          passed: false,
          reason: `Domain not authorized. Current: ${domainCheck.currentDomain}. Allowed: ${domainCheck.allowedDomains.join(', ')}`
        };
      }
      
      // 2. HTTPS enforcement
      const httpsCheck = Security.checkHttps(this.config.enforceHttps);
      if (!httpsCheck.secure) {
        return {
          passed: false,
          reason: 'HTTPS is required. Please access this page via HTTPS.'
        };
      }
      
      // 3. Clickjacking / iframe check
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
      // Create minimal error display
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
      // Toggle
      this.ui.elements.toggleBtn.addEventListener('click', () => this.ui.toggle());
      this.ui.elements.closeBtn.addEventListener('click', () => {
        this.ui.close();
        // Close any active streaming connections
        this.api.close();
      });
      
      // Send message
      this.ui.elements.sendBtn.addEventListener('click', () => this.sendMessage());
      
      // Textarea events
      this.ui.elements.textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.sendMessage();
        }
      });
      
      // Auto-resize textarea
      this.ui.elements.textarea.addEventListener('input', () => {
        const ta = this.ui.elements.textarea;
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
      });
      
      // File upload
      this.ui.elements.attachBtn.addEventListener('click', () => {
        this.ui.elements.fileInput.click();
      });
      
      this.ui.elements.fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) this.handleFile(file);
        e.target.value = ''; // Reset
      });
      
      // Drag & drop
      if (this.config.enableDragDrop) {
        this.setupDragDrop();
      }
    }

    setupDragDrop() {
      const chatWindow = this.ui.elements.chatWindow;
      
      ['dragenter', 'dragover'].forEach(event => {
        chatWindow.addEventListener(event, (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.ui.showDragOverlay();
        });
      });
      
      ['dragleave', 'drop'].forEach(event => {
        chatWindow.addEventListener(event, (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.ui.hideDragOverlay();
          
          if (event === 'drop') {
            const file = e.dataTransfer.files[0];
            if (file) this.handleFile(file);
          }
        });
      });
    }

    async handleFile(file) {
      const validation = this.fileHandler.validate(file);
      
      if (!validation.valid) {
        this.ui.showToast(validation.error, 'error');
        return;
      }
      
      this.pendingFile = file;
      
      // Show preview in input area
      const fileType = Utils.getMimeType(file.name);
      const base64 = await this.fileHandler.readAsBase64(file);
      
      const preview = this.ui.addFilePreview(file.name, fileType, base64);
      this.ui.setInputValue(`[File: ${file.name}] `);
      
      this.ui.showToast(`File "${file.name}" ready to upload`, 'info');
    }

    async sendMessage() {
      let text = this.ui.getInputValue();
      
      if (!text && !this.pendingFile) return;
      
      // Security: Sanitize input
      if (this.config.enableInputSanitization) {
        text = Security.sanitizeInput(text, this.config.maxInputLength);
      }
      
      // Security: Mask PII
      if (this.config.enablePIIMasking && text) {
        text = Security.detectPII(text);
      }
      
      // Security: Tamper detection
      if (this.config.enableTamperDetection && this.initialHash) {
        const integrity = Security.verifyIntegrity(this.ui.elements.container, this.initialHash);
        if (integrity.tampered) {
          console.error('TalitaWidget: DOM tampering detected');
          this.ui.showToast('Security warning: Widget may have been modified', 'error');
        }
      }
      
      // Show user message
      let userContent = text;
      if (this.pendingFile) {
        const filePreview = this.ui.addFilePreview(
          this.pendingFile.name, 
          Utils.getMimeType(this.pendingFile.name),
          await this.fileHandler.readAsBase64(this.pendingFile)
        );
        userContent = text || `[File: ${this.pendingFile.name}]`;
      }
      
      this.ui.addMessage(userContent, 'user');
      this.ui.clearInput();
      this.ui.disableInput();
      
      try {
        // Build payload
        const payload = await this.buildPayload(text, this.pendingFile);
        
        // Check if streaming mode
        const isStreaming = this.config.streamMode !== 'fetch';
        
        if (isStreaming) {
          // Streaming mode: create empty message and append chunks
          const streamMsg = this.ui.addMessage('', 'bot', { isStream: true });
          
          const callbacks = {
            onChunk: (chunk) => {
              this.ui.appendToStreamMessage(streamMsg, chunk);
              this.ui.scrollToBottom();
            },
            onComplete: (response) => {
              // Update session
              if (response.sessionToken) {
                this.session.set(response.sessionToken);
              }
              this.ui.enableInput();
              this.pendingFile = null;
            },
            onError: (error) => {
              console.error('TalitaWidget Stream Error:', error);
              const errorMsg = error.message.includes('Network') || error.message.includes('fetch')
                ? this.config.networkErrorMessage 
                : this.config.errorMessage;
              this.ui.addMessage(errorMsg, 'error');
              this.ui.showToast(errorMsg, 'error');
              this.ui.enableInput();
              this.pendingFile = null;
            }
          };
          
          // Send to API with streaming callbacks
          await this.api.send(payload, callbacks);
          
        } else {
          // Non-streaming mode
          if (this.config.enableTypingIndicator) {
            this.ui.showTyping();
          } else {
            this.ui.showLoading();
          }
          
          // Send to API
          const response = await this.api.send(payload);
          
          // Update session
          if (response.sessionToken) {
            this.session.set(response.sessionToken);
          }
          
          // Show response
          this.ui.hideTyping();
          this.ui.hideLoading();
          this.ui.addMessage(response.message, 'bot');
        }
        
      } catch (error) {
        console.error('TalitaWidget Error:', error);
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
          this.pendingFile = null;
        }
      }
    }

    async buildPayload(text, file) {
      const sessionToken = this.session.get();
      const timestamp = new Date().toISOString();
      
      let base64 = '';
      let filename = '';
      let mimetype = '';
      
      if (file) {
        base64 = await this.fileHandler.readAsBase64(file);
        filename = file.name;
        mimetype = Utils.getMimeType(file.name);
      }
      
      // Determine type based on file presence
      const type = file ? 'document' : 'confirmation';
      
      // Build placeholders
      const placeholders = {
        'input': text || '',
        'message': text || '',
        'query': text || '',
        'prompt': text || '',
        'type': type,
        'request_type': type,
        'base64': base64,
        'base64_encode': base64,
        'file_data': base64,
        'filename': filename,
        'file_name': filename,
        'mimetype': mimetype,
        'mime_type': mimetype,
        'session': sessionToken || '',
        'session_token': sessionToken || '',
        'timestamp': timestamp,
        'uuid': Utils.uuid()
      };
      
      // Add custom placeholders from config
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
      console.error('TalitaWidget: No script tag with [data-chat-widget] found');
      return;
    }

    // Parse configuration from data attributes
    const config = {};
    const attributes = scriptTag.attributes;
    
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes[i];
      if (attr.name.startsWith('data-')) {
        const key = attr.name
          .replace('data-', '')
          .replace(/-([a-z])/g, (match, letter) => letter.toUpperCase());
        
        let value = attr.value;
        
        // Parse JSON values
        if (value.startsWith('{') || value.startsWith('[')) {
          try {
            value = JSON.parse(value);
          } catch (e) {
            // Keep as string if invalid JSON
          }
        }
        
        // Parse booleans
        if (value === 'true') value = true;
        if (value === 'false') value = false;
        
        // Parse numbers
        if (!isNaN(value) && value !== '') {
          const num = Number(value);
          if (!isNaN(num)) value = num;
        }
        
        config[key] = value;
      }
    }

    // Validate required fields
    if (!config.apiEndpoint) {
      console.error('TalitaWidget: data-api-endpoint is required');
      return;
    }

    // Initialize widget
    window.talitaWidget = new TalitaWidget(config);
  }

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
