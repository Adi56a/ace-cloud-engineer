const http = require('node:http');

const port = Number(process.env.PORT) || 8080;
http
  .createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"status":"ok"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ACE corpus node-http-port-8080\n');
  })
  .listen(port, () => console.log(`listening on ${port}`));
