'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '127.0.0.1';
const API_PORT = Number(process.env.API_PORT) || 3000;
const API_URL = (process.env.API_URL || '').replace(/\/$/, '');
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};
const ALIASES = { '/': '/index.html', '/place': '/place.html', '/admin': '/admin.html' };
const HIDDEN = new Set(['/serve.js', '/package.json']);

http
  .createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400);
      return res.end('Bad request');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      return res.end();
    }
    const rel = ALIASES[pathname] || pathname;
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT + path.sep) || HIDDEN.has(rel)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const host = String(req.headers.host || 'localhost').replace(/:\d+$/, '');
    const connect = ["'self'", `http://${host}:${API_PORT}`, API_URL].filter(Boolean).join(' ');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end('<!doctype html><meta charset="utf-8"><title>غير موجود</title><body dir="rtl" style="font-family:sans-serif;text-align:center;padding:4rem"><h1>الصفحة غير موجودة</h1><a href="index.html">العودة للرئيسية</a>');
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${connect}; script-src 'self'; connect-src ${connect}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  })
  .listen(PORT, HOST, () => {
    console.log('\n  وجهتك في حائل — الواجهة (frontend) تعمل ✅');
    console.log(`  الموقع:        http://localhost:${PORT}`);
    console.log(`  لوحة التحكم:   http://localhost:${PORT}/admin.html`);
    console.log(`  تتصل بالباك:   ${API_URL || `http://localhost:${API_PORT}`}  (يُحدَّد في config.js)`);
    console.log('  للإيقاف: Ctrl + C\n');
  });
