const http = require('node:http');
const { createHash } = require('node:crypto');

const port = Number(process.env.PORT) || 3000;
const version = process.env.APP_VERSION || 'dev';
const secret = process.env.APP_SECRET || '';

async function visits() {
  if (!process.env.ACE_TABLE) throw Object.assign(new Error('no table'), { name: 'NoTable' });
  const { DynamoDBClient, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');
  const db = new DynamoDBClient({});
  const out = await db.send(
    new UpdateItemCommand({
      TableName: process.env.ACE_TABLE,
      Key: { pk: { S: 'counter' }, sk: { S: 'visits' } },
      UpdateExpression: 'ADD n :one',
      ExpressionAttributeValues: { ':one': { N: '1' } },
      ReturnValues: 'UPDATED_NEW',
    }),
  );
  return Number(out.Attributes.n.N);
}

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
    if (req.url === '/api/visits') {
      // Counts visits in the DynamoDB table ACE created (name in ACE_TABLE): proves the database works.
      visits().then(
        (n) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ visits: n }));
        },
        (err) => {
          res.writeHead(500, { 'content-type': 'text/plain' });
          res.end(`database error: ${err.name}`);
        },
      );
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`Hello from an app deployed by ACE (version ${version})\n`);
  })
  .listen(port, () => console.log(`listening on ${port}`));
