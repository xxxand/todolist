const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript' };

// 这是测试专用的极简 Web 服务器，不参与用户双击 index.html 的正常使用。
http.createServer(function (request, response) {
  const requestPath = request.url === '/' ? '/index.html' : request.url;
  const filePath = path.resolve(root, '.' + requestPath);
  // startsWith 检查阻止类似 "../" 的路径跑到项目目录外。
  if (!filePath.startsWith(root + path.sep) || !fs.existsSync(filePath)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, { 'Content-Type': types[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(response);
}).listen(4173, '127.0.0.1');
