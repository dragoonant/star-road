import { readdirSync, readFileSync } from 'node:fs';
import { checkKeys } from './spec-keys';

// Every tuning key the code reads with tn(state, 'key') must exist in tuning.json.
function codeKeys(): string[] {
  const keys = new Set<string>();
  for (const dir of ['src/engine', 'src/meta', 'src/client', 'src/client/battle', 'src', 'tools']) for (const f of readdirSync(dir)) if (f.endsWith('.ts')) for (const m of readFileSync(dir + '/' + f, 'utf8').matchAll(/\bt(?:n)?\(\s*\w+,\s*'([a-zA-Z]+\.[^']+)'/g)) keys.add(m[1]!);
  return [...keys];
}

const r = checkKeys();
const used = codeKeys();
const problems: string[] = [
  ...used.filter((k) => !r.dataKeys.includes(k)).map((k) => `read by the code but missing from tuning.json: ${k}`),
  ...r.missingFromData.map((k) => `cited in the spec but missing from tuning.json: ${k}`),
  ...r.neverCited.map((k) => `in tuning.json but cited by no spec rule: ${k}`),
  ...r.nonNumeric.map((k) => `not a finite number: ${k}`),
];
if (problems.length > 0) {
  for (const p of problems) console.error(p);
  console.error(`validate:data FAILED (${problems.length} problems)`);
  process.exit(1);
}
console.log(`validate:data OK: ${r.dataKeys.length} tuning keys, all cited by the spec and all numeric; ${used.length} keys read by the code, all present`);
