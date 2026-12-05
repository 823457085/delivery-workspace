/** Validate the authenticated public origin before adapting requests to the local-only host. */
import http from 'node:http';
import https from 'node:https';
import { timingSafeEqual } from 'node:crypto';

function equal(a, b) {
  const left = Buffer.from(a || ''), right = Buffer.from(b || '');
  return right.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}
function clean(headers) {
  const result = { ...headers };
  for (const key of ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-authorization', 'proxy-authenticate', 'te', 'trailer', ...String(headers.connection || '').toLowerCase().split(',').map(s => s.trim())]) delete result[key];
  for (const key of Object.keys(result)) if (key === 'forwarded' || key === 'x-real-ip' || key.startsWith('x-forwarded-')) delete result[key];
  return result;
}
export async function startTunnelOriginBridge({ target, publicOrigin, basic, bearer, ca }) {
  const upstream = new URL(target), origin = new URL(publicOrigin);
  if (origin.protocol !== 'https:' || origin.origin !== publicOrigin || origin.username || origin.password) throw new Error('TUNNEL_PUBLIC_ORIGIN 必须是精确的 HTTPS 源站');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(upstream.hostname) || !['http:', 'https:'].includes(upstream.protocol) || upstream.username || upstream.password || upstream.pathname !== '/' || upstream.search || upstream.hash) throw new Error('桥接目标必须为本机服务');
  if (!basic && !bearer) throw new Error('桥接入口必须配置访问认证');
  const server = http.createServer((req, res) => {
    const reject = (status, message) => {
      if (status === 401) res.setHeader('WWW-Authenticate', [
        ...(basic ? ['Basic realm="Delivery tunnel", charset="UTF-8"'] : []),
        ...(bearer ? ['Bearer realm="Delivery tunnel"'] : []),
      ]);
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ message })); };
    if (!['127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '') || req.headers.host !== `127.0.0.1:${server.address().port}`) return reject(403, '入口地址不匹配');
    if (!(basic && equal(req.headers.authorization, `Basic ${basic}`)) && !(bearer && equal(req.headers.authorization, `Bearer ${bearer}`))) return reject(401, '隧道访问认证失败');
    const safe = ['GET', 'HEAD'].includes(req.method || '');
    if ((req.headers.origin && req.headers.origin !== publicOrigin) || (!safe && req.headers.origin !== publicOrigin) || (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) return reject(403, '请求来源不匹配');
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) return reject(400, '请求路径不正确');
    const headers = clean(req.headers);
    delete headers.authorization;
    headers.host = upstream.host;
    if (req.headers.origin) headers.origin = upstream.origin;
    // Preserve the user's confirmation header; never manufacture confirmation.
    const request = (upstream.protocol === 'https:' ? https : http).request(upstream, { path: req.url, method: req.method, headers, ...(ca ? { ca } : {}) }, response => {
      res.writeHead(response.statusCode || 502, clean(response.headers));
      response.on('error', () => res.destroy()); response.pipe(res);
    });
    request.on('error', () => res.headersSent ? res.destroy() : reject(502, '本机工作台连接失败'));
    req.on('aborted', () => request.destroy());
    res.on('close', () => request.destroy());
    req.pipe(request);
  });
  server.on('upgrade', (_req, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { target: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
