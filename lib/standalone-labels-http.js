const { labelKind } = require('./standalone-labels');
function createVeeqoLabelRequest(configForSettings, fetchImpl = fetch) {
  return async (pathname, options = {}, settings) => {
    const config = configForSettings(settings);
    if (!config.enabled || (!config.apiKey && !config.accessToken)) throw Object.assign(new Error('Veeqo is not connected.'), { statusCode: 409 });
    if (String(config.baseUrl).replace(/\/+$/, '') !== 'https://api.veeqo.com' || !pathname.startsWith('/shipping/api/v1/')) throw Object.assign(new Error('Standalone labels require the official Veeqo API connection.'), { statusCode: 409 });
    const response = await fetchImpl(`https://api.veeqo.com${pathname}`, {
      method: options.method || 'GET', redirect: 'error', signal: AbortSignal.timeout(45000),
      headers: { 'content-type': 'application/json', ...(config.accessToken ? { authorization: `Bearer ${config.accessToken}` } : { 'x-api-key': config.apiKey }), ...(options.headers || {}) },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    if (!response.ok) throw Object.assign(new Error(`Veeqo returned HTTP ${response.status}. Check the shipping connection, addresses, and available services in Veeqo.`), { statusCode: 502, carrierRejected: response.status >= 400 && response.status < 500 && ![404,408,409,429].includes(response.status) });
    if (options.raw) return { content: Buffer.from(await response.arrayBuffer()) };
    if (response.status === 204) return { cancelled: true };
    return response.json();
  };
}

function createStandaloneLabelsHttp({ service, store, defaults, parseBody, sendJson, can, addressAssist, carrierSettings, originFor = req => process.env.NODE_ENV === "production" ? "https://dataplusapp.duckdns.org" : "http://" + req.headers.host }) {
  return async function handle(req, res, url, user) {
    if (url.pathname !== '/api/shipping-labels' && !url.pathname.startsWith('/api/shipping-labels/')) return false;
    try {
      if (url.pathname === '/api/shipping-labels/carriers') {
        const manage = Boolean(can(user, 'fulfillment', 'edit'));
        if (!(req.method === 'GET' ? can(user, 'fulfillment.shipping', 'view') : manage)) throw Object.assign(new Error('Your account cannot manage Labels carrier preferences.'), { statusCode: 403 });
        if (!carrierSettings) throw Object.assign(new Error('Labels carrier preferences are unavailable.'), { statusCode: 503 });
        if (req.method === 'GET') { sendJson(res, 200, { ...await carrierSettings.read(), canManage: manage }); return true; }
        if (req.method !== 'PUT') throw Object.assign(new Error('Use GET or PUT for Labels carrier preferences.'), { statusCode: 405 });
        if (req.headers.origin !== originFor(req) || ['cross-site', 'none'].includes(req.headers['sec-fetch-site'])) throw Object.assign(new Error('Save Labels preferences from this site.'), { statusCode: 403 });
        if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error('Send Content-Type: application/json.'), { statusCode: 415 });
        sendJson(res, 200, { ...await carrierSettings.save(await parseBody(req)), canManage: manage }); return true;
      }
      const cancellation = url.pathname.match(/^\/api\/shipping-labels\/([\da-f-]{36})\/(void|void-status|refund)$/i);
      if(cancellation && req.method==='POST') {
        if(!can(user,cancellation[2]==='refund'?'fulfillment':'fulfillment.shipping',cancellation[2]==='refund'?'edit':'labels'))throw Object.assign(new Error('Your account cannot manage this label cancellation.'),{statusCode:403});
        if(req.headers.origin!==originFor(req) || ['cross-site','none'].includes(req.headers['sec-fetch-site']))throw Object.assign(new Error('Manage cancellations from this site.'),{statusCode:403});
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))throw Object.assign(new Error('Send Content-Type: application/json.'),{statusCode:415});
        const input=await parseBody(req),id=cancellation[1];
        sendJson(res,200,{cancellation:cancellation[2]==='void'?await service.voidLabel(id,input,user):cancellation[2]==='refund'?await service.recordRefund(id,input,user):await service.refreshVoid(id,user)});return true;
      }
      if (!can(user, 'fulfillment.shipping', req.method === 'GET' ? 'view' : 'labels')) {
        sendJson(res, 403, { error: 'Your account does not have access to shipping labels.' }); return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/shipping-labels') {
        const page = Math.min(10000, Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1)));
        sendJson(res, 200, { ...await defaults(user), ...await store.list(page), page, canPurchase: can(user, 'fulfillment.shipping', 'labels'), canRecordRefund:Boolean(can(user,'fulfillment','edit')) }); return true;
      }
      if (req.method === 'POST' && ['/api/shipping-labels/address/suggestions', '/api/shipping-labels/address/city-state'].includes(url.pathname)) {
        if (!addressAssist) throw Object.assign(new Error('Address assistance is unavailable.'), { statusCode: 503 });
        const body = await parseBody(req);
        sendJson(res, 200, await (url.pathname.endsWith('/suggestions') ? addressAssist.suggest(body) : addressAssist.lookup(body))); return true;
      }
      if (req.method === 'POST' && url.pathname === '/api/shipping-labels/rates') {
        sendJson(res, 200, await service.quote(user, await parseBody(req))); return true;
      }
      if (req.method === 'POST' && url.pathname === '/api/shipping-labels/purchase') {
        sendJson(res, 200, { label: await service.buy(user, await parseBody(req)) }); return true;
      }
      const match = url.pathname.match(/^\/api\/shipping-labels\/([\da-f-]{36})\/(file|recover)$/i);
      if (match && req.method === 'POST' && match[2] === 'recover') {
        sendJson(res, 200, { label: await service.recover(match[1], user) }); return true;
      }
      if (match && req.method === 'GET' && match[2] === 'file') {
        const buffer = await service.file(match[1], user);
        const kind = labelKind(buffer);
        if (!kind) throw new Error('A printable label file is not available.');
        if (url.searchParams.get('print') === '1' && kind.format === 'GIF') {
          const html = Buffer.from('<!doctype html><html><head><title>Shipping label</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>@page{size:4in 6in;margin:0}body{margin:0}img{display:block;width:4in;height:6in;object-fit:contain}@media screen{body{padding:16px;background:#eee}p{font:14px sans-serif}}</style></head><body><p class="help">Print at actual size on 4 × 6 inch paper.</p><img alt="Shipping label" src="/api/shipping-labels/' + match[1] + '/file"><style>@media print{.help{display:none}}</style></body></html>');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length, 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'", 'X-Content-Type-Options': 'nosniff' }); res.end(html); return true;
        }
        res.writeHead(200, { 'Content-Type': kind.mimeType, 'Content-Length': buffer.length, 'Content-Disposition': `${url.searchParams.get('download') === '1' ? 'attachment' : 'inline'}; filename="shipping-label-${match[1]}.${kind.extension}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(buffer); return true;
      }
      sendJson(res, 404, { error: 'Shipping label route not found.' });
    } catch (error) { sendJson(res, error.statusCode || 502, { error: error.message || 'Unable to complete the shipping label request.' }); }
    return true;
  };
}

module.exports = { createStandaloneLabelsHttp, createVeeqoLabelRequest };
