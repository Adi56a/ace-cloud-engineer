import { createHmac, timingSafeEqual } from 'node:crypto';

const sign = (id) => createHmac('sha256', process.env.SESSION_SECRET).update(id).digest('hex');

export function requireUser(req, res, next) {
  const [id, mac] = (req.get('x-session') ?? '').split('.');
  const good = id ? sign(id) : '';
  if (!mac || mac.length !== good.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(good))) {
    return res.status(401).json({ error: 'Please sign in' });
  }
  req.userId = id;
  next();
}
