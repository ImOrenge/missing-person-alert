import {createReadStream, statSync} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';

const root = path.resolve('frontend', 'build');
const mime = {'.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml'};
createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  let target = path.resolve(root, `.${pathname}`);
  if (!target.startsWith(root)) { response.writeHead(403).end(); return; }
  try { if (statSync(target).isDirectory()) target = path.join(target, 'index.html'); } catch { target = path.join(root, 'index.html'); }
  response.setHeader('Content-Type', mime[path.extname(target)] || 'application/octet-stream');
  createReadStream(target).on('error', () => response.writeHead(404).end()).pipe(response);
}).listen(4173, '127.0.0.1', () => process.stdout.write('Static build server: http://127.0.0.1:4173\n'));
