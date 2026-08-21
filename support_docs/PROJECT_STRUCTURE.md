# Talita BubbleChat — Project Documentation

## Overview

**Talita-BubbleChat** adalah embeddable chat widget untuk sistem OCR (Optical Character Recognition) dan AI chatbot. Dibangun untuk Lintasarta, widget ini memungkinkan user meng-upload dokumen (PDF/image) dan berinteraksi dengan AI backend untuk ekstraksi data otomatis.

---

## Architecture

```
┌─────────────────────────────────────────────┐
│  Host Website (CRM / Portal / Any HTML)     │
│  ┌───────────────────────────────────────┐   │
│  │  <script src="chat-widget_loading.js"> │   │
│  │  data-api-endpoint="..."               │   │
│  └───────────────────────────────────────┘   │
└──────────────────────┬────────────────────────┘
                       │ POST / JSON
                       ▼
┌─────────────────────────────────────────────┐
│  Flask Backend (app.py)                     │
│  ├── GET /              → static/index.html │
│  └── GET /talita-ocr_dashboard → MySQL query │
└──────────────────────┬────────────────────────┘
                       │
        ┌──────────────┴──────────────┐
        ▼                              ▼
┌──────────────┐            ┌──────────────────────┐
│ MySQL        │            │ External AI/OCR API  │
│ crestel_la   │            │ (automate_tariff)    │
└──────────────┘            └──────────────────────┘
```

---

## File Structure (Lean)

```
Talita-BubbleChat/
├── app.py                          # Flask backend
├── requirements.txt                # Python dependencies (3 items)
├── coba_ocr.html                 # Test / demo page
├── static/
│   ├── chat-widget_loading.js    # Main embeddable widget
│   └── talita_pict.png           # Bot avatar
├── templates/
│   └── dashboard.html            # OCR data dashboard
└── support_docs/
    └── PROJECT_STRUCTURE.md        # This file
```

---

## Widget Embed Pattern

Widget di-inject ke halaman apapun dengan **single `<script>` tag**:

```html
<script src="https://your-domain/static/chat-widget_loading.js"
    data-chat-widget
    data-api-endpoint="https://your-domain/automate_tariff"
    data-api-key="XXXX"
    data-user-id="96181976"
    data-user-session-id="..."
    data-current-page="XXXXX"
    data-oppty_id="XXXXX">
</script>
```

### Data Attributes

| Attribute | Required | Description |
|-----------|----------|-------------|
| `data-api-endpoint` | Yes | URL API backend untuk chat/OCR |
| `data-api-key` | Yes | API key untuk autentikasi |
| `data-user-id` | Yes | User identifier (sales_nik) |
| `data-user-session-id` | No | Session identifier |
| `data-current-page` | No | Context page identifier |
| `data-oppty_id` | No | Opportunity ID |

---

## API Payload Contract

### Text Message
```json
{
  "query": "user message text",
  "type": "confirmation",
  "file_name": "",
  "sales_nik": "userId",
  "session_token": "from sessionStorage"
}
```

### File Upload
```json
{
  "file_encode": "base64string",
  "type": "document",
  "file_name": "invoice.pdf",
  "sales_nik": "userId",
  "session_token": "from sessionStorage"
}
```

### Expected Response
```json
{
  "message": "Markdown formatted response",
  "session_token": "new_or_existing_token"
}
```

---

## Session Management

| Storage | Key | Purpose |
|---------|-----|---------|
| `localStorage` | `session_id` | Persistent widget session ID |
| `sessionStorage` | `fetchResponseData` | API session token (JSON string) |

---

## Backend Endpoints

| Route | Method | Purpose |
|-------|--------|---------|
| `/` | GET | Serve `static/index.html` |
| `/talita-ocr_dashboard` | GET | Query MySQL → render dashboard |

---

## Dependencies

```
Flask==3.0.3
Flask-Cors==5.0.0
mysql-connector-python==9.2.0
```

---

## Known Limitations

1. **Inline styles only** — Widget menggunakan `element.style.*` di JS, tidak ada external CSS. Styling override sulit dilakukan dari host page.
2. **Hardcoded asset paths** — `static/talita_pict.png` akan broken jika widget di-embed di domain berbeda.
3. **No error boundary** — Network error hanya menampilkan generic message ke user.
4. **Monolithic class** — `ChatWidget` menangani UI, API, session, dan file upload dalam satu class.
5. **marked.js bundled** — Library markdown parser di-embed langsung di JS file (tidak load dari CDN).

---

## Security Notes

- API keys dan authorization tokens dikirim via `data-*` attributes (client-side visible).
- Database credentials di `app.py` perlu dipindahkan ke environment variables.
- Tidak ada input validation / sanitization pada backend.

---

## Changelog

| Date | Change |
|------|--------|
| 2026-08-04 | Lean cleanup — removed duplicate widgets, unused deps, and test artifacts |
