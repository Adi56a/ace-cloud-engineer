import OpenAI from 'openai';
import { limit } from '../../../lib/limit';

const openai = new OpenAI();

export async function POST(req: Request) {
  await limit(req);
  const { q } = await req.json();
  return Response.json(
    await openai.chat.completions.create({ model: 'gpt-5-mini', max_completion_tokens: 500, messages: [{ role: 'user', content: q }] }),
  );
}
