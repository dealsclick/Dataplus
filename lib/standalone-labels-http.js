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
    if (!response.ok) throw Object.assign(new Error(`Veeqo returned HTTP ${response.status}. Check the shipping connection, addresses, and available services in Veeqo.`), { statusCode: 502 });
    if (options.raw) return { content: Buffer.from(await response.arrayBuffer()) };
    return response.json();
  };
}

function createStandaloneLabelsHttp({ service, store, defaults, parseBody, sendJson, can }) {
  return async function handle(req, res, url, user) {
    if (url.pathname !== '/api/shipping-labels' && !url.pathname.startsWith('/api/shipping-labels/')) return false;
    try {
      if (!can(user, 'fulfillment.shipping', req.method === 'GET' ? 'view' : 'labels')) {
        sendJson(res, 403, { error: 'Your account does not have access to shipping labels.' }); return true;
      }
      if (req.method === 'GET' && url.pathname === '/api/shipping-labels') {
        const page = Math.min(10000, Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1)));
        sendJson(res, 200, { ...await defaults(), ...await store.list(page), page, canPurchase: can(user, 'fulfillment.shipping', 'labels') }); return true;
      }
      if (req.method === 'POST' && url.pathname === '/api/shipping-labels/rates') {
        sendJson(res, 200, await service.quote(user, await parseBody(req))); return true;
      }
      if (req.method === 'POST' && url.pathname === '/api/shipping-labels/purchase') {
        sendJson(res, 200, { label: await service.buy(user, await parseBody(req)) }); return true;
      }
      const match = url.pathname.match(/^\/api\/shipping-labels\/([\da-f-]{36})\/(file|recover)$/i);
      if (match && req.method === 'POST' && match[2] === 'recover') {
        sendJson(res, 200, { label: await service.recover(match[1]) }); return true;
      }
      if (match && req.method === 'GET' && match[2] === 'file') {
        const buffer = await service.file(match[1]);
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': buffer.length, 'Content-Disposition': `${url.searchParams.get('download') === '1' ? 'attachment' : 'inline'}; filename="shipping-label-${match[1]}.pdf"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(buffer); return true;
      }
      sendJson(res, 404, { error: 'Shipping label route not found.' });
    } catch (error) { sendJson(res, error.statusCode || 502, { error: error.message || 'Unable to complete the shipping label request.' }); }
    return true;
  };
}

module.exports = { createStandaloneLabelsHttp, createVeeqoLabelRequest };
