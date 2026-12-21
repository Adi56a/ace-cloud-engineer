const express = require('express');
const app = express();
const api = express.Router();
api.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api', api);
app.get('/', (_req, res) => res.type('text').send('ACE corpus express-router'));
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`listening on ${port}`));
