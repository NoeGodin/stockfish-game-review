// Records what the review shows for every saved game (tests/snapshots/*.input.json).
// Prints what changed compared to the previous record, then overwrites it.
import fs from 'node:fs';
import { computeSnapshot, diffSnapshot, expectedPath, snapshotNames } from '../tests/snapshots/snapshot.mjs';

for (const name of snapshotNames()) {
  const file = expectedPath(name);
  const actual = computeSnapshot(name);
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const changes = diffSnapshot(previous, actual);
  fs.writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
  console.log(`${name}: ${changes.length ? `${changes.length} changement(s)` : 'inchangé'}`);
  changes.forEach((c) => console.log(`  ${c}`));
}
