import { Ratelimit } from '@upstash/ratelimit';

export const limit = async (_req: Request) => Ratelimit;
