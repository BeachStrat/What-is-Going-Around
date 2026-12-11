const express = require('express');
const path = require('path');
const http = require('http');

const app = express();
const PORT = process.env.FRONTEND_PORT || 5000;
const API_PORT = parseInt(process.env.API_PORT || '8000', 10);

app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'ALLOWALL');
  next();
});

function proxyRequest(req, res) {
  const target = '/api' + req.url;
  const headers = { ...req.headers };
  delete headers['host'];
  headers['host'] = `127.0.0.1:${API_PORT}`;

  const options = {
    hostname: '::1',
    port: API_PORT,
    path: target,
    method: req.method,
    headers,
    family: 6
  };

  const proxy = http.request(options, (apiRes) => {
    res.statusCode = apiRes.statusCode;
    const skipHeaders = new Set(['transfer-encoding', 'connection', 'keep-alive']);
    Object.entries(apiRes.headers).forEach(([k, v]) => {
      if (!skipHeaders.has(k.toLowerCase())) res.setHeader(k, v);
    });
    apiRes.pipe(res, { end: true });
  });

  proxy.on('error', (err) => {
    console.error('Proxy error:', err.message);
    if (!res.headersSent) {
      res.status(502).json({ error: 'API unavailable', detail: err.message });
    }
  });

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    req.pipe(proxy, { end: true });
  } else {
    proxy.end();
  }
}

app.use('/api-proxy', proxyRequest);

app.use(express.static(path.join(__dirname, 'public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Frontend server running on http://0.0.0.0:${PORT}`);
  console.log(`Proxying /api-proxy -> http://127.0.0.1:${API_PORT}/api`);
});
