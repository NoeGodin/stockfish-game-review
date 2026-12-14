// Saved games must keep exactly the same grades, coach sentences and arrows.
// If a rule change is intended, review the listed changes, then run: npm run snapshot:update
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { computeSnapshot, diffSnapshot, expectedPath, snapshotNames } from './snapshots/snapshot.mjs';

for (const name of snapshotNames()) {
  test(`saved game "${name}" is shown exactly as before`, () => {
    const file = expectedPath(name);
    assert.ok(fs.existsSync(file), `${file} missing: run npm run snapshot:update`);
    const changes = diffSnapshot(JSON.parse(fs.readFileSync(file, 'utf8')), computeSnapshot(name));
    assert.equal(changes.length, 0, `La partie "${name}" a changé :\n  ${changes.join('\n  ')}\n`
      + 'Si c’est voulu : npm run snapshot:update');
  });
}
