export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <main>
      Hello from a Next.js app deployed by ACE (version {process.env.APP_VERSION ?? 'dev'})
    </main>
  );
}
