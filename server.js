import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const DIST_DIR = path.resolve(__dirname, 'dist');
const DATA_DIR = path.resolve(__dirname, 'data');
const STATUS_FILE = path.join(DATA_DIR, 'system_status.json');
const FALLBACK_STATUS_FILE = path.resolve(__dirname, 'public', 'system_status.json');

const SUPERADMIN_TARGET = (process.env.SUPERADMIN_TARGET || 'https://visapay.in').replace(/\/+$/, '');
const USEPAY_TARGET = (process.env.USEPAY_TARGET || 'https://www.usepay.in').replace(/\/+$/, '');
const USEPAY_FORWARDED_IP = process.env.USEPAY_FORWARDED_IP || '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8'
};

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);

function readStatusFile() {
  for (const filePath of [STATUS_FILE, FALLBACK_STATUS_FILE]) {
    try {
      if (fs.existsSync(filePath)) {
        return fs.readFileSync(filePath, 'utf-8');
      }
    } catch {
      // fall through
    }
  }
  return JSON.stringify({ is_active: true, status: 'active' });
}

function writeStatusFile(statusObj) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATUS_FILE, JSON.stringify(statusObj, null, 2), 'utf-8');
}

function handleSuperadminStatus(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-superadmin-signature, authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  if (req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
      if (body.length > 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const isActive = parsed.is_active !== false && parsed.status !== 'suspended';
        const statusObj = {
          is_active: isActive,
          status: isActive ? 'active' : 'suspended',
          message: parsed.message || (isActive ? 'System operational' : 'This application panel is suspended by Admin.'),
          updated_at: new Date().toISOString()
        };
        writeStatusFile(statusObj);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          success: true,
          message: `Status set to: ${statusObj.status}`
        }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const data = readStatusFile();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : data);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Method Not Allowed' }));
}

function proxyRequest(req, res, targetBaseUrl, targetPath, extraHeaders = {}) {
  const targetUrl = new URL(targetPath, targetBaseUrl);
  const client = targetUrl.protocol === 'https:' ? https : http;

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || lower === 'host') continue;
    headers[key] = value;
  }
  headers.host = targetUrl.host;

  for (const [key, value] of Object.entries(extraHeaders)) {
    if (value) headers[key] = value;
  }

  const proxyReq = client.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: targetUrl.pathname + targetUrl.search,
      headers,
      timeout: 120000
    },
    (proxyRes) => {
      const responseHeaders = {};
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
          responseHeaders[key] = value;
        }
      }
      res.writeHead(proxyRes.statusCode || 502, responseHeaders);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Upstream proxy timeout'));
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Bad Gateway', details: err.message }));
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

function serveStaticFile(req, res, cleanPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(cleanPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath.replace(/^\/+/, '');
  let filePath = path.resolve(DIST_DIR, relativePath || 'index.html');

  // Prevent directory traversal outside dist/
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = fs.statSync(filePath);
    }
  } catch {
    // SPA fallback to dist/index.html
    filePath = path.join(DIST_DIR, 'index.html');
    try {
      stat = fs.statSync(filePath);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('dist/index.html not found. Run "npm run build" first.');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isHashedAsset = filePath.startsWith(path.join(DIST_DIR, 'assets'));

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  const [cleanPath, queryString] = rawUrl.split('?');
  const suffix = queryString ? `?${queryString}` : '';

  if (cleanPath === '/api/superadmin/status' || cleanPath === '/system_status.json') {
    return handleSuperadminStatus(req, res);
  }

  if (cleanPath === '/superadmin-api' || cleanPath.startsWith('/superadmin-api/')) {
    const rewritten = (cleanPath.replace(/^\/superadmin-api/, '') || '/') + suffix;
    return proxyRequest(req, res, SUPERADMIN_TARGET, rewritten);
  }

  if (cleanPath === '/api/v1/b2b' || cleanPath.startsWith('/api/v1/b2b/')) {
    const extraHeaders = USEPAY_FORWARDED_IP
      ? {
          'X-Forwarded-For': USEPAY_FORWARDED_IP,
          'X-Real-IP': USEPAY_FORWARDED_IP,
          'Client-IP': USEPAY_FORWARDED_IP
        }
      : {};
    return proxyRequest(req, res, USEPAY_TARGET, cleanPath + suffix, extraHeaders);
  }

  return serveStaticFile(req, res, cleanPath);
});

server.listen(PORT, HOST, () => {
  console.log(`09Pay production server listening on http://${HOST}:${PORT}`);
});
