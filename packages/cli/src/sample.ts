import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** A small app with typical launch problems, so a first-time user can try ACE safely. */
const FILES: Record<string, string> = {
  'package.json': `${JSON.stringify(
    {
      name: 'sample-app',
      private: true,
      scripts: { start: 'nodemon server.js' },
      dependencies: { express: '^4.19.0' },
    },
    null,
    2,
  )}\n`,
  'server.js': `// Sample app made by ACE. It has problems on purpose: check it, then try the automatic fixes.
const express = require('express');

const app = express();
const PORT = 3000;

app.get('/', async (req, res) => {
  const answer = await fetch(process.env.WEATHER_API_URL);
  res.json(await answer.json());
});

app.listen(PORT);
`,
};

/** Creates the sample once; an existing one is kept with the changes made to it. */
export async function createSample(dataDir: string): Promise<string> {
  const dir = join(dataDir, 'sample-app');
  for (const [path, text] of Object.entries(FILES)) {
    const file = join(dir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'EEXIST') throw e;
    });
  }
  return dir;
}
