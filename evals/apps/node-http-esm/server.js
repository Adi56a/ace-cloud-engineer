import http from 'node:http';

const port = Number(process.env.PORT) || 3000;
http
  .createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"status":"ok"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ACE corpus node-http-esm\n');
  })
  .listen(port, () => console.log(`listening on ${port}`));
