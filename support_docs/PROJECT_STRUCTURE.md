# Talita BubbleChat — Project Documentation

## Overview

**Talita-BubbleChat** adalah embeddable AI chat widget yang fleksibel untuk berbagai backend AI dan sistem web. Widget ini dapat disematkan ke halaman web apapun menggunakan single `<script>` HTML tag dengan dukungan custom JSON payload, multi-format file upload (PDF, DOCX, gambar), real-time streaming (SSE/WebSocket), input sanitization, dan PII masking.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Host Website (CRM / Portal / Any HTML)                     │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  <script src="chat-widget-universal.js"               │  │
│  │     data-api-endpoint="/api/proxy/chat" ...>          │  │
│  └───────────────────────────────────────────────────────┘  │
└──────────────────────────────┬──────────────────────────────┘
                               │ POST / JSON / SSE Stream
                               ▼
┌─────────────────────────────────────────────────────────────┐
│  Flask Backend (app.py) — BFF & Security Gateway            │
│  ├── GET /                      → static/index.html         │
│  ├── GET /api/docs              → Swagger OpenAPI           │
│  ├── GET /api/docs/widget-usage → Usage Guide (HTML)        │
│  ├── GET /api/widget-config     → Safe Config JSON          │
│  └── POST /api/proxy/<path>     → Secure AI API Proxy       │
└──────────────────────────────┬──────────────────────────────┘
                               │ Forward with Server-Side Auth
                               ▼
                ┌──────────────────────────────┐
                │ External AI API Endpoint     │
                │ (OpenAI / Flowise / Custom)  │
                └──────────────────────────────┘
```

---

## File Structure

```
Talita-BubbleChat/
├── app.py                          # Flask BFF & Security Gateway backend
├── requirements.txt                # Python dependencies
├── .env.example                    # Environment variable configuration template
├── static/
│   ├── chat-widget-universal.js    # Universal widget (Chat + File Upload + Streaming)
│   ├── chat-widget-text-only.js    # Text-only widget (Custom payload + Streaming)
│   ├── chat-widget-simple.js       # Lightweight simple widget (Fixed prompt payload)
│   ├── chat-widget-universal.css   # Optional external stylesheet
│   ├── index.html                  # Landing page
│   └── talita_pict.png             # Bot avatar icon
├── support_docs/
│   └── PROJECT_STRUCTURE.md        # Architecture & project structure documentation
└── *.html                          # Test & demo pages (coba_ocr.html, test_upload.html, etc.)
```

---

## Three Widget Variants

| Variant | File | Size | Capabilities | Best For |
|---------|------|------|--------------|----------|
| **Universal** | `chat-widget-universal.js` | ~65KB | Chat, File Upload (Base64), Custom Template, SSE/WS Streaming | General AI assistant with document attachments |
| **Text-Only** | `chat-widget-text-only.js` | ~48KB | Chat, Custom Template, SSE/WS Streaming | Chat-only AI interfaces |
| **Simple** | `chat-widget-simple.js` | ~48KB | Chat, Simple prompt field, Streaming | Quick integration with fixed payload endpoints |

---

## Widget Embed Pattern

Widget di-inject ke halaman apapun dengan **single `<script>` tag**:

```html
<script src="https://your-domain/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="/api/proxy/chat"
    data-api-method="POST"
    data-payload-template='{"query": "{{input}}", "file_data": "{{base64}}", "file_name": "{{filename}}"}'
    data-response-path="message"
    data-widget-title="Talita Assistant"
    data-primary-color="#2563eb"
    data-enable-pii-masking="true"
    data-enable-input-sanitization="true">
</script>
```

---

## Backend Endpoints

| Route | Method | Purpose |
|-------|--------|---------|
| `/` | GET | Serve landing page (`static/index.html`) |
| `/api/proxy/<path>` | POST, OPTIONS | BFF Proxy endpoint forwarding to target AI API with server-side secrets |
| `/api/widget-config` | GET | Safe client configuration without credentials |
| `/api/docs` | GET | Swagger / OpenAPI interactive documentation |
| `/api/docs/widget-usage` | GET | Complete HTML widget usage manual |
| `/api/security-status` | GET | Security feature status inspection |
| `/health` | GET | Healthcheck endpoint |

---

## Security Features

- **Server-Side API Proxy (BFF)**: API key dan token backend tersimpan aman di server, tidak terekspos di browser client.
- **PII Masking**: Otomatis mendeteksi dan menyamarkan NIK KTP (16 digit), Kartu Kredit, Email, dan No Handphone.
- **Input Sanitization**: Menghapus tag script dan payload XSS berbahaya sebelum diteruskan.
- **Rate Limiting**: Dibatasi 30 request/menit untuk proxy guna mencegah abuse/DDoS.
- **HMAC Signature**: Validasi opsional integritas request berbasis HMAC-SHA256.
- **Domain Whitelisting & CORS**: Pembatasan domain embedding widget.

---

## Minimal Setup — Chat Biasa

```html
<!-- Menggunakan Simple Widget (Input field: prompt, Output path: response) -->
<script src="https://your-domain.com/static/chat-widget-simple.js"
    data-chat-widget
    data-api-endpoint="https://www.example.com/v1/chat"
    data-payload-field="prompt"
    data-response-path="response">
</script>
```

---

## Production Deployment Options

### Metode 1: Standalone Host (Gunicorn + Systemd + Nginx)

1. **Systemd Service (`/etc/systemd/system/talita-chat.service`)**:
```ini
[Unit]
Description=Talita Bubble Chat Backend
After=network.target

[Service]
User=www-data
Group=www-data
WorkingDirectory=/var/www/talita-chat
Environment="PATH=/var/www/talita-chat/.venv/bin"
ExecStart=/var/www/talita-chat/.venv/bin/gunicorn --workers 4 --threads 2 --bind 127.0.0.1:3000 app:app
Restart=always

[Install]
WantedBy=multi-user.target
```

2. **Nginx Virtualhost (`/etc/nginx/sites-available/talita-chat.conf`)**:
```nginx
server {
    listen 80;
    server_name chat.your-domain.com;

    location /static/ {
        alias /var/www/talita-chat/static/;
        expires 7d;
        add_header Access-Control-Allow-Origin *;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # SSE Streaming & WebSocket Support
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }
}
```

---

### Metode 2: Containerized (Docker & Docker Compose + Nginx)

1. **Jalankan via Docker Compose**:
```bash
docker compose up -d --build
```

2. **Nginx Reverse Proxy di Host OS**:
```nginx
server {
    listen 80;
    server_name chat.your-domain.com;

    location /static/ {
        alias /var/www/talita-chat/static/;
        expires 7d;
        add_header Access-Control-Allow-Origin *;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # SSE Streaming & WebSocket Support
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }
}
```


