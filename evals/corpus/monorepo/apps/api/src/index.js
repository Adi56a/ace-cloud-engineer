const fastify = require('fastify')();

fastify.get('/healthz', async () => ({ status: 'ok' }));
fastify.get('/', async () => ({ redis: Boolean(process.env.REDIS_URL) }));
fastify.listen({ port: Number(process.env.PORT ?? 8080), host: '0.0.0.0' });
