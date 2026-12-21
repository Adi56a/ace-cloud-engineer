const http = require('node:http');

const port = Number(process.env.PORT) || 3000;
const version = process.env.APP_VERSION || 'dev';

http
  .createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`Hello from an app deployed by ACE (version ${version})\n`);
  })
  .listen(port, () => console.log(`listening on ${port}`));
