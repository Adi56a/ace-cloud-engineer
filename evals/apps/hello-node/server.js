const http = require('node:http');
const { createHash } = require('node:crypto');

const port = Number(process.env.PORT) || 3000;
const version = process.env.APP_VERSION || 'dev';
const secret = process.env.APP_SECRET || '';

http
  .createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    if (req.url === '/api/secret-check') {
      // Proves the secret arrived without revealing it: first 12 hex chars of its SHA-256.
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(secret ? createHash('sha256').update(secret).digest('hex').slice(0, 12) : 'missing');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`Hello from an app deployed by ACE (version ${version})\n`);
  })
  .listen(port, () => console.log(`listening on ${port}`));
