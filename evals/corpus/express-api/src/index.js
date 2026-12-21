const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors({ origin: true, credentials: true }));

const pool = new Pool({ connectionString: 'postgres://admin:S3cretPassw0rd@db.prod-cluster.internal.net:5432/app' });
const jwtSecret = process.env.JWT_SECRET;

app.get('/users', async (_req, res) => {
  const { rows } = await pool.query('select id from users');
  res.json({ rows, signed: Boolean(jwtSecret) });
});

app.listen(process.env.PORT || 4000);
