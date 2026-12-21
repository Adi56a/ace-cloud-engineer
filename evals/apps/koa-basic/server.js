const Koa = require('koa');
const app = new Koa();
app.use((ctx) => {
  if (ctx.path === '/healthz') ctx.body = { status: 'ok' };
  else ctx.body = 'ACE corpus koa-basic';
});
app.listen(Number(process.env.PORT) || 3000);
