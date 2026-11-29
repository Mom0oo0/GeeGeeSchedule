/**
 * Regenerates public/data/v1 from the seeded mock generator (npm run data:generate).
 * Every file is validated with the same schemas the app uses before anything is written,
 * so a generator bug can never ship a file the app would reject.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoFiles, serializeJson } from '../src/data/mocks/index.ts';
import { parseManifest, parseTermDataset } from '../src/data/schemas/index.ts';

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data', 'v1');

const files = demoFiles();
const failures: string[] = [];
for (const file of files) {
  const result = file.path === 'manifest.json' ? parseManifest(file.data) : parseTermDataset(file.data);
  if (!result.ok) failures.push(`${file.path}: ${result.error}`);
}
if (failures.length > 0) {
  console.error('Generated data failed validation; nothing was written.');
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}

for (const file of files) {
  const target = join(outDir, file.path);
  const contents = serializeJson(file.data);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents, 'utf8');
  const kb = (Buffer.byteLength(contents, 'utf8') / 1024).toFixed(1);
  const summary =
    'courses' in file.data
      ? `${file.data.courses.length} courses, ${file.data.instructors.length} instructors`
      : `${file.data.terms.length} terms`;
  console.log(`wrote public/data/v1/${file.path} (${kb} KB; ${summary})`);
}
