/**
 * tests/e2e/static-server.js — E2E 用极简静态文件服务器（替代 python3 -m http.server）。
 *
 * 背景（QA R-08）：python http.server 默认 listen backlog=5，E2E 并发重载偶发
 * ERR_CONNECTION_RESET；Node http.createServer 默认 backlog 511 且支持 keep-alive，稳定。
 * 仅监听 127.0.0.1，支持 GET/HEAD，目录默认 index.html，限定在 rootDir 内。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

/**
 * 启动静态服务器。
 * @param {string} rootDir 仓库根（入口 /src/，资产 /assets/）
 * @param {number} port 端口
 * @returns {Promise<import('http').Server>}
 */
function startStaticServer(rootDir, port) {
  const root = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      } catch (e) {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = path.normalize(path.join(root, pathname));
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.stat(file, (err, st) => {
        if (err || !st.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Length': st.size,
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(file);
        stream.on('error', () => {
          try { res.destroy(); } catch (e) {}
        });
        stream.pipe(res);
      });
    } catch (e) {
      try {
        res.writeHead(500);
        res.end('Internal Server Error');
      } catch (e2) {}
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { startStaticServer };
