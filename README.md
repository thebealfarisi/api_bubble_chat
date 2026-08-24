# Talita Universal Chat Widget

A versatile, embeddable chat widget that works with **any API endpoint**. Supports custom JSON payloads, universal file uploads (PDF, DOCX, PPTX, images, and more), drag-and-drop, and flexible configuration via HTML data attributes.

---

## Features

- **Universal API Support** — Works with any REST API endpoint
- **Streaming Support** — SSE (Server-Sent Events) and WebSocket for real-time responses
- **Custom JSON Payloads** — Define your own request structure with template placeholders
- **Universal File Upload** — Support for PDF, DOCX, PPTX, XLSX, images, videos, audio, and more
- **Drag & Drop** — Drag files directly into the chat window
- **Session Management** — Optional session token persistence via sessionStorage
- **Markdown Rendering** — Bot responses support markdown formatting
- **Responsive Design** — Works on desktop and mobile
- **Typing Indicator** — Animated typing animation while waiting for response
- **Auto-resize Textarea** — Input field grows with content
- **Customizable Theme** — Change colors, position, title via attributes
- **Error Handling** — User-friendly error messages and toast notifications
- **Zero Dependencies** — Pure vanilla JavaScript, no external libraries required

---

## Three Widget Variants

Talita provides **three widget variants** for different use cases:

| Variant | File | Size | Payload | Use Case |
|---------|------|------|---------|----------|
| **Universal** | `chat-widget-universal.js` | ~63KB | Custom template | Chat + file upload (PDF, DOCX, images, etc.) |
| **Text-Only** | `chat-widget-text-only.js` | ~45KB | Custom template | Chat only, no file upload |
| **Simple** | `chat-widget-simple.js` | ~42KB | Fixed structure | Chat with simple, predictable payload |

### When to use each variant:

- **Universal** — When you need file upload + maximum flexibility
- **Text-Only** — When you only need chat but want custom payload templates
- **Simple** — When you want the smallest footprint and your endpoint accepts simple `{prompt: "..."}` payloads

---

## ⚠️ Security Warning for Simple Widget

The **Simple Widget** uses a **fixed payload structure** which has security implications:

| Risk | Severity | Mitigation |
|------|----------|------------|
| **Payload Predictability** | Medium | Enable domain whitelist + HTTPS |
| **No Field Validation** | Medium | All validation must be in backend |
| **Session Token Exposure** | Medium | Enable encryption + HTTPS |
| **Rate Limit Bypass** | High | **Mandatory**: Implement rate limiting in backend |
| **Input Injection** | High | **Mandatory**: Enable input sanitization |

**Required security settings for Simple Widget:**
```html
data-enforce-https="true"
data-allowed-domains="your-domain.com"
data-enable-input-sanitization="true"
data-enable-pii-masking="true"
```

---

## 🛡️ Security Mandatory — Production Checklist

**ALL widgets (Universal, Text-Only, Simple) MUST have these enabled in production:**

### Frontend (Widget) — Minimum Required

```html
<script src="..."
    data-chat-widget
    data-api-endpoint="https://api.example.com/chat"
    
    <!-- MANDATORY: HTTPS only -->
    data-enforce-https="true"
    
    <!-- MANDATORY: Domain restriction -->
    data-allowed-domains="your-domain.com,app.your-domain.com"
    
    <!-- MANDATORY: Input sanitization (XSS prevention) -->
    data-enable-input-sanitization="true"
    
    <!-- MANDATORY: PII masking -->
    data-enable-pii-masking="true"
    
    <!-- MANDATORY: Max input length -->
    data-max-input-length="4000"
    
    <!-- RECOMMENDED: Tamper detection -->
    data-enable-tamper-detection="true"
    
    <!-- RECOMMENDED: Sandbox mode for iframe -->
    data-sandbox-mode="false">
</script>
```

### Backend (Flask) — Minimum Required

```bash
# .env file
FORCE_HTTPS=true
SECRET_KEY=your-random-secret-key-min-32-chars
HMAC_SECRET=your-hmac-secret-key
ENABLE_HMAC=true
ALLOWED_ORIGINS=https://your-domain.com
WIDGET_ALLOWED_DOMAINS=your-domain.com
X_FRAME_OPTIONS=DENY
ENABLE_PII_MASKING=true
```

### What Happens If Security Is NOT Enabled?

| Missing Setting | Risk Level | Consequence |
|----------------|------------|-------------|
| No `enforce-https` | 🔴 **CRITICAL** | API keys/session tokens visible in plaintext. MITM attacks possible. |
| No `allowed-domains` | 🔴 **CRITICAL** | Widget can be embedded on phishing sites. API abuse by unauthorized domains. |
| No `input-sanitization` | 🔴 **CRITICAL** | XSS injection via chat. `<script>` tags execute in other users' browsers. |
| No `pii-masking` | 🟠 **HIGH** | NIK, credit cards, emails stored in logs unmasked. Privacy law violation (UU PDP). |
| No `max-input-length` | 🟠 **HIGH** | DoS via 1MB+ text payloads. Server memory exhaustion. |
| No `tamper-detection` | 🟡 **MEDIUM** | DOM modification undetected. UI spoofing/phishing via widget. |
| No backend rate limiting | 🔴 **CRITICAL** | DDoS/API abuse. Server overload. Cost explosion (cloud API billing). |
| No backend input validation | 🔴 **CRITICAL** | SQL injection, NoSQL injection, command injection via chat input. |

### Backend Mitigation (If Frontend Security Disabled)

If you **cannot** enable frontend security, **MUST** implement these in backend:

```python
# app.py — Strict backend validation

@app.route('/api/chat', methods=['POST'])
@limiter.limit("30 per minute")  # Rate limiting
@require_https  # Force HTTPS
def chat():
    data = request.get_json()
    
    # 1. Input validation
    if not data or 'prompt' not in data:
        return jsonify({"error": "Invalid request"}), 400
    
    # 2. Length validation
    if len(data['prompt']) > 4000:
        return jsonify({"error": "Input too long"}), 400
    
    # 3. XSS sanitization
    prompt = bleach.clean(data['prompt'], tags=[], strip=True)
    
    # 4. PII masking
    prompt = detect_and_mask_pii(prompt)
    
    # 5. Process...
    return jsonify({"message": "OK"})
```

### Security Audit Endpoint

Check security status:
```bash
curl https://your-domain.com/api/security-status
```

Response:
```json
{
  "security_features": {
    "api_key_proxy": true,
    "domain_whitelist": true,
    "rate_limiting": true,
    "hmac_signing": true,
    "pii_detection": true,
    "audit_logging": true,
    "csp_headers": true,
    "clickjacking_protection": true
  }
}
```

---

## Quick Start

### 1. Minimal Setup — Chat Biasa (Single Field `prompt` & `response`)

Jika API Anda menerima input field `prompt` dan mengembalikan output `response` (contoh: `https://www.example.com/v1/chat`):

#### Opsi A: Menggunakan `chat-widget-simple.js` (Paling Ringkas)
```html
<script src="https://your-domain.com/static/chat-widget-simple.js"
    data-chat-widget
    data-api-endpoint="https://www.example.com/v1/chat"
    data-payload-field="prompt"
    data-response-path="response">
</script>
```

#### Opsi B: Menggunakan `chat-widget-universal.js` (Custom Template)
```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://www.example.com/v1/chat"
    data-payload-template='{"prompt": "{{input}}"}'
    data-response-path="response">
</script>
```

**Struktur Data:**
- **Request Payload**: `{"prompt": "pesan user"}`
- **Expected Response**: `{"response": "jawaban bot"}`

---

### 2. General Setup — Universal Widget

Tambahkan satu tag `<script>` ke halaman HTML Anda:

```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/chat"
    data-payload-template='{"prompt": "{{input}}"}'
    data-response-path="message">
</script>
```

Widget akan otomatis melakukan inisialisasi saat halaman selesai dimuat.

---

## Configuration

All configuration is done via `data-*` attributes on the script tag.

### Required Attributes

| Attribute | Description | Example |
|-----------|-------------|---------|
| `data-api-endpoint` | Your API endpoint URL | `https://api.example.com/v1/chat` |

### Optional Attributes

| Attribute | Default | Description |
|-----------|---------|-------------|
| `data-api-method` | `POST` | HTTP method (GET, POST, PUT, etc.) |
| `data-api-headers` | `{"Content-Type": "application/json"}` | Custom headers as JSON string |
| `data-payload-template` | `{"message": "{{input}}"}` | JSON template with placeholders |
| `data-response-path` | `message` | Dot-notation path to extract response text |
| `data-session-key` | `talita_session` | Key for sessionStorage |
| `data-enable-session` | `true` | Enable session token persistence |
| `data-file-types` | `*` | Allowed MIME types (comma-separated) |
| `data-max-file-size` | `10485760` | Max file size in bytes (default 10MB) |
| `data-widget-title` | `Chat Assistant` | Widget header title |
| `data-widget-position` | `bottom-right` | Position: `bottom-right`, `bottom-left`, `top-right`, `top-left` |
| `data-primary-color` | `#2563eb` | Main theme color (hex) |
| `data-auto-open` | `false` | Auto-open widget on page load |
| `data-placeholder` | `Type a message...` | Input placeholder text |
| `data-welcome-message` | `Hello! How can I help you today?` | Initial bot message |
| `data-enable-markdown` | `true` | Enable markdown parsing |
| `data-enable-drag-drop` | `true` | Enable drag & drop file upload |
| `data-enable-typing-indicator` | `true` | Show typing animation |
| `data-typing-indicator-text` | `Typing...` | Typing indicator label |
| `data-error-message` | `Sorry, something went wrong...` | Generic error message |
| `data-network-error-message` | `Network error...` | Network error message |
| `data-stream-mode` | `fetch` | Communication mode: `fetch`, `sse`, `websocket` |
| `data-stream-path` | `message` | JSON path for streaming chunk content |
| `data-stream-event-name` | `message` | SSE event name |
| `data-websocket-url` | `apiEndpoint` | WebSocket URL (if different) |
| `data-stream-end-marker` | `null` | Marker string for end of stream |

### Security Attributes

| Attribute | Default | Description |
|-----------|---------|-------------|
| `data-allowed-domains` | `''` | Comma-separated allowed domains (empty = allow all) |
| `data-enforce-https` | `false` | Refuse to run on non-HTTPS (except localhost) |
| `data-sandbox-mode` | `false` | Enable sandboxed iframe mode |
| `data-enable-pii-masking` | `true` | Mask PII (NIK, CC, email, phone) in messages |
| `data-enable-input-sanitization` | `true` | Sanitize user input (XSS prevention) |
| `data-enable-tamper-detection` | `true` | Detect DOM tampering |
| `data-max-input-length` | `4000` | Maximum input length |
| `data-allowed-iframe-parents` | `''` | Allowed parent domains for iframe embedding |
| `data-recaptcha-enabled` | `false` | Enable reCAPTCHA v3 |
| `data-recaptcha-site-key` | `''` | reCAPTCHA site key |

---

## Security Features

The widget includes **enterprise-grade security features** designed for InfoSec compliance:

### 1. Domain Whitelist

Restrict widget to specific domains:

```html
data-allowed-domains="example.com,app.example.com"
```

If the widget is loaded on an unauthorized domain, it will refuse to initialize and display a security error.

### 2. HTTPS Enforcement

Force HTTPS in production:

```html
data-enforce-https="true"
```

The widget will refuse to run on HTTP (except localhost for development).

### 3. Clickjacking Protection

By default, the widget refuses to run inside an iframe (clickjacking protection). To allow iframe embedding:

```html
data-sandbox-mode="true"
```

Or specify allowed parent domains:

```html
data-allowed-iframe-parents="parent.com,portal.com"
```

### 4. Input Sanitization

All user input is automatically sanitized to prevent:
- XSS attacks (`<script>` tags, event handlers)
- JavaScript protocol injection
- HTML iframe/object injection
- Null byte injection

```html
data-enable-input-sanitization="true"
data-max-input-length="4000"
```

### 5. PII Detection & Masking

Automatically detect and mask sensitive data before sending:

| PII Type | Example | Masked |
|----------|---------|--------|
| Indonesian NIK | `3175091234567890` | `[NIK-MASKED]` |
| Credit Card | `4111 1111 1111 1111` | `[CC-MASKED]` |
| Email | `user@example.com` | `[EMAIL-MASKED]` |
| Phone | `+62 812 3456 7890` | `[PHONE-MASKED]` |

```html
data-enable-pii-masking="true"
```

### 6. Secure Session Storage

Session tokens are encrypted using XOR encryption with a key derived from the domain + user agent before storage in `sessionStorage`. This prevents:
- Session hijacking via XSS
- Session token leakage

### 7. Tamper Detection

The widget computes a hash of its DOM structure on initialization and verifies it hasn't been modified before each message send:

```html
data-enable-tamper-detection="true"
```

### 8. API Key Proxy (Backend)

**Never expose API keys in client-side HTML.** The Flask backend includes a secure proxy endpoint:

```
POST /api/proxy/<path>
```

The backend stores API keys server-side and forwards requests securely. Configure via environment variables:

```bash
PROXY_API_ENDPOINT=https://api.example.com
PROXY_API_HEADERS='{"Authorization": "Bearer SECRET_KEY"}'
```

Widget configuration:
```html
data-api-endpoint="/api/proxy/chat"
```

### 9. Rate Limiting

The backend includes Flask-Limiter with configurable limits:

```bash
# Default: 200/day, 50/hour, 30/minute for proxy
```

### 10. HMAC Request Signing

Optional HMAC signature verification to prevent request spoofing:

```bash
ENABLE_HMAC=true
HMAC_SECRET=your-hmac-secret
```

The widget automatically generates `X-Signature`, `X-Timestamp`, and `X-Nonce` headers.

### 11. Security Headers

The backend automatically adds security headers:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY` (configurable)
- `X-XSS-Protection: 1; mode=block`
- `Strict-Transport-Security` (when HTTPS enforced)
- `Content-Security-Policy`
- `Referrer-Policy: strict-origin-when-cross-origin`

### 12. Audit Logging

All requests are logged to `talita_audit.log`:
- Timestamp
- IP address
- User agent
- Referrer
- Action type
- Payload keys (not content)

### 13. reCAPTCHA v3 (Optional)

Bot protection via reCAPTCHA v3:

```html
data-recaptcha-enabled="true"
data-recaptcha-site-key="your-site-key"
```

---

## Payload Templates

The `data-payload-template` attribute uses a powerful placeholder system to build dynamic JSON payloads.

### Available Placeholders

| Placeholder | Description | Example Value |
|-------------|-------------|---------------|
| `{{input}}` | User text input | `"Hello world"` |
| `{{message}}` | Alias for `{{input}}` | `"Hello world"` |
| `{{query}}` | Alias for `{{input}}` | `"Hello world"` |
| `{{prompt}}` | Alias for `{{input}}` | `"Hello world"` |
| `{{base64}}` | Base64 encoded file | `"iVBORw0KGgoAAA..."` |
| `{{base64_encode}}` | Alias for `{{base64}}` | `"iVBORw0KGgoAAA..."` |
| `{{file_data}}` | Alias for `{{base64}}` | `"iVBORw0KGgoAAA..."` |
| `{{filename}}` | Uploaded file name | `"document.pdf"` |
| `{{file_name}}` | Alias for `{{filename}}` | `"document.pdf"` |
| `{{mimetype}}` | File MIME type | `"application/pdf"` |
| `{{mime_type}}` | Alias for `{{mimetype}}` | `"application/pdf"` |
| `{{type}}` | Request type: `document` (with file) or `confirmation` (text only) | `"document"` |
| `{{request_type}}` | Alias for `{{type}}` | `"confirmation"` |
| `{{session}}` | Session token | `"abc123..."` |
| `{{session_token}}` | Alias for `{{session}}` | `"abc123..."` |
| `{{timestamp}}` | ISO timestamp | `"2024-01-15T10:30:00.000Z"` |
| `{{uuid}}` | Random UUID | `"550e8400-e29b-41d4-a716-446655440000"` |

### Example Templates

#### Simple Chat
```html
data-payload-template='{"prompt": "{{input}}"}'
```
Result:
```json
{"prompt": "Hello world"}
```

#### Chat with Session
```html
data-payload-template='{"query": "{{input}}", "session_id": "{{session}}", "timestamp": "{{timestamp}}"}'
```
Result:
```json
{"query": "Hello world", "session_id": "abc123", "timestamp": "2024-01-15T10:30:00.000Z"}
```

#### File Upload
```html
data-payload-template='{"prompt": "{{input}}", "file_data": "{{base64}}", "filename": "{{filename}}", "mime": "{{mimetype}}"}'
```
Result:
```json
{"prompt": "Analyze this", "file_data": "iVBORw0KGgoAAA...", "filename": "report.pdf", "mime": "application/pdf"}
```

#### OCR / Document Upload (with auto type detection)
```html
data-payload-template='{"sales_nik": "96181976", "type": "{{type}}", "file_encode": "{{base64}}", "file_name": "{{filename}}", "query": "{{input}}", "session_token": "{{session}}"}'
```
Result with file:
```json
{"sales_nik": "96181976", "type": "document", "file_encode": "iVBORw0KGgoAAA...", "file_name": "report.pdf", "query": "", "session_token": "abc123"}
```
Result without file (chat only):
```json
{"sales_nik": "96181976", "type": "confirmation", "file_encode": "", "file_name": "", "query": "Hello", "session_token": "abc123"}
```

#### Custom Structure
```html
data-payload-template='{"messages": [{"role": "user", "content": "{{input}}"}], "metadata": {"file": "{{filename}}", "session": "{{session}}"}}'
```
Result:
```json
{"messages": [{"role": "user", "content": "Hello"}], "metadata": {"file": "", "session": "abc123"}}
```

---

## Response Path

The `data-response-path` attribute tells the widget where to find the bot's message in the API response.

### Examples

| API Response | `data-response-path` | Extracted Value |
|--------------|---------------------|-----------------|
| `{"message": "Hello!"}` | `message` | `Hello!` |
| `{"data": {"text": "Hello!"}}` | `data.text` | `Hello!` |
| `{"response": {"output": "Hello!"}}` | `response.output` | `Hello!` |
| `{"choices": [{"message": {"content": "Hello!"}}]}` | `choices.0.message.content` | `Hello!` |
| `{"result": "Hello!"}` | `result` | `Hello!` |

If the path doesn't exist, the widget will display the entire JSON response.

---

## Streaming Support

The widget supports **three communication modes** for different API types:

| Mode | `data-stream-mode` | Use Case |
|------|-------------------|----------|
| `fetch` | Default | Standard request-response REST APIs |
| `sse` | `sse` | Server-Sent Events (OpenAI, etc.) |
| `websocket` | `websocket` | Real-time bidirectional (Flowise, etc.) |

### Streaming Configuration

| Attribute | Default | Description |
|-----------|---------|-------------|
| `data-stream-mode` | `fetch` | Communication mode: `fetch`, `sse`, or `websocket` |
| `data-stream-path` | `message` | JSON path to extract content from each stream chunk |
| `data-stream-event-name` | `message` | SSE event name to listen for |
| `data-websocket-url` | `apiEndpoint` | WebSocket URL (if different from API endpoint) |
| `data-stream-end-marker` | `null` | Marker string that signals end of stream |
| `data-enable-stream-buffer` | `true` | Buffer chunks for smoother rendering |
| `data-stream-buffer-interval` | `50` | Buffer flush interval in milliseconds |

### How Streaming Works

**In streaming mode**, the bot message appears immediately and text is appended chunk-by-chunk with a blinking cursor animation. This provides a real-time typing effect similar to ChatGPT.

---

### Example: OpenAI-Style SSE Streaming

```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.openai.com/v1/chat/completions"
    data-api-headers='{"Authorization": "Bearer YOUR_KEY", "Content-Type": "application/json"}'
    data-payload-template='{"model": "gpt-4", "messages": [{"role": "user", "content": "{{input}}"}], "stream": true}'
    data-response-path="choices.0.message.content"
    data-stream-mode="sse"
    data-stream-path="choices.0.delta.content"
    data-stream-end-marker="[DONE]"
    data-widget-title="AI Chat">
</script>
```

**Expected SSE format:**
```
data: {"choices": [{"delta": {"content": "Hello"}}]}

data: {"choices": [{"delta": {"content": " world"}}]}

data: [DONE]
```

---

### Example: WebSocket (Flowise-style)

```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://agent-ai.example.net/api/v1/prediction/123"
    data-websocket-url="wss://agent-ai.example.net/"
    data-api-headers='{"Authorization": "Bearer TOKEN"}'
    data-payload-template='{"question": "{{input}}", "overrideConfig": {"sessionId": "{{session}}"}}'
    data-stream-mode="websocket"
    data-stream-path="text"
    data-response-path="text"
    data-widget-title="Flowise Bot">
</script>
```

**Expected WebSocket messages:**
```json
{"text": "Hello"}
{"text": " there"}
{"end_of_stream": true}
```

---

### Example: Custom SSE Endpoint

```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/stream"
    data-api-method="POST"
    data-payload-template='{"query": "{{input}}", "session": "{{session}}"}'
    data-stream-mode="sse"
    data-stream-path="data.content"
    data-stream-event-name="data"
    data-widget-title="Stream Bot">
</script>
```

---

## File Upload Configuration

### Allow All Files
```html
data-file-types="*"
```

### Allow Specific Types
```html
data-file-types="image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
```

### Common MIME Types

| File Type | MIME Type |
|-----------|-----------|
| PDF | `application/pdf` |
| Word (DOCX) | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` |
| PowerPoint (PPTX) | `application/vnd.openxmlformats-officedocument.presentationml.presentation` |
| Excel (XLSX) | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
| JPEG | `image/jpeg` |
| PNG | `image/png` |
| GIF | `image/gif` |
| MP4 | `video/mp4` |
| MP3 | `audio/mpeg` |
| Text | `text/plain` |

---

## Complete Examples

### Simple Widget Examples

Use `chat-widget-simple.js` when you want a **fixed payload structure** without templates:

#### Example: Basic Simple Chat
```html
<script src="https://your-domain.com/static/chat-widget-simple.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/chat"
    data-payload-field="prompt"
    data-response-path="message"
    data-widget-title="Simple Chat"
    data-primary-color="#f59e0b">
</script>
```

**Payload sent:**
```json
{"prompt": "Hello world"}
```

#### Example: Simple Chat with Static Fields
```html
<script src="https://your-domain.com/static/chat-widget-simple.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/v1/chat"
    data-api-headers='{"Authorization": "Bearer TOKEN"}'
    data-payload-field="query"
    data-static-payload='{"model": "gpt-4", "temperature": 0.7}'
    data-response-path="choices.0.message.content"
    data-session-key="simple_session"
    data-enable-session="true"
    data-widget-title="AI Chat"
    data-primary-color="#10a37f">
</script>
```

**Payload sent:**
```json
{"model": "gpt-4", "temperature": 0.7, "query": "Hello world", "session_token": "abc123"}
```

---

### Text-Only Widget Examples

Use `chat-widget-text-only.js` when you don't need file upload:

#### Example: Simple Text Chat
```html
<script src="https://your-domain.com/static/chat-widget-text-only.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/chat"
    data-payload-template='{"prompt": "{{input}}"}'
    data-response-path="message"
    data-widget-title="Chat Assistant"
    data-primary-color="#2563eb">
</script>
```

#### Example: Text Chat with Session
```html
<script src="https://your-domain.com/static/chat-widget-text-only.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/v1/chat"
    data-api-headers='{"Authorization": "Bearer TOKEN"}'
    data-payload-template='{"message": "{{input}}", "session_id": "{{session}}", "timestamp": "{{timestamp}}"}'
    data-response-path="response"
    data-session-key="chat_session"
    data-enable-session="true"
    data-widget-title="Support Chat"
    data-primary-color="#ea580c">
</script>
```

---

### Universal Widget Examples

Use `chat-widget-universal.js` when you need file upload support:

### Example 1: Simple AI Chatbot with Universal Widget
```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.openai.com/v1/chat/completions"
    data-api-headers='{"Authorization": "Bearer YOUR_API_KEY", "Content-Type": "application/json"}'
    data-payload-template='{"model": "gpt-3.5-turbo", "messages": [{"role": "user", "content": "{{input}}"}]}'
    data-response-path="choices.0.message.content"
    data-widget-title="AI Assistant"
    data-primary-color="#10a37f">
</script>
```

### Example 2: Document Analysis with File Upload
```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/analyze-document"
    data-api-headers='{"X-API-Key": "your-key"}'
    data-payload-template='{"query": "{{input}}", "document": "{{base64}}", "filename": "{{filename}}", "mime_type": "{{mimetype}}", "session": "{{session}}"}'
    data-response-path="analysis.result"
    data-file-types="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
    data-widget-title="Document Analyzer"
    data-welcome-message="Upload a document and I'll analyze it for you!"
    data-primary-color="#7c3aed">
</script>
```

### Example 3: Customer Support with Session
```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://support.example.com/api/tickets"
    data-api-headers='{"Authorization": "Bearer TOKEN"}'
    data-payload-template='{"message": "{{input}}", "customer_id": "12345", "session_token": "{{session}}", "timestamp": "{{timestamp}}"}'
    data-response-path="reply"
    data-session-key="support_session"
    data-enable-session="true"
    data-widget-title="Customer Support"
    data-primary-color="#ea580c"
    data-auto-open="false">
</script>
```

### Example 4: Image Processing API
```html
<script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://vision.example.com/api/process"
    data-payload-template='{"image": "{{base64}}", "prompt": "{{input}}", "format": "{{mimetype}}"}'
    data-response-path="result.description"
    data-file-types="image/*"
    data-widget-title="Vision AI"
    data-welcome-message="Upload an image and ask me anything about it!"
    data-primary-color="#0891b2">
</script>
```

---

## API Contract

### Request

The widget sends a `POST` request (configurable) with:
- **Headers**: As defined in `data-api-headers`
- **Body**: JSON generated from `data-payload-template`

### Expected Response

The API should return a JSON response. The widget will extract the message using `data-response-path`.

```json
{
  "message": "This is the bot response",
  "session_token": "optional_session_token_for_persistence"
}
```

If `session_token` is present and `data-enable-session="true"`, it will be stored in sessionStorage for subsequent requests.

---

## Session Management

Sessions are managed via `sessionStorage` (persists for the browser tab session).

- **Enable**: `data-enable-session="true"`
- **Storage Key**: `data-session-key` (default: `talita_session`)
- **Token Source**: API response field `session_token` (or `session`)

The session token is automatically included in subsequent requests via the `{{session}}` placeholder.

---

## Styling & Customization

### Colors
Change the primary color to match your brand:
```html
data-primary-color="#ff6b6b"
```

### Position
Available positions:
```html
data-widget-position="bottom-right"  <!-- default -->
data-widget-position="bottom-left"
data-widget-position="top-right"
data-widget-position="top-left"
```

### Text Content
```html
data-widget-title="My Assistant"
data-placeholder="Ask me anything..."
data-welcome-message="Hi there! How can I help?"
```

---

## Browser Support

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+
- iOS Safari 12+
- Chrome Android 60+

---

## File Structure

```
Talita-BubbleChat/
├── app.py                          # Flask backend (security, proxy, audit)
├── requirements.txt                # Python dependencies
├── .env.example                    # Environment configuration template
├── coba_ocr.html                 # Universal widget demo
├── test_upload.html              # Upload test page
├── test_text_only.html           # Text-only widget demo
├── test_simple.html              # Simple widget demo
├── talita_audit.log              # Audit trail (auto-generated)
├── static/
│   ├── chat-widget-universal.js    # Main widget with file upload (~65KB)
│   ├── chat-widget-text-only.js    # Text-only widget (~48KB)
│   ├── chat-widget-simple.js       # Simple widget - fixed payload (~48KB)
│   ├── chat-widget-universal.css   # External stylesheet (CSP compliance)
│   ├── index.html                # Landing page
│   └── talita_pict.png           # Bot avatar
└── support_docs/
    └── PROJECT_STRUCTURE.md      # Internal documentation
```

---

## API Documentation (Swagger)

Talita includes interactive API documentation powered by Swagger/OpenAPI.

### Accessing the Docs

After starting the server, open:

```
http://localhost:3000/api/docs
```

### Available Documentation Endpoints

| Endpoint | Type | Description |
|----------|------|-------------|
| `/api/docs` | Swagger UI | Interactive API documentation |
| `/apispec.json` | JSON | OpenAPI specification |
| `/api/docs/widget-usage` | HTML | Complete widget usage guide |
| `/api/docs/widget-config` | JSON | All configuration attributes reference |
| `/api/docs/payload-examples` | JSON | Example payloads for different scenarios |
| `/api/docs/security-guide` | HTML | Production security guide |

### What's Documented

The Swagger docs include:
- **API Endpoints** — All backend routes with parameters and responses
- **Widget Usage** — How to embed and configure each widget variant
- **Configuration Reference** — Complete list of `data-*` attributes
- **Payload Examples** — Real-world examples for different use cases
- **Security Guide** — Production security checklist and risk matrix

---

## Backend Setup

### Requirements
```bash
pip install -r requirements.txt
```

### Configure Environment
```bash
cp .env.example .env
```

### Run Development Server
```bash
python app.py
```

The server will start on `http://localhost:3000`.

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server port |
| `DEBUG` | `False` | Debug mode (set `False` for production) |
| `FORCE_HTTPS` | `False` | Enforce HTTPS |
| `SECRET_KEY` | `talita-default...` | Flask secret key (change in production!) |
| `HMAC_SECRET` | `talita-hmac...` | HMAC signing secret |
| `ENABLE_HMAC` | `False` | Enable HMAC request signing |
| `ENABLE_PII_MASKING` | `True` | Enable PII detection & masking |
| `ALLOWED_ORIGINS` | `*` | CORS allowed origins (comma-separated) |
| `WIDGET_ALLOWED_DOMAINS` | `''` | Widget domain whitelist (comma-separated) |
| `X_FRAME_OPTIONS` | `DENY` | Clickjacking protection (`DENY`, `SAMEORIGIN`, or domain) |
| `PROXY_API_ENDPOINT` | `''` | API proxy target endpoint |
| `PROXY_API_HEADERS` | `{}` | API proxy headers (JSON string) |
| `PROXY_API_TIMEOUT` | `30` | API proxy timeout (seconds) |

---

## Production Deployment Options

Tersedia **2 metode deployment** yang dapat Anda pilih sesuai infrastruktur:

| Fitur | Metode 1: Standalone Host | Metode 2: Containerized (Docker) |
|---|---|---|
| **Teknologi** | Gunicorn + Systemd + Nginx | Docker / Docker Compose + Nginx |
| **Kelebihan** | Ringan, langsung di host OS, tanpa overhead Docker | Terisolasi, dependensi konsisten, mudah dipindahkan/scale |
| **Kebutuhan** | Python 3.11+, virtualenv | Docker Engine & Docker Compose |

---

### 📦 Metode 1: Standalone Host (Gunicorn + Systemd + Nginx)

Cocok jika Anda ingin menjalankan aplikasi langsung di VM Linux (Ubuntu/Debian) tanpa container.

#### 1. Setup Virtualenv & Dependencies
```bash
# Clone repo & masuk ke direktori
cd /var/www/talita-chat

# Buat virtual environment & install dependensi
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

# Setup konfigurasi environment
cp .env.example .env
nano .env  # Sesuaikan SECRET_KEY, ALLOWED_ORIGINS, PROXY_API_ENDPOINT, dll.
```

#### 2. Konfigurasi Systemd Service (`/etc/systemd/system/talita-chat.service`)
```bash
sudo nano /etc/systemd/system/talita-chat.service
```
Isi dengan:
```ini
[Unit]
Description=Talita Bubble Chat Flask Backend (Gunicorn)
After=network.target

[Service]
User=www-data
Group=www-data
WorkingDirectory=/var/www/talita-chat
Environment="PATH=/var/www/talita-chat/.venv/bin"
ExecStart=/var/www/talita-chat/.venv/bin/gunicorn --workers 4 --threads 2 --bind 127.0.0.1:3000 --access-logfile /var/log/talita-access.log --error-logfile /var/log/talita-error.log app:app

Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```
Aktifkan dan jalankan service:
```bash
sudo systemctl daemon-reload
sudo systemctl start talita-chat
sudo systemctl enable talita-chat
sudo systemctl status talita-chat
```

#### 3. Konfigurasi Nginx untuk Metode 1 (`/etc/nginx/sites-available/talita-chat.conf`)
```nginx
server {
    listen 80;
    server_name chat.your-domain.com;

    access_log /var/log/nginx/talita_access.log;
    error_log /var/log/nginx/talita_error.log;

    # Serve static files langsung via Nginx
    location /static/ {
        alias /var/www/talita-chat/static/;
        expires 7d;
        add_header Cache-Control "public, no-transform";
        add_header Access-Control-Allow-Origin *; # Izinkan embed dari domain lain
    }

    # Reverse proxy ke Gunicorn
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Konfigurasi Real-time SSE Streaming & WebSocket
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }
}
```

---

### 🐳 Metode 2: Containerized (Docker & Docker Compose + Nginx)

Cocok untuk deployment modern yang terisolasi, CI/CD, atau Kubernetes/Docker swarm.

#### 1. Setup Konfigurasi Environment
```bash
cd /var/www/talita-chat
cp .env.example .env
nano .env  # Pastikan menyetel SECRET_KEY, PROXY_API_ENDPOINT, dll.
```

#### 2. Jalankan dengan Docker Compose
Repository ini sudah menyertakan `Dockerfile` dan `docker-compose.yml`:
```bash
# Build dan jalankan container di background
docker compose up -d --build

# Periksa status container & log
docker compose ps
docker compose logs -f
```

*(Atau jika menggunakan Docker CLI manual)*:
```bash
# Build image
docker build -t talita-bubble-chat:latest .

# Run container
docker run -d \
  --name talita-bubble-chat \
  --restart always \
  --env-file .env \
  -p 127.0.0.1:3000:3000 \
  -v $(pwd)/talita_audit.log:/app/talita_audit.log \
  talita-bubble-chat:latest
```

#### 3. Konfigurasi Nginx di Host OS untuk Docker (`/etc/nginx/sites-available/talita-chat.conf`)
Nginx di host bertindak sebagai gateway SSL dan reverse proxy ke port container `127.0.0.1:3000`:

```nginx
server {
    listen 80;
    server_name chat.your-domain.com;

    access_log /var/log/nginx/talita_docker_access.log;
    error_log /var/log/nginx/talita_docker_error.log;

    # Opsi A: Serve file static langsung dari host untuk performa maksimal
    location /static/ {
        alias /var/www/talita-chat/static/;
        expires 7d;
        add_header Cache-Control "public, no-transform";
        add_header Access-Control-Allow-Origin *; # Wajib untuk embed widget
    }

    # Opsi B: Meneruskan seluruh request ke Docker Container
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Konfigurasi Real-time SSE Streaming & WebSocket
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }
}
```

Aktifkan konfigurasi Nginx dan reload:
```bash
sudo ln -s /etc/nginx/sites-available/talita-chat.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

### 🔒 Setup SSL / HTTPS (Let's Encrypt Certbot)
Berlaku untuk **Metode 1 maupun Metode 2**:

```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d chat.your-domain.com
```

Certbot akan otomatis mengupdate konfigurasi Nginx Anda untuk redirect HTTP ke HTTPS port 443 dan mengatur renewal sertifikat berkala.

---

## Advanced Usage

### Programmatic Control

After initialization, the widget instance is available at `window.talitaWidget`:

```javascript
// Open the widget
window.talitaWidget.ui.open();

// Close the widget
window.talitaWidget.ui.close();

// Send a message programmatically
window.talitaWidget.ui.setInputValue("Hello from code!");
window.talitaWidget.sendMessage();
```

### Custom Placeholders

You can add custom values by prefixing attributes with `data-custom-`:

```html
<script ...
    data-custom-user-id="12345"
    data-custom-department="sales"
    data-payload-template='{"message": "{{input}}", "user_id": "{{userId}}", "dept": "{{department}}"}'>
</script>
```

Note: Custom placeholders are converted to camelCase (`user-id` → `userId`).

---

## Changelog

### v2.2.0 (2026-08-04) — Security Release
- **Domain Whitelist** — Restrict widget to authorized domains
- **HTTPS Enforcement** — Refuse HTTP in production
- **Clickjacking Protection** — Block iframe embedding (configurable)
- **Input Sanitization** — XSS prevention with strict filtering
- **PII Detection & Masking** — Auto-mask NIK, CC, email, phone
- **Secure Session Storage** — XOR encryption for session tokens
- **Tamper Detection** — Detect DOM modification attacks
- **API Key Proxy (BFF)** — Server-side API key storage
- **Rate Limiting** — Flask-Limiter integration
- **HMAC Request Signing** — Request integrity verification
- **Security Headers** — CSP, HSTS, X-Frame-Options, etc.
- **Audit Logging** — Complete request trail for compliance
- **External CSS** — CSP-compliant stylesheet option

### v2.1.0 (2026-08-04)
- Added streaming support (SSE & WebSocket)
- Real-time chunk-by-chunk message rendering
- Buffer system for smoother streaming display
- Cursor animation during streaming
- Auto-close streaming connections on widget close

### v2.0.0 (2026-08-04)
- Complete rewrite with universal API support
- Custom JSON payload templates with placeholders
- Universal file upload (all file types)
- Drag & drop support
- Session management
- Markdown rendering
- Responsive design
- Typing indicators
- Toast notifications
- Auto-resize textarea

### v1.0.0
- Initial release with fixed API integration

---

## Troubleshooting

### Widget Not Appearing

**Symptom:** No chat button visible on page

**Checklist:**
1. ✅ Verify `data-api-endpoint` is set
2. ✅ Check browser console for JavaScript errors
3. ✅ Ensure script tag has `data-chat-widget` attribute
4. ✅ Verify `data-allowed-domains` includes current domain (if set)
5. ✅ Check if `data-enforce-https` is blocking HTTP (if not localhost)

**Debug:**
```javascript
// Check if widget initialized
console.log(window.talitaWidget);        // Universal
console.log(window.talitaTextWidget);    // Text-Only
console.log(window.talitaSimpleWidget);  // Simple
```

### API Errors

**Symptom:** "Sorry, something went wrong" message

**Checklist:**
1. ✅ Verify API endpoint is accessible (test with curl/Postman)
2. ✅ Check `data-payload-template` produces valid JSON
3. ✅ Confirm `data-response-path` matches API response structure
4. ✅ Check browser Network tab for HTTP status codes
5. ✅ Verify CORS is enabled on API server

**Debug:**
```bash
# Test API directly
curl -X POST https://api.example.com/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt": "test"}'
```

### File Upload Not Working

**Symptom:** File upload button missing or not functional

**Checklist:**
1. ✅ Use `chat-widget-universal.js` (not Text-Only or Simple)
2. ✅ Check `data-file-types` matches your file's MIME type
3. ✅ Verify file size is under `data-max-file-size`
4. ✅ Check browser console for validation errors

### Streaming Not Working

**Symptom:** No real-time response, only shows after complete

**Checklist:**
1. ✅ Verify API supports streaming (SSE or WebSocket)
2. ✅ Check `data-stream-mode` is set correctly (`sse` or `websocket`)
3. ✅ For SSE: confirm `data-stream-path` matches chunk structure
4. ✅ For WebSocket: verify `data-websocket-url` is correct
5. ✅ Check if API sends `end_of_stream` or `done` signal

### Session Not Persisting

**Symptom:** Chat history lost on page refresh

**Checklist:**
1. ✅ `data-enable-session` is set to `true`
2. ✅ API returns `session_token` in response
3. ✅ Check sessionStorage in browser DevTools
4. ✅ Verify `data-session-key` is consistent

---

## FAQ

### Q: Can I use multiple widgets on the same page?
**A:** Yes, but each must have a unique `data-session-key`:
```html
<script ... data-session-key="widget_1"></script>
<script ... data-session-key="widget_2"></script>
```

### Q: How do I change the widget language?
**A:** Set `data-widget-title`, `data-placeholder`, and `data-welcome-message`:
```html
data-widget-title="Asisten Chat"
data-placeholder="Ketik pesan..."
data-welcome-message="Halo! Ada yang bisa saya bantu?"
```

### Q: Can I customize the styling further?
**A:** Yes, load external CSS:
```html
<link rel="stylesheet" href="custom-widget.css">
<script src="chat-widget-universal.js" data-external-css="true" ...></script>
```

### Q: How do I handle authentication?
**A:** Three methods:
1. **API Key in headers:** `data-api-headers='{"Authorization": "Bearer TOKEN"}'`
2. **Backend proxy:** Use `/api/proxy` endpoint (recommended)
3. **HMAC signing:** Enable `ENABLE_HMAC` + `data-enable-hmac`

### Q: Can I use this with my own AI model?
**A:** Yes! Any API that accepts JSON and returns JSON will work. Just configure `data-api-endpoint` and `data-payload-template` (or `data-payload-field` for Simple widget).

### Q: How do I disable file upload?
**A:** Use `chat-widget-text-only.js` or `chat-widget-simple.js` instead of Universal.

### Q: Can I embed in an iframe?
**A:** Yes, but enable sandbox mode:
```html
data-sandbox-mode="true"
data-allowed-iframe-parents="parent-domain.com"
```

### Q: How do I clear chat history?
**A:** Call from browser console:
```javascript
sessionStorage.removeItem('talita_session');  // Replace with your session key
location.reload();
```

### Q: Does it work with React/Vue/Angular?
**A:** Yes! Just include the script tag in your HTML. For React:
```jsx
useEffect(() => {
  const script = document.createElement('script');
  script.src = '/static/chat-widget-simple.js';
  script.setAttribute('data-chat-widget', '');
  script.setAttribute('data-api-endpoint', 'https://api.example.com');
  // ... other attributes
  document.body.appendChild(script);
  return () => document.body.removeChild(script);
}, []);
```

---

## Deployment Guide

### Production Checklist

Before deploying to production, verify:

- [ ] `DEBUG=False` in environment
- [ ] `FORCE_HTTPS=True` in environment
- [ ] `SECRET_KEY` is random and secure (min 32 chars)
- [ ] `ALLOWED_ORIGINS` is set (not `*`)
- [ ] `WIDGET_ALLOWED_DOMAINS` is set
- [ ] Database credentials use environment variables (not hardcoded)
- [ ] Rate limiting enabled and configured
- [ ] HMAC signing enabled (`ENABLE_HMAC=true`)
- [ ] PII masking enabled (`ENABLE_PII_MASKING=true`)
- [ ] Audit logging configured
- [ ] Error monitoring (Sentry/etc.) integrated
- [ ] Health check endpoint monitored
- [ ] SSL certificate valid and auto-renew

### Docker Deployment

```dockerfile
FROM python:3.10-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

ENV PORT=3000
ENV DEBUG=False
ENV FORCE_HTTPS=True

EXPOSE 3000
CMD ["python", "app.py"]
```

### Environment Variables

| Variable | Required | Example |
|----------|----------|---------|
| `PORT` | No | `3000` |
| `DEBUG` | No | `False` |
| `FORCE_HTTPS` | Yes | `True` |
| `SECRET_KEY` | Yes | `random-string-32-chars-min` |
| `HMAC_SECRET` | Yes | `another-random-string` |
| `ENABLE_HMAC` | No | `True` |
| `ALLOWED_ORIGINS` | Yes | `https://your-domain.com` |
| `WIDGET_ALLOWED_DOMAINS` | Yes | `your-domain.com` |
| `PROXY_API_ENDPOINT` | No | `https://api.target.com` |
| `DB_HOST` | No | `localhost` |
| `DB_USER` | No | `user` |
| `DB_PASSWORD` | No | `password` |
| `DB_NAME` | No | `database` |

### Nginx Configuration

```nginx
server {
    listen 443 ssl http2;
    server_name your-domain.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## Backend Integration Guide

### For Simple Widget

Your API endpoint must accept:
```json
{
  "prompt": "user message",
  "session_token": "optional"
}
```

And return:
```json
{
  "message": "bot response",
  "session_token": "new or existing token"
}
```

### For Universal/Text-Only Widget

Your API endpoint must accept the payload structure defined in `data-payload-template`.

Example with `data-payload-template='{"query": "{{input}}", "session": "{{session}}"}'`:
```json
{
  "query": "user message",
  "session": "abc123"
}
```

### Session Token Handling

1. First request: No session token (or empty)
2. Response: Include `session_token` in JSON
3. Widget stores token in encrypted sessionStorage
4. Subsequent requests: Token automatically included

### Streaming Response Format

**SSE Format:**
```
data: {"choices": [{"delta": {"content": "Hello"}}]}

data: {"choices": [{"delta": {"content": " world"}}]}

data: [DONE]
```

**WebSocket Format:**
```json
{"text": "Hello"}
{"text": " world"}
{"end_of_stream": true}
```

---

## Advanced Usage

### Custom Placeholders

Add custom values via `data-custom-*` attributes:
```html
<script ...
    data-custom-user-id="12345"
    data-custom-department="sales"
    data-payload-template='{"message": "{{input}}", "user_id": "{{userId}}", "dept": "{{department}}"}'>
</script>
```

### Programmatic Control

```javascript
// Open widget
window.talitaWidget.ui.open();

// Close widget
window.talitaWidget.ui.close();

// Send message programmatically
window.talitaWidget.ui.setInputValue("Hello from code!");
window.talitaWidget.sendMessage();

// Check session
console.log(window.talitaWidget.session.get());
```

### Event Listeners (Future Feature)

```javascript
// Listen for widget events (planned for v2.4)
document.addEventListener('talita:messageSent', (e) => {
  console.log('User sent:', e.detail.message);
});

document.addEventListener('talita:messageReceived', (e) => {
  console.log('Bot replied:', e.detail.message);
});
```

---

## Performance Tuning

### Widget Size Optimization

| Variant | Size | Load Time (3G) |
|---------|------|----------------|
| Simple | ~42KB | ~300ms |
| Text-Only | ~45KB | ~350ms |
| Universal | ~63KB | ~500ms |

**Recommendation:** Use Simple or Text-Only if file upload not needed.

### CDN Hosting

For better performance, host widget JS on CDN:
```html
<script src="https://cdn.your-domain.com/chat-widget-simple.js"
    data-chat-widget ...>
</script>
```

### Lazy Loading

Load widget only when user scrolls to bottom:
```javascript
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      // Load widget script here
    }
  });
});
observer.observe(document.getElementById('chat-trigger'));
```

---

## Browser Support Detail

| Browser | Version | Support |
|---------|---------|---------|
| Chrome | 60+ | ✅ Full |
| Firefox | 55+ | ✅ Full |
| Safari | 12+ | ✅ Full |
| Edge | 79+ | ✅ Full |
| IE | 11 | ❌ Not supported |
| iOS Safari | 12+ | ✅ Full |
| Chrome Android | 60+ | ✅ Full |
| Samsung Internet | 8+ | ✅ Full |

**Note:** Streaming (SSE/WebSocket) requires modern browsers. Fallback to `fetch` mode for older browsers.

---

## Contributing

### Development Setup

```bash
# Clone repository
git clone https://github.com/your-org/talita-bubblechat.git
cd talita-bubblechat

# Create virtual environment
python -m venv .venv
source .venv/bin/activate  # Linux/Mac
# or .venv\Scripts\activate  # Windows

# Install dependencies
pip install -r requirements.txt

# Run development server
python app.py
```

### Code Style

- JavaScript: ES6+, no external dependencies
- Python: PEP 8, type hints where possible
- CSS: BEM naming convention

### Testing

```bash
# Test Python syntax
python -m py_compile app.py

# Test JavaScript syntax
node -c static/chat-widget-simple.js
node -c static/chat-widget-text-only.js
node -c static/chat-widget-universal.js
```

---

## Support

### Resources

- **API Documentation:** `http://localhost:3000/api/docs`
- **Widget Usage Guide:** `http://localhost:3000/api/docs/widget-usage`
- **Security Guide:** `http://localhost:3000/api/docs/security-guide`
- **Configuration Reference:** `http://localhost:3000/api/docs/widget-config`
- **Payload Examples:** `http://localhost:3000/api/docs/payload-examples`

### Contact

For issues and feature requests, contact:
- Email: thebe.alfarisi@gmail.com

---

## License

Free to Use.
