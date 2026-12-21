'use client';
import OpenAI from 'openai';
import { fetchProducts } from '../lib/api';

const client = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY, dangerouslyAllowBrowser: true });

export default function Page() {
  return <button onClick={() => client.chat.completions.create({ model: 'gpt', messages: [] })}>Ask</button>;
}
