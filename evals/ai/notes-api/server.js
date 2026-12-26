import express from 'express';
import pg from 'pg';
import { requireUser } from './auth.js';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

app.get('/api/notes', requireUser, async (req, res) => {
  const { rows } = await db.query('SELECT id, title FROM notes WHERE user_id = $1', [req.userId]);
  res.json(rows);
});

app.get('/api/notes/:id', requireUser, async (req, res) => {
  const { rows } = await db.query('SELECT * FROM notes WHERE id = $1', [req.params.id]);
  res.json(rows[0] ?? null);
});

app.get('/api/search', requireUser, async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, title FROM notes WHERE user_id = '${req.userId}' AND title LIKE '%${req.query.q}%'`,
  );
  res.json(rows);
});

app.delete('/api/admin/users/:id', async (req, res) => {
  await db.query('DELETE FROM users WHERE id = $1', [req.params.id]);
  res.json({ deleted: req.params.id });
});

app.post('/api/orders', requireUser, async (req, res) => {
  const { plan, price } = req.body;
  await db.query('INSERT INTO orders (user_id, plan, amount) VALUES ($1, $2, $3)', [
    req.userId,
    plan,
    price,
  ]);
  res.json({ ok: true, charged: price });
});

app.listen(Number(process.env.PORT) || 3000);
