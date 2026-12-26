const express = require('express');
const db = require('./db');

const app = express();
const PORT = 3000;

app.delete('/items/:id', async (req, res) => {
  await db.query('DELETE FROM items WHERE id = ?', [req.params.id]);
  res.sendStatus(204);
});

app.listen(PORT, () => console.log('up'));
