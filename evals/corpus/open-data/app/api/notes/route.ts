import { prisma } from '../../../lib/db';

export async function POST(req: Request) {
  const body = await req.json();
  return Response.json(await prisma.note.create({ data: body }));
}
