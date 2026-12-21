import { serve } from '@hono/node-server';
import { Hono } from 'hono';

const app = new Hono();
app.get('/api/health', (c) => c.json({ status: 'ok' }));
app.get('/', (c) => c.text('ACE corpus hono-node'));
serve({ fetch: app.fetch, port: Number(process.env.PORT) || 3000 });
