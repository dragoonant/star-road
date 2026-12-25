// Compares the tuning keys cited in the spec with the keys in src/data/tuning.json.
// A cited key is any dotted path in the spec text whose first segment is a top-level tuning key.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

type Json = number | string | boolean | null | Json[] | { [k: string]: Json };

function flatten(node: Json, prefix: string, out: Map<string, Json>): void {
  if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
    for (const [k, v] of Object.entries(node)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.set(prefix, node);
  }
}

export interface KeyReport {
  dataKeys: string[];
  citedKeys: string[];
  missingFromData: string[];
  neverCited: string[];
  nonNumeric: string[];
}

export function checkKeys(): KeyReport {
  const tuning = JSON.parse(readFileSync(join(root, 'src/data/tuning.json'), 'utf8')) as { [k: string]: Json };
  const flat = new Map<string, Json>();
  flatten(tuning, '', flat);
  const tops = Object.keys(tuning);
  const specDir = join(root, 'docs/spec');
  const text = readdirSync(specDir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => readFileSync(join(specDir, f), 'utf8'))
    .join('\n');
  const re = new RegExp(`(?<![A-Za-z0-9_.])(?:${tops.join('|')})(?:\\.[A-Za-z0-9]+)+`, 'g');
  const cited = new Set(text.match(re) ?? []);
  const dataKeys = [...flat.keys()].sort();
  return {
    dataKeys,
    citedKeys: [...cited].sort(),
    missingFromData: [...cited].filter((k) => !flat.has(k)).sort(),
    neverCited: dataKeys.filter((k) => !cited.has(k)),
    nonNumeric: dataKeys.filter((k) => typeof flat.get(k) !== 'number' || !Number.isFinite(flat.get(k) as number)),
  };
}
