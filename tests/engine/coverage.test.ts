import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Rules that belong to a later milestone. Empty since M3.
const DEFERRED: RegExp[] = [/^UIX-\d+$/]; // collection screens: tested with the screens

function testNames(dir: string): string {
  let out = '';
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) out += testNames(join(dir, f.name));
    else if (/\.(test|spec)\.ts$/.test(f.name)) out += readFileSync(join(dir, f.name), 'utf8').split('\n').filter((l) => /^\s*(it|test)\(/.test(l)).join('\n');
  }
  return out;
}

describe('spec coverage', () => {
  it('every rule id in the spec appears in a test name, except rules deferred to a later milestone', () => {
    const spec = readFileSync('docs/spec/10-rules.md', 'utf8') + readFileSync('docs/spec/20-collection.md', 'utf8');
    const ids = [...new Set([...spec.matchAll(/\*\*([A-Z]+-\d+)\*\*/g)].map((m) => m[1]!))];
    expect(ids.length).toBeGreaterThan(100);
    const names = testNames('tests');
    const missing = ids.filter((id) => !DEFERRED.some((d) => d.test(id)) && !new RegExp(`\\b${id}\\b`).test(names));
    expect(missing).toEqual([]);
  });
});
