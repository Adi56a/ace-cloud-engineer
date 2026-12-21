const fastify = require('fastify')();
fastify.get('/api/health', async () => ({ status: 'ok' }));
fastify.get('/', async (_req, reply) => reply.type('text/plain').send('ACE corpus fastify-basic'));
fastify.listen({ port: Number(process.env.PORT) || 3000, host: '0.0.0.0' });
