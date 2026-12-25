import { checkKeys } from './spec-keys';

const r = checkKeys();
const problems: string[] = [
  ...r.missingFromData.map((k) => `cited in the spec but missing from tuning.json: ${k}`),
  ...r.neverCited.map((k) => `in tuning.json but cited by no spec rule: ${k}`),
  ...r.nonNumeric.map((k) => `not a finite number: ${k}`),
];
if (problems.length > 0) {
  for (const p of problems) console.error(p);
  console.error(`validate:data FAILED (${problems.length} problems)`);
  process.exit(1);
}
console.log(`validate:data OK: ${r.dataKeys.length} tuning keys, all cited by the spec and all numeric`);
