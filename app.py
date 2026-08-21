from flask import Flask, send_from_directory, render_template, jsonify, request, abort, make_response
from flask_cors import CORS
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flasgger import Swagger
import mysql.connector
import os
import hashlib
import hmac
import time
import json
import logging
import re
import requests
from datetime import datetime
from functools import wraps

# ============================================
# APP CONFIGURATION
# ============================================
app = Flask(__name__, static_folder='static')

# Security: CORS with strict allowed origins
ALLOWED_ORIGINS = os.environ.get('ALLOWED_ORIGINS', '*').split(',')
if ALLOWED_ORIGINS == ['*']:
    CORS(app, resources={
        r"/*": {
            "origins": "*",
            "methods": ["GET", "POST", "OPTIONS"],
            "allow_headers": ["Content-Type", "Authorization", "X-API-Key", "X-Signature", "X-Timestamp", "X-Nonce"]
        }
    })
else:
    CORS(app, resources={
        r"/*": {
            "origins": ALLOWED_ORIGINS,
            "methods": ["GET", "POST", "OPTIONS"],
            "allow_headers": ["Content-Type", "Authorization", "X-API-Key", "X-Signature", "X-Timestamp", "X-Nonce"]
        }
    })

# Configuration
PORT = int(os.environ.get('PORT', 3000))
DEBUG = os.environ.get('DEBUG', 'False').lower() == 'true'
SECRET_KEY = os.environ.get('SECRET_KEY', 'talita-default-secret-key-change-in-production')
HMAC_SECRET = os.environ.get('HMAC_SECRET', 'talita-hmac-secret-change-in-production')

# Security: Enforce HTTPS in production
FORCE_HTTPS = os.environ.get('FORCE_HTTPS', 'False').lower() == 'true'

# Rate Limiting
limiter = Limiter(
    app=app,
    key_func=get_remote_address,
    default_limits=["200 per day", "50 per hour"],
    storage_uri="memory://"
)

# Swagger / OpenAPI Documentation
swagger_config = {
    "headers": [],
    "specs": [
        {
            "endpoint": "apispec",
            "route": "/apispec.json",
            "rule_filter": lambda rule: True,
            "model_filter": lambda tag: True,
        }
    ],
    "static_url_path": "/flasgger_static",
    "swagger_ui": True,
    "specs_route": "/api/docs",
    "title": "Talita Chat Widget API",
    "version": "2.3.0",
    "description": "API documentation for Talita Universal Chat Widget - supports custom payloads, file uploads, streaming, and security features.",
    "termsOfService": "",
    "contact": {
        "name": "Talita Team",
        "email": "talita@lintasarta.co.id"
    }
}
swagger = Swagger(app, config=swagger_config)

# Audit Logging
audit_logger = logging.getLogger('talita_audit')
audit_logger.setLevel(logging.INFO)
if not audit_logger.handlers:
    audit_handler = logging.FileHandler('talita_audit.log')
    audit_handler.setFormatter(logging.Formatter(
        '%(asctime)s | %(levelname)s | %(message)s'
    ))
    audit_logger.addHandler(audit_handler)

# Database configuration
DB_CONFIG = {
    'host': os.environ.get('DB_HOST', '10.24.88.12'),
    'user': os.environ.get('DB_USER', 'readonly_user'),
    'password': os.environ.get('DB_PASSWORD', 'passworD@213'),
    'database': os.environ.get('DB_NAME', 'crestel_la'),
    'ssl_disabled': True
}

# API Proxy Configuration
# Store API keys server-side instead of exposing them client-side
API_PROXIES = {
    'default': {
        'endpoint': os.environ.get('PROXY_API_ENDPOINT', ''),
        'headers': json.loads(os.environ.get('PROXY_API_HEADERS', '{}')),
        'timeout': int(os.environ.get('PROXY_API_TIMEOUT', '30'))
    }
}

# Domain Whitelist for widget embedding
WIDGET_ALLOWED_DOMAINS = os.environ.get('WIDGET_ALLOWED_DOMAINS', '').split(',')
if WIDGET_ALLOWED_DOMAINS == ['']:
    WIDGET_ALLOWED_DOMAINS = []

# ============================================
# SECURITY HELPERS
# ============================================

def require_https(f):
    """Decorator to enforce HTTPS in production."""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if FORCE_HTTPS and not request.is_secure:
            return jsonify({"error": "HTTPS required"}), 403
        return f(*args, **kwargs)
    return decorated_function

def validate_signature(data, signature, timestamp, nonce):
    """Validate HMAC signature for request integrity."""
    try:
        # Check timestamp (prevent replay attacks, 5-minute window)
        current_time = int(time.time())
        req_time = int(timestamp)
        if abs(current_time - req_time) > 300:
            return False
        
        # Build payload string
        payload = f"{timestamp}:{nonce}:{json.dumps(data, sort_keys=True)}"
        expected = hmac.new(
            HMAC_SECRET.encode(),
            payload.encode(),
            hashlib.sha256
        ).hexdigest()
        
        return hmac.compare_digest(expected, signature)
    except Exception:
        return False

def sanitize_input(text, max_length=4000):
    """Sanitize user input to prevent XSS and injection."""
    if not isinstance(text, str):
        return ''
    
    # Remove null bytes
    text = text.replace('\x00', '')
    
    # Limit length
    text = text[:max_length]
    
    # Remove potentially dangerous patterns
    # This is a basic sanitizer - consider using bleach for production
    dangerous_patterns = [
        r'<script[^>]*>.*?</script>',
        r'javascript:',
        r'on\w+\s*=',
        r'data:text/html',
    ]
    for pattern in dangerous_patterns:
        text = re.sub(pattern, '', text, flags=re.IGNORECASE | re.DOTALL)
    
    return text.strip()

def detect_pii(text):
    """Detect and mask PII (Personally Identifiable Information)."""
    if not isinstance(text, str):
        return text
    
    # Indonesian NIK (16 digits)
    text = re.sub(r'\b\d{16}\b', '[NIK-MASKED]', text)
    
    # Credit Card (13-19 digits)
    text = re.sub(r'\b(?:\d[ -]*?){13,19}\b', '[CC-MASKED]', text)
    
    # Email
    text = re.sub(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b', '[EMAIL-MASKED]', text)
    
    # Phone numbers (Indonesian format)
    text = re.sub(r'\b(?:\+62|62|0)[\s-]?8\d{1}[\s-]?\d{3}[\s-]?\d{4}[\s-]?\d{0,4}\b', '[PHONE-MASKED]', text)
    
    return text

def log_audit(action, details=None, level='INFO'):
    """Log audit trail for compliance."""
    client_ip = request.headers.get('X-Forwarded-For', request.remote_addr)
    user_agent = request.headers.get('User-Agent', 'unknown')
    referrer = request.headers.get('Referer', 'none')
    
    log_entry = {
        'timestamp': datetime.utcnow().isoformat(),
        'action': action,
        'ip': client_ip,
        'user_agent': user_agent,
        'referrer': referrer,
        'details': details or {}
    }
    
    if level == 'WARNING':
        audit_logger.warning(json.dumps(log_entry))
    elif level == 'ERROR':
        audit_logger.error(json.dumps(log_entry))
    else:
        audit_logger.info(json.dumps(log_entry))

# ============================================
# SECURITY MIDDLEWARE
# ============================================

# ============================================
# SECURITY HEADERS (Global after_request)
# ============================================

@app.after_request
def add_security_headers(response):
    """Add security headers to all responses."""
    frame_options = os.environ.get('X_FRAME_OPTIONS', 'DENY')
    csp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss: http: https:; font-src 'self';"
    
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = frame_options
    response.headers['X-XSS-Protection'] = '1; mode=block'
    if FORCE_HTTPS:
        response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    response.headers['Content-Security-Policy'] = csp
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    return response

# ============================================
# ROUTES
# ============================================

@app.route('/')
@require_https
def index():
    """
    Serve the main landing page.
    ---
    tags:
      - Static
    responses:
      200:
        description: Landing page HTML
    """
    static_dir: str = app.static_folder or 'static'
    return send_from_directory(static_dir, 'index.html')

@app.route('/widget-demo')
@require_https
def widget_demo():
    """Serve the OCR widget demo page."""
    current_dir: str = os.path.dirname(os.path.abspath(__file__))
    return send_from_directory(current_dir, 'coba_ocr.html')

@app.route('/test-upload')
@require_https
def test_upload():
    """Serve the upload test page."""
    current_dir: str = os.path.dirname(os.path.abspath(__file__))
    return send_from_directory(current_dir, 'test_upload.html')

@app.route('/test-text-only')
@require_https
def test_text_only():
    """Serve the text-only widget demo page."""
    current_dir: str = os.path.dirname(os.path.abspath(__file__))
    return send_from_directory(current_dir, 'test_text_only.html')

@app.route('/test-simple')
@require_https
def test_simple():
    """Serve the simple widget demo page."""
    current_dir: str = os.path.dirname(os.path.abspath(__file__))
    return send_from_directory(current_dir, 'test_simple.html')

@app.route('/talita-ocr_dashboard')
@require_https
def dashboard():
    """
    OCR dashboard with MySQL data.
    ---
    tags:
      - Dashboard
    summary: View OCR processed invoices dashboard
    responses:
      200:
        description: HTML dashboard with invoice data
      500:
        description: Database error
    """
    try:
        db_conn = mysql.connector.connect(**DB_CONFIG)
        cursor = db_conn.cursor(dictionary=True)
        
        query = """
            SELECT
                ca.accountname as customer_name,
                label as order_number,
                cu.first_name as sales_pic,
                cu.department,
                cu.division,
                cc.createdtime
            FROM crestel_crmentity cc
            JOIN crestel_users cu ON cu.id = cc.smcreatorid
            JOIN crestel_invoice ci ON ci.invoiceid = cc.crmid
            JOIN crestel_account ca ON ca.account_no = ci.customerno
            WHERE source = 'Talita'
                AND setype = 'Invoice'
            ORDER BY cc.createdtime DESC
        """
        
        cursor.execute(query)
        result = cursor.fetchall()
        cursor.close()
        db_conn.close()
        
        log_audit('dashboard_access', {'records': len(result)})
        
        return render_template('dashboard.html', data=result)
    
    except Exception as e:
        log_audit('dashboard_error', {'error': str(e)}, level='ERROR')
        return jsonify({"error": "Internal server error"}), 500

# ============================================
# API PROXY (BFF - Backend for Frontend)
# ============================================

@app.route('/api/proxy/<path:proxy_path>', methods=['POST', 'OPTIONS'])
@limiter.limit("30 per minute")
@require_https
def api_proxy(proxy_path):
    """
    Secure API proxy endpoint.
    Client sends request here without API keys.
    Backend forwards to actual API with stored credentials.
    ---
    tags:
      - Proxy
    summary: Proxy requests to external API with server-side credentials
    parameters:
      - name: proxy_path
        in: path
        type: string
        required: true
        description: Path to forward to target API
      - name: body
        in: body
        required: true
        schema:
          type: object
          properties:
            prompt:
              type: string
              description: User message
            query:
              type: string
              description: User query
            message:
              type: string
              description: User message
            session_token:
              type: string
              description: Session token from previous response
    responses:
      200:
        description: Successful proxy response
        schema:
          type: object
          properties:
            message:
              type: string
            session_token:
              type: string
      403:
        description: Invalid HMAC signature
      429:
        description: Rate limit exceeded
      500:
        description: Proxy error or not configured
    """
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        # Get proxy configuration
        proxy_config = API_PROXIES.get('default', {})
        if not proxy_config.get('endpoint'):
            return jsonify({"error": "Proxy not configured"}), 500
        
        # Get client payload
        client_payload = request.get_json(silent=True) or {}
        
        # Sanitize input
        if 'query' in client_payload:
            client_payload['query'] = sanitize_input(client_payload['query'])
        if 'message' in client_payload:
            client_payload['message'] = sanitize_input(client_payload['message'])
        if 'prompt' in client_payload:
            client_payload['prompt'] = sanitize_input(client_payload['prompt'])
        
        # PII Detection & Masking (optional, can be disabled)
        if os.environ.get('ENABLE_PII_MASKING', 'True').lower() == 'true':
            for key in ['query', 'message', 'prompt', 'input']:
                if key in client_payload and isinstance(client_payload[key], str):
                    client_payload[key] = detect_pii(client_payload[key])
        
        # Validate HMAC signature if enabled
        if os.environ.get('ENABLE_HMAC', 'False').lower() == 'true':
            signature = request.headers.get('X-Signature', '')
            timestamp = request.headers.get('X-Timestamp', '')
            nonce = request.headers.get('X-Nonce', '')
            
            if not validate_signature(client_payload, signature, timestamp, nonce):
                log_audit('proxy_invalid_signature', {
                    'ip': request.remote_addr,
                    'proxy_path': proxy_path
                }, level='WARNING')
                return jsonify({"error": "Invalid signature"}), 403
        
        # Log audit
        log_audit('proxy_request', {
            'proxy_path': proxy_path,
            'payload_keys': list(client_payload.keys())
        })
        
        # Forward to actual API
        import requests
        target_url = f"{proxy_config['endpoint']}/{proxy_path}"
        headers = {**proxy_config.get('headers', {})}
        headers['Content-Type'] = 'application/json'
        
        # Check if target supports streaming
        is_streaming = client_payload.get('stream', False) or 'stream' in str(client_payload).lower()
        
        response = requests.post(
            target_url,
            headers=headers,
            json=client_payload,
            timeout=proxy_config.get('timeout', 30),
            stream=is_streaming
        )
        
        # Log response status
        log_audit('proxy_response', {
            'proxy_path': proxy_path,
            'status_code': response.status_code,
            'content_type': response.headers.get('Content-Type', 'unknown'),
            'streaming': is_streaming
        })
        
        # Handle streaming responses (SSE)
        content_type = response.headers.get('Content-Type', '')
        if 'text/event-stream' in content_type or is_streaming:
            def generate():
                for chunk in response.iter_content(chunk_size=1024):
                    if chunk:
                        yield chunk
            
            proxy_headers = {}
            if 'Content-Type' in response.headers:
                proxy_headers['Content-Type'] = response.headers['Content-Type']
            if 'Cache-Control' in response.headers:
                proxy_headers['Cache-Control'] = response.headers['Cache-Control']
            
            return Response(
                generate(),
                status=response.status_code,
                headers=proxy_headers
            )
        
        # Return JSON response to client
        return jsonify(response.json()), response.status_code
        
    except requests.Timeout:
        log_audit('proxy_timeout', {'proxy_path': proxy_path}, level='ERROR')
        return jsonify({"error": "Request timeout"}), 504
    except Exception as e:
        log_audit('proxy_error', {
            'proxy_path': proxy_path,
            'error': str(e)
        }, level='ERROR')
        return jsonify({"error": "Proxy error"}), 500

# ============================================
# WIDGET CONFIG ENDPOINT
# ============================================

@app.route('/api/widget-config', methods=['GET'])
@require_https
def widget_config():
    """
    Serve widget configuration securely.
    Client requests config, backend returns safe config without secrets.
    ---
    tags:
      - Configuration
    summary: Get widget configuration (no secrets exposed)
    responses:
      200:
        description: Safe widget configuration
        schema:
          type: object
          properties:
            apiEndpoint:
              type: string
              example: /api/proxy/chat
            apiMethod:
              type: string
              example: POST
            enableSession:
              type: boolean
            sessionKey:
              type: string
            fileTypes:
              type: string
            maxFileSize:
              type: integer
            enableMarkdown:
              type: boolean
            enableDragDrop:
              type: boolean
            enableTypingIndicator:
              type: boolean
            streamMode:
              type: string
            enableHMAC:
              type: boolean
      403:
        description: Domain not authorized
    """
    referrer = request.headers.get('Referer', '')
    origin = request.headers.get('Origin', '')
    
    # Domain whitelist check
    if WIDGET_ALLOWED_DOMAINS:
        allowed = False
        for domain in WIDGET_ALLOWED_DOMAINS:
            if domain in referrer or domain in origin:
                allowed = True
                break
        if not allowed:
            log_audit('widget_config_denied', {
                'referrer': referrer,
                'origin': origin
            }, level='WARNING')
            return jsonify({"error": "Domain not authorized"}), 403
    
    # Return safe configuration (no API keys)
    config = {
        'apiEndpoint': '/api/proxy/chat',
        'apiMethod': 'POST',
        'enableSession': True,
        'sessionKey': 'talita_session',
        'fileTypes': '*',
        'maxFileSize': 10 * 1024 * 1024,
        'enableMarkdown': True,
        'enableDragDrop': True,
        'enableTypingIndicator': True,
        'streamMode': 'fetch',
        'enableHMAC': os.environ.get('ENABLE_HMAC', 'False').lower() == 'true'
    }
    
    log_audit('widget_config_served', {
        'referrer': referrer
    })
    
    return jsonify(config)

# ============================================
# HEALTH & STATUS
# ============================================

@app.route('/health')
def health_check():
    """
    Health check endpoint.
    ---
    tags:
      - Monitoring
    summary: Check API health status
    responses:
      200:
        description: API is healthy
        schema:
          type: object
          properties:
            status:
              type: string
              example: healthy
            version:
              type: string
              example: 2.3.0
            security:
              type: object
              properties:
                https_enforced:
                  type: boolean
                hmac_enabled:
                  type: boolean
                pii_masking:
                  type: boolean
                domain_whitelist:
                  type: boolean
                rate_limiting:
                  type: boolean
    """
    return jsonify({
        "status": "healthy",
        "version": "2.3.0",
        "security": {
            "https_enforced": FORCE_HTTPS,
            "hmac_enabled": os.environ.get('ENABLE_HMAC', 'False').lower() == 'true',
            "pii_masking": os.environ.get('ENABLE_PII_MASKING', 'True').lower() == 'true',
            "domain_whitelist": len(WIDGET_ALLOWED_DOMAINS) > 0,
            "rate_limiting": True
        }
    })

@app.route('/api/security-status')
@require_https
def security_status():
    """
    Security status for admin monitoring.
    ---
    tags:
      - Monitoring
    summary: Get current security configuration status
    responses:
      200:
        description: Security features status
        schema:
          type: object
          properties:
            security_features:
              type: object
              properties:
                api_key_proxy:
                  type: boolean
                domain_whitelist:
                  type: boolean
                rate_limiting:
                  type: boolean
                input_sanitization:
                  type: boolean
                https_enforcement:
                  type: boolean
                hmac_signing:
                  type: boolean
                pii_detection:
                  type: boolean
                audit_logging:
                  type: boolean
                csp_headers:
                  type: boolean
                clickjacking_protection:
                  type: boolean
            allowed_domains:
              type: array
              items:
                type: string
    """
    return jsonify({
        "security_features": {
            "api_key_proxy": True,
            "domain_whitelist": len(WIDGET_ALLOWED_DOMAINS) > 0,
            "rate_limiting": True,
            "input_sanitization": True,
            "https_enforcement": FORCE_HTTPS,
            "hmac_signing": os.environ.get('ENABLE_HMAC', 'False').lower() == 'true',
            "pii_detection": os.environ.get('ENABLE_PII_MASKING', 'True').lower() == 'true',
            "audit_logging": True,
            "csp_headers": True,
            "clickjacking_protection": os.environ.get('X_FRAME_OPTIONS', 'DENY') != 'ALLOW'
        },
        "allowed_domains": WIDGET_ALLOWED_DOMAINS if WIDGET_ALLOWED_DOMAINS else ["all (no restriction)"]
    })

# ============================================
# DOCUMENTATION ENDPOINTS
# ============================================

@app.route('/api/docs/widget-usage', methods=['GET'])
def widget_usage_guide():
    """
    Widget Usage Guide
    ---
    tags:
      - Documentation
    summary: Complete widget usage guide with examples
    produces:
      - text/html
    responses:
      200:
        description: HTML guide for widget usage
    """
    html = """
    <!DOCTYPE html>
    <html>
    <head>
        <title>Talita Widget - Usage Guide</title>
        <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 900px; margin: 0 auto; padding: 40px 20px; line-height: 1.6; color: #1f2937; }
            h1 { color: #2563eb; border-bottom: 3px solid #2563eb; padding-bottom: 10px; }
            h2 { color: #1d4ed8; margin-top: 40px; }
            h3 { color: #1e40af; }
            code { background: #f3f4f6; padding: 2px 8px; border-radius: 4px; font-family: 'Monaco', 'Menlo', monospace; font-size: 0.9em; }
            pre { background: #1f2937; color: #e5e7eb; padding: 16px; border-radius: 8px; overflow-x: auto; font-family: 'Monaco', 'Menlo', monospace; font-size: 13px; line-height: 1.6; }
            .note { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px; margin: 20px 0; border-radius: 0 8px 8px 0; }
            .warning { background: #fee2e2; border-left: 4px solid #ef4444; padding: 16px; margin: 20px 0; border-radius: 0 8px 8px 0; }
            table { width: 100%; border-collapse: collapse; margin: 20px 0; }
            th, td { padding: 12px; text-align: left; border-bottom: 1px solid #e5e7eb; }
            th { background: #f9fafb; font-weight: 600; }
            .variant { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; margin-right: 8px; }
            .variant.universal { background: #dbeafe; color: #1e40af; }
            .variant.text-only { background: #d1fae5; color: #065f46; }
            .variant.simple { background: #fef3c7; color: #92400e; }
        </style>
    </head>
    <body>
        <h1>Talita Chat Widget - Complete Usage Guide</h1>
        
        <div class="note">
            <strong>Quick Start:</strong> Add one <code>&lt;script&gt;</code> tag to any HTML page. That's it!
        </div>
        
        <h2>Three Widget Variants</h2>
        <table>
            <tr><th>Variant</th><th>File</th><th>Size</th><th>Best For</th></tr>
            <tr><td><span class="variant universal">Universal</span></td><td><code>chat-widget-universal.js</code></td><td>~63KB</td><td>Chat + file upload</td></tr>
            <tr><td><span class="variant text-only">Text-Only</span></td><td><code>chat-widget-text-only.js</code></td><td>~45KB</td><td>Chat with custom payload</td></tr>
            <tr><td><span class="variant simple">Simple</span></td><td><code>chat-widget-simple.js</code></td><td>~42KB</td><td>Chat with fixed payload</td></tr>
        </table>
        
        <h2>Basic Usage</h2>
        <h3>Universal Widget (with file upload)</h3>
        <pre>&lt;script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/chat"
    data-payload-template='{"prompt": "{{input}}"}'
    data-response-path="message"&gt;
&lt;/script&gt;</pre>
        
        <h3>Simple Widget (fixed payload)</h3>
        <pre>&lt;script src="https://your-domain.com/static/chat-widget-simple.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/chat"
    data-payload-field="prompt"
    data-response-path="message"&gt;
&lt;/script&gt;</pre>
        
        <h2>All Configuration Attributes</h2>
        <table>
            <tr><th>Attribute</th><th>Required</th><th>Default</th><th>Description</th></tr>
            <tr><td><code>data-api-endpoint</code></td><td>Yes</td><td>-</td><td>API endpoint URL</td></tr>
            <tr><td><code>data-api-method</code></td><td>No</td><td>POST</td><td>HTTP method</td></tr>
            <tr><td><code>data-api-headers</code></td><td>No</td><td>{}</td><td>Custom headers (JSON)</td></tr>
            <tr><td><code>data-payload-template</code></td><td>No*</td><td>-</td><td>JSON template with {{placeholders}}</td></tr>
            <tr><td><code>data-payload-field</code></td><td>No*</td><td>prompt</td><td>Field name for input (Simple only)</td></tr>
            <tr><td><code>data-static-payload</code></td><td>No</td><td>{}</td><td>Fixed fields added to every request</td></tr>
            <tr><td><code>data-response-path</code></td><td>No</td><td>message</td><td>JSON path to extract response</td></tr>
            <tr><td><code>data-session-key</code></td><td>No</td><td>talita_session</td><td>Session storage key</td></tr>
            <tr><td><code>data-enable-session</code></td><td>No</td><td>true</td><td>Enable session persistence</td></tr>
            <tr><td><code>data-widget-title</code></td><td>No</td><td>Chat Assistant</td><td>Widget header title</td></tr>
            <tr><td><code>data-widget-position</code></td><td>No</td><td>bottom-right</td><td>Position on screen</td></tr>
            <tr><td><code>data-primary-color</code></td><td>No</td><td>#2563eb</td><td>Theme color (hex)</td></tr>
            <tr><td><code>data-auto-open</code></td><td>No</td><td>false</td><td>Open widget on page load</td></tr>
            <tr><td><code>data-placeholder</code></td><td>No</td><td>Type a message...</td><td>Input placeholder</td></tr>
            <tr><td><code>data-welcome-message</code></td><td>No</td><td>Hello!</td><td>Initial bot message</td></tr>
            <tr><td><code>data-stream-mode</code></td><td>No</td><td>fetch</td><td>fetch|sse|websocket</td></tr>
            <tr><td><code>data-enable-markdown</code></td><td>No</td><td>true</td><td>Parse markdown in responses</td></tr>
            <tr><td><code>data-enable-typing-indicator</code></td><td>No</td><td>true</td><td>Show typing animation</td></tr>
            <tr><td><code>data-max-file-size</code></td><td>No</td><td>10485760</td><td>Max file size in bytes</td></tr>
            <tr><td><code>data-file-types</code></td><td>No</td><td>*</td><td>Allowed MIME types</td></tr>
        </table>
        <p>* Required depending on widget variant</p>
        
        <h2>Security Attributes (Production Required)</h2>
        <div class="warning">
            <strong>WARNING:</strong> These attributes are mandatory for production deployments!
        </div>
        <table>
            <tr><th>Attribute</th><th>Default</th><th>Why Required</th></tr>
            <tr><td><code>data-enforce-https</code></td><td>false</td><td>Prevents MITM attacks</td></tr>
            <tr><td><code>data-allowed-domains</code></td><td>''</td><td>Prevents unauthorized embedding</td></tr>
            <tr><td><code>data-enable-input-sanitization</code></td><td>true</td><td>Prevents XSS injection</td></tr>
            <tr><td><code>data-enable-pii-masking</code></td><td>true</td><td>Masks sensitive data</td></tr>
            <tr><td><code>data-max-input-length</code></td><td>4000</td><td>Prevents DoS</td></tr>
            <tr><td><code>data-enable-tamper-detection</code></td><td>true</td><td>Detects DOM modification</td></tr>
        </table>
        
        <h2>Available Placeholders (Universal/Text-Only)</h2>
        <table>
            <tr><th>Placeholder</th><th>Value</th></tr>
            <tr><td><code>{{input}}</code></td><td>User text input</td></tr>
            <tr><td><code>{{message}}</code></td><td>Alias for {{input}}</td></tr>
            <tr><td><code>{{query}}</code></td><td>Alias for {{input}}</td></tr>
            <tr><td><code>{{prompt}}</code></td><td>Alias for {{input}}</td></tr>
            <tr><td><code>{{base64}}</code></td><td>Base64 encoded file</td></tr>
            <tr><td><code>{{filename}}</code></td><td>Uploaded file name</td></tr>
            <tr><td><code>{{mimetype}}</code></td><td>File MIME type</td></tr>
            <tr><td><code>{{type}}</code></td><td>document or confirmation</td></tr>
            <tr><td><code>{{session}}</code></td><td>Session token</td></tr>
            <tr><td><code>{{timestamp}}</code></td><td>ISO timestamp</td></tr>
            <tr><td><code>{{uuid}}</code></td><td>Random UUID</td></tr>
        </table>
        
        <h2>Streaming Configuration</h2>
        <pre>&lt;script src="..."
    data-chat-widget
    data-api-endpoint="https://api.example.com/stream"
    data-stream-mode="sse"
    data-stream-path="choices.0.delta.content"
    data-stream-end-marker="[DONE]"
    data-payload-template='{"prompt": "{{input}}", "stream": true}'&gt;
&lt;/script&gt;</pre>
        
        <h2>Complete Production Example</h2>
        <pre>&lt;script src="https://your-domain.com/static/chat-widget-universal.js"
    data-chat-widget
    data-api-endpoint="https://api.example.com/v1/chat"
    data-api-headers='{"Authorization": "Bearer TOKEN"}'
    data-payload-template='{"model": "gpt-4", "messages": [{"role": "user", "content": "{{input}}"}]}'
    data-response-path="choices.0.message.content"
    data-session-key="chat_session"
    data-enable-session="true"
    data-widget-title="AI Assistant"
    data-primary-color="#10a37f"
    data-stream-mode="sse"
    data-stream-path="choices.0.delta.content"
    
    data-enforce-https="true"
    data-allowed-domains="your-domain.com"
    data-enable-input-sanitization="true"
    data-enable-pii-masking="true"
    data-enable-tamper-detection="true"
    data-max-input-length="4000"&gt;
&lt;/script&gt;</pre>
        
        <div class="note">
            <strong>API Documentation:</strong> View interactive API docs at <a href="/api/docs">/api/docs</a>
        </div>
    </body>
    </html>
    """
    return html


@app.route('/api/docs/widget-config', methods=['GET'])
def widget_config_reference():
    """
    Widget Configuration Reference
    ---
    tags:
      - Documentation
    summary: Complete list of all widget configuration attributes
    produces:
      - application/json
    responses:
      200:
        description: JSON with all configuration attributes
    """
    return jsonify({
        "widget_variants": {
            "universal": {
                "file": "chat-widget-universal.js",
                "size_kb": 63,
                "features": ["chat", "file_upload", "custom_payload", "streaming", "session", "markdown"],
                "payload_type": "custom_template"
            },
            "text_only": {
                "file": "chat-widget-text-only.js",
                "size_kb": 45,
                "features": ["chat", "custom_payload", "streaming", "session", "markdown"],
                "payload_type": "custom_template"
            },
            "simple": {
                "file": "chat-widget-simple.js",
                "size_kb": 42,
                "features": ["chat", "fixed_payload", "streaming", "session", "markdown"],
                "payload_type": "fixed_structure"
            }
        },
        "required_attributes": [
            {
                "attribute": "data-api-endpoint",
                "type": "string",
                "required": True,
                "description": "API endpoint URL"
            }
        ],
        "core_attributes": [
            {"attribute": "data-api-method", "type": "string", "default": "POST", "description": "HTTP method"},
            {"attribute": "data-api-headers", "type": "json", "default": "{}", "description": "Custom headers"},
            {"attribute": "data-payload-template", "type": "string", "default": None, "description": "JSON template (Universal/Text-Only)"},
            {"attribute": "data-payload-field", "type": "string", "default": "prompt", "description": "Input field name (Simple)"},
            {"attribute": "data-static-payload", "type": "json", "default": "{}", "description": "Fixed fields for every request"},
            {"attribute": "data-response-path", "type": "string", "default": "message", "description": "JSON path to extract response"},
            {"attribute": "data-session-key", "type": "string", "default": "talita_session", "description": "Session storage key"},
            {"attribute": "data-enable-session", "type": "boolean", "default": True, "description": "Enable session persistence"}
        ],
        "ui_attributes": [
            {"attribute": "data-widget-title", "type": "string", "default": "Chat Assistant"},
            {"attribute": "data-widget-position", "type": "string", "default": "bottom-right", "options": ["bottom-right", "bottom-left", "top-right", "top-left"]},
            {"attribute": "data-primary-color", "type": "string", "default": "#2563eb", "description": "Hex color code"},
            {"attribute": "data-auto-open", "type": "boolean", "default": False},
            {"attribute": "data-placeholder", "type": "string", "default": "Type a message..."},
            {"attribute": "data-welcome-message", "type": "string", "default": "Hello! How can I help you today?"}
        ],
        "streaming_attributes": [
            {"attribute": "data-stream-mode", "type": "string", "default": "fetch", "options": ["fetch", "sse", "websocket"]},
            {"attribute": "data-stream-path", "type": "string", "default": "message", "description": "JSON path for stream chunks"},
            {"attribute": "data-stream-event-name", "type": "string", "default": "message", "description": "SSE event name"},
            {"attribute": "data-websocket-url", "type": "string", "default": "", "description": "WebSocket URL if different from API"},
            {"attribute": "data-stream-end-marker", "type": "string", "default": None, "description": "Marker to detect end of stream"}
        ],
        "file_upload_attributes": [
            {"attribute": "data-file-types", "type": "string", "default": "*", "description": "Allowed MIME types, comma-separated"},
            {"attribute": "data-max-file-size", "type": "number", "default": 10485760, "description": "Max file size in bytes (10MB)"}
        ],
        "security_attributes": [
            {"attribute": "data-allowed-domains", "type": "string", "default": "", "description": "Comma-separated allowed domains", "required_for_production": True},
            {"attribute": "data-enforce-https", "type": "boolean", "default": False, "description": "Refuse HTTP (except localhost)", "required_for_production": True},
            {"attribute": "data-sandbox-mode", "type": "boolean", "default": False, "description": "Enable iframe sandbox mode"},
            {"attribute": "data-enable-pii-masking", "type": "boolean", "default": True, "description": "Mask NIK, CC, email, phone", "required_for_production": True},
            {"attribute": "data-enable-input-sanitization", "type": "boolean", "default": True, "description": "Remove XSS patterns", "required_for_production": True},
            {"attribute": "data-enable-tamper-detection", "type": "boolean", "default": True, "description": "Detect DOM modification"},
            {"attribute": "data-max-input-length", "type": "number", "default": 4000, "description": "Max input length", "required_for_production": True},
            {"attribute": "data-allowed-iframe-parents", "type": "string", "default": "", "description": "Allowed parent domains for iframe"},
            {"attribute": "data-recaptcha-enabled", "type": "boolean", "default": False, "description": "Enable reCAPTCHA v3"},
            {"attribute": "data-recaptcha-site-key", "type": "string", "default": "", "description": "reCAPTCHA site key"}
        ],
        "placeholders": [
            {"placeholder": "{{input}}", "description": "User text input"},
            {"placeholder": "{{message}}", "description": "Alias for {{input}}"},
            {"placeholder": "{{query}}", "description": "Alias for {{input}}"},
            {"placeholder": "{{prompt}}", "description": "Alias for {{input}}"},
            {"placeholder": "{{base64}}", "description": "Base64 encoded file"},
            {"placeholder": "{{base64_encode}}", "description": "Alias for {{base64}}"},
            {"placeholder": "{{file_data}}", "description": "Alias for {{base64}}"},
            {"placeholder": "{{filename}}", "description": "Uploaded file name"},
            {"placeholder": "{{file_name}}", "description": "Alias for {{filename}}"},
            {"placeholder": "{{mimetype}}", "description": "File MIME type"},
            {"placeholder": "{{mime_type}}", "description": "Alias for {{mimetype}}"},
            {"placeholder": "{{type}}", "description": "document (with file) or confirmation (text only)"},
            {"placeholder": "{{request_type}}", "description": "Alias for {{type}}"},
            {"placeholder": "{{session}}", "description": "Session token"},
            {"placeholder": "{{session_token}}", "description": "Alias for {{session}}"},
            {"placeholder": "{{timestamp}}", "description": "ISO timestamp"},
            {"placeholder": "{{uuid}}", "description": "Random UUID v4"}
        ]
    })


@app.route('/api/docs/payload-examples', methods=['GET'])
def payload_examples():
    """
    Payload Examples
    ---
    tags:
      - Documentation
    summary: Example payloads for different use cases
    produces:
      - application/json
    responses:
      200:
        description: JSON with payload examples
    """
    return jsonify({
        "examples": [
            {
                "name": "Simple Chat",
                "widget": "simple",
                "script_attributes": {
                    "data-payload-field": "prompt"
                },
                "payload_sent": {
                    "prompt": "Hello world"
                }
            },
            {
                "name": "Chat with Static Fields",
                "widget": "simple",
                "script_attributes": {
                    "data-payload-field": "query",
                    "data-static-payload": '{"model": "gpt-4", "temperature": 0.7}'
                },
                "payload_sent": {
                    "model": "gpt-4",
                    "temperature": 0.7,
                    "query": "Hello world",
                    "session_token": "abc123"
                }
            },
            {
                "name": "OpenAI-Style Chat",
                "widget": "text-only",
                "script_attributes": {
                    "data-payload-template": '{"model": "gpt-4", "messages": [{"role": "user", "content": "{{input}}"}]}'
                },
                "payload_sent": {
                    "model": "gpt-4",
                    "messages": [{"role": "user", "content": "Hello world"}]
                }
            },
            {
                "name": "Document Upload (OCR)",
                "widget": "universal",
                "script_attributes": {
                    "data-payload-template": '{"sales_nik": "96181976", "type": "{{type}}", "file_encode": "{{base64}}", "file_name": "{{filename}}", "query": "{{input}}", "session_token": "{{session}}"}'
                },
                "payload_with_file": {
                    "sales_nik": "96181976",
                    "type": "document",
                    "file_encode": "iVBORw0KGgoAAA...",
                    "file_name": "invoice.pdf",
                    "query": "",
                    "session_token": "abc123"
                },
                "payload_without_file": {
                    "sales_nik": "96181976",
                    "type": "confirmation",
                    "file_encode": "",
                    "file_name": "",
                    "query": "What is in this document?",
                    "session_token": "abc123"
                }
            },
            {
                "name": "Streaming (SSE)",
                "widget": "any",
                "script_attributes": {
                    "data-stream-mode": "sse",
                    "data-stream-path": "choices.0.delta.content",
                    "data-stream-end-marker": "[DONE]"
                },
                "payload_sent": {
                    "prompt": "Hello",
                    "stream": True
                }
            },
            {
                "name": "WebSocket Chat",
                "widget": "any",
                "script_attributes": {
                    "data-stream-mode": "websocket",
                    "data-websocket-url": "wss://api.example.com/ws",
                    "data-stream-path": "text"
                },
                "payload_sent": {
                    "question": "Hello",
                    "sessionId": "user123"
                }
            }
        ]
    })


@app.route('/api/docs/security-guide', methods=['GET'])
def security_guide():
    """
    Security Guide
    ---
    tags:
      - Documentation
    summary: Complete security guide for production deployment
    produces:
      - text/html
    responses:
      200:
        description: HTML security guide
    """
    html = """
    <!DOCTYPE html>
    <html>
    <head>
        <title>Talita Widget - Security Guide</title>
        <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 900px; margin: 0 auto; padding: 40px 20px; line-height: 1.6; color: #1f2937; }
            h1 { color: #dc2626; border-bottom: 3px solid #dc2626; padding-bottom: 10px; }
            h2 { color: #b91c1c; margin-top: 40px; }
            h3 { color: #991b1b; }
            code { background: #f3f4f6; padding: 2px 8px; border-radius: 4px; font-family: 'Monaco', 'Menlo', monospace; font-size: 0.9em; }
            pre { background: #1f2937; color: #e5e7eb; padding: 16px; border-radius: 8px; overflow-x: auto; font-family: 'Monaco', 'Menlo', monospace; font-size: 13px; line-height: 1.6; }
            .critical { background: #fee2e2; border-left: 4px solid #dc2626; padding: 16px; margin: 20px 0; border-radius: 0 8px 8px 0; }
            .high { background: #ffedd5; border-left: 4px solid #f97316; padding: 16px; margin: 20px 0; border-radius: 0 8px 8px 0; }
            .medium { background: #fef9c3; border-left: 4px solid #eab308; padding: 16px; margin: 20px 0; border-radius: 0 8px 8px 0; }
            table { width: 100%; border-collapse: collapse; margin: 20px 0; }
            th, td { padding: 12px; text-align: left; border-bottom: 1px solid #e5e7eb; }
            th { background: #f9fafb; font-weight: 600; }
            .checklist { background: #f0fdf4; padding: 20px; border-radius: 8px; margin: 20px 0; }
            .checklist h3 { color: #166534; margin-top: 0; }
            .checklist ul { margin: 0; padding-left: 20px; }
            .checklist li { margin-bottom: 8px; }
        </style>
    </head>
    <body>
        <h1>Talita Widget - Security Guide</h1>
        
        <div class="critical">
            <strong>CRITICAL:</strong> This guide covers mandatory security settings for production deployments. 
            Failure to implement these may result in data breaches, API abuse, or compliance violations.
        </div>
        
        <h2>Security Checklist</h2>
        <div class="checklist">
            <h3>Frontend (Widget) - Must Enable</h3>
            <ul>
                <li>☐ <code>data-enforce-https="true"</code> — Prevents MITM attacks</li>
                <li>☐ <code>data-allowed-domains="your-domain.com"</code> — Prevents unauthorized embedding</li>
                <li>☐ <code>data-enable-input-sanitization="true"</code> — Prevents XSS injection</li>
                <li>☐ <code>data-enable-pii-masking="true"</code> — Masks sensitive data</li>
                <li>☐ <code>data-max-input-length="4000"</code> — Prevents DoS via large payloads</li>
            </ul>
        </div>
        
        <div class="checklist">
            <h3>Backend (Flask) - Must Configure</h3>
            <ul>
                <li>☐ <code>FORCE_HTTPS=true</code> — Enforce HTTPS</li>
                <li>☐ <code>SECRET_KEY=&lt;random-32-char-string&gt;</code> — Flask secret key</li>
                <li>☐ <code>ALLOWED_ORIGINS=https://your-domain.com</code> — CORS restriction</li>
                <li>☐ <code>WIDGET_ALLOWED_DOMAINS=your-domain.com</code> — Domain whitelist</li>
                <li>☐ <code>ENABLE_PII_MASKING=true</code> — PII detection</li>
                <li>☐ Rate limiting enabled (Flask-Limiter)</li>
                <li>☐ Input validation in all endpoints</li>
                <li>☐ Audit logging enabled</li>
            </ul>
        </div>
        
        <h2>Risk Matrix</h2>
        <table>
            <tr><th>Missing Setting</th><th>Risk Level</th><th>Impact</th><th>Mitigation</th></tr>
            <tr>
                <td>No HTTPS</td>
                <td><span style="color:#dc2626;font-weight:bold;">CRITICAL</span></td>
                <td>API keys, session tokens visible in plaintext. MITM attacks possible.</td>
                <td>Enable <code>data-enforce-https</code> + backend HTTPS redirect</td>
            </tr>
            <tr>
                <td>No Domain Whitelist</td>
                <td><span style="color:#dc2626;font-weight:bold;">CRITICAL</span></td>
                <td>Widget embeddable on phishing sites. API abuse by unauthorized domains.</td>
                <td>Set <code>data-allowed-domains</code> + backend referrer validation</td>
            </tr>
            <tr>
                <td>No Input Sanitization</td>
                <td><span style="color:#dc2626;font-weight:bold;">CRITICAL</span></td>
                <td>XSS injection via chat. Script execution in other users' browsers.</td>
                <td>Enable <code>data-enable-input-sanitization</code> + backend HTML escape</td>
            </tr>
            <tr>
                <td>No PII Masking</td>
                <td><span style="color:#f97316;font-weight:bold;">HIGH</span></td>
                <td>NIK, CC, emails stored in logs unmasked. Privacy law violation (UU PDP).</td>
                <td>Enable <code>data-enable-pii-masking</code> + backend PII detection</td>
            </tr>
            <tr>
                <td>No Rate Limiting</td>
                <td><span style="color:#f97316;font-weight:bold;">HIGH</span></td>
                <td>DDoS/API abuse. Server overload. Cloud API billing explosion.</td>
                <td>Flask-Limiter + backend request throttling</td>
            </tr>
            <tr>
                <td>No Max Input Length</td>
                <td><span style="color:#f97316;font-weight:bold;">HIGH</span></td>
                <td>DoS via 1MB+ text payloads. Server memory exhaustion.</td>
                <td>Set <code>data-max-input-length</code> + backend Content-Length validation</td>
            </tr>
            <tr>
                <td>No Tamper Detection</td>
                <td><span style="color:#eab308;font-weight:bold;">MEDIUM</span></td>
                <td>DOM modification undetected. UI spoofing/phishing via widget.</td>
                <td>Enable <code>data-enable-tamper-detection</code></td>
            </tr>
        </table>
        
        <h2>Backend Validation Code</h2>
        <p>If frontend security cannot be enabled, implement strict backend validation:</p>
        <pre>from flask import request, jsonify
import bleach

@app.route('/api/chat', methods=['POST'])
@limiter.limit("30 per minute")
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
    return jsonify({"message": "OK"})</pre>
        
        <h2>Security Audit</h2>
        <p>Check security status via API:</p>
        <pre>curl https://your-domain.com/api/security-status</pre>
        
        <p>Expected response:</p>
        <pre>{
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
}</pre>
        
        <div class="critical">
            <strong>Remember:</strong> Security is a shared responsibility between frontend widget and backend API. 
            Never rely on frontend alone — always validate and sanitize on the server side.
        </div>
    </body>
    </html>
    """
    return html

# ============================================
# ERROR HANDLERS
# ============================================

@app.errorhandler(404)
def not_found(error):
    log_audit('404_error', {'path': request.path}, level='WARNING')
    return jsonify({"error": "Not found"}), 404

@app.errorhandler(429)
def rate_limit_handler(error):
    log_audit('rate_limit_exceeded', {
        'ip': request.remote_addr,
        'path': request.path
    }, level='WARNING')
    return jsonify({"error": "Rate limit exceeded. Please try again later."}), 429

@app.errorhandler(500)
def internal_error(error):
    log_audit('500_error', {
        'path': request.path,
        'error': str(error)
    }, level='ERROR')
    return jsonify({"error": "Internal server error"}), 500

# ============================================
# MAIN
# ============================================

if __name__ == '__main__':
    # Security warning for development
    if DEBUG:
        print("WARNING: Running in DEBUG mode. Set DEBUG=False for production.")
    if not FORCE_HTTPS:
        print("WARNING: HTTPS not enforced. Set FORCE_HTTPS=True for production.")
    if SECRET_KEY == 'talita-default-secret-key-change-in-production':
        print("WARNING: Using default SECRET_KEY. Change in production!")
    
    app.run(debug=DEBUG, host='0.0.0.0', port=PORT)
