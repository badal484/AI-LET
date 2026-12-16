/**
 * How well each character is "trained": for every situation the engine detects, how many example
 * exchanges the character has in their voice. Situations with none fall back to generic behaviour —
 * the first gaps to fill. No AI calls.
 *
 * Usage: npx tsx scripts/eval/packCoverage.ts [slug ...]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { personaPackFor } from '../../src/modules/conversations/human/personaPacks/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const typesSrc = fs.readFileSync(path.join(here, '../../src/modules/conversations/human/personaPack.types.ts'), 'utf8');
const union = typesSrc.match(/export type Situation =([\s\S]*?)\n(?:export|\n)/)![1]!.replace(/\/\*[\s\S]*?\*\//g, '');
const SITUATIONS = [...union.matchAll(/\|\s*'([a-z_-]+)'/g)].map((m) => m[1]!);
const packDir = path.join(here, '../../src/modules/conversations/human/personaPacks');
const slugs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(packDir).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => f.replace(/\.ts$/, ''));

for (const slug of slugs) {
  const pack = personaPackFor(slug);
  if (!pack) {
    console.log(`${slug}: no pack`);
    continue;
  }
  const count = new Map<string, number>();
  for (const e of pack.examples) for (const t of e.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const missing = SITUATIONS.filter((s) => !count.get(s));
  const thin = SITUATIONS.filter((s) => count.get(s) === 1);
  console.log(`\n## ${slug} — ${pack.examples.length} examples, ${SITUATIONS.length - missing.length}/${SITUATIONS.length} situations covered`);
  console.log(`missing: ${missing.join(', ') || '-'}`);
  console.log(`only one: ${thin.join(', ') || '-'}`);
}
