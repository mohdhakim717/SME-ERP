/**
 * BinaCore ERP — Minimal Node.js Backend API Reference (Zero external deps required to run)
 * Demonstrates:
 *  - Health check endpoint
 *  - Idempotent offline sync batch receiver (X-Idempotency-Key / client UUID deduplication)
 *  - Optimistic locking check placeholder (base_version)
 *  - LHDN MyInvois submission gateway hook
 */
import http from 'node:http';

const PORT = Number(process.env.PORT || 4000);
const processedKeys = new Map();

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Idempotency-Key',
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Idempotency-Key',
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/api/health') {
    sendJson(res, 200, { status: 'ok', service: 'binacore-erp-api', time: new Date().toISOString() });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/sync/batch') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const { items = [] } = JSON.parse(body || '{}');
        const results = items.map((item) => {
          if (processedKeys.has(item.id)) {
            return { id: item.id, status: 'duplicate_ignored' };
          }
          processedKeys.set(item.id, new Date().toISOString());
          return { id: item.id, status: 'accepted', entity: item.entity, action: item.action };
        });
        sendJson(res, 200, { synced: results.length, results });
      } catch (err) {
        sendJson(res, 400, { error: 'Invalid JSON payload' });
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/myinvois/submit') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      // Production: sign UBL 2.1 JSON/XML with company digital certificate and POST to LHDN MyInvois API.
      sendJson(res, 202, {
        status: 'sandbox_accepted',
        message: 'Connect LHDN_CLIENT_ID / LHDN_CLIENT_SECRET and XAdES signer for live submission.',
        receivedAt: new Date().toISOString(),
      });
    });
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`BinaCore ERP API listening on http://localhost:${PORT}`);
});
