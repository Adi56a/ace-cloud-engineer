import OpenAI from 'openai';

const openai = new OpenAI();

export async function POST(req: Request) {
  const { q } = await req.json();
  try {
    const r = await openai.chat.completions.create({ model: 'gpt-5-mini', messages: [{ role: 'user', content: q }] });
    return Response.json(r);
  } catch {}
  return Response.json({});
}
