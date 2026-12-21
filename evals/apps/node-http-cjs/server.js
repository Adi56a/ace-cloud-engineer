const http = require('node:http');

const port = Number(process.env.PORT) || 3000;
http
  .createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"status":"ok"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ACE corpus node-http-cjs\n');
  })
  .listen(port, () => console.log(`listening on ${port}`));
