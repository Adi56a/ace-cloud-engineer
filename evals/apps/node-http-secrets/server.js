const http = require('node:http');

const db = process.env.DATABASE_URL ? 'configured' : 'not configured';
const stripe = process.env.STRIPE_SECRET_KEY ? 'configured' : 'not configured';
http
  .createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"status":"ok"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`ACE corpus node-http-secrets (database ${db}, payments ${stripe})\n`);
  })
  .listen(Number(process.env.PORT) || 3000);
