import { getUser } from '../../../lib/user';
import { prisma } from '../../../lib/db';

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return new Response('Unauthorized', { status: 401 });
  return Response.json(await prisma.note.create({ data: { text: (await req.json()).text } }));
}
