import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const BASE_PATH = '/estimate-to-invoice-demo/';
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/** 書き出したものを、サブフォルダに置いた公開先のまねをして配る。無い URL には 404.html を返す。 */
export async function startServer(): Promise<{ url: string; stop: () => Promise<void> }> {
  const notFoundPage = await readFile(path.join(DIST, '404.html'));
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const file = path.join(DIST, pathname.slice(BASE_PATH.length) || 'index.html');
    const sendNotFound = () =>
      response.writeHead(404, { 'content-type': CONTENT_TYPES['.html'] }).end(notFoundPage);
    if (!pathname.startsWith(BASE_PATH) || !file.startsWith(DIST)) {
      sendNotFound();
      return;
    }
    try {
      const body = await readFile(file);
      const type = CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream';
      response.writeHead(200, { 'content-type': type }).end(body);
    } catch {
      sendNotFound();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}${BASE_PATH}`,
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
