import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'nodes', 'LocaFactRender');
const dstDir = path.join(rootDir, 'dist', 'nodes', 'LocaFactRender');

fs.mkdirSync(dstDir, { recursive: true });

for (const file of ['locafact.svg', 'LocaFactRender.node.json']) {
  const from = path.join(srcDir, file);
  const to = path.join(dstDir, file);
  fs.copyFileSync(from, to);
}
