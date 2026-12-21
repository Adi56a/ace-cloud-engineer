export const dynamic = 'force-dynamic';

export default function Home() {
  const text = `Hello from a Next.js app deployed by ACE (version ${process.env.APP_VERSION ?? 'dev'})`;
  return <main>{text}</main>;
}
