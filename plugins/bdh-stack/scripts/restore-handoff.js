// Prints the saved handoff once, so a later /clear starts empty.
// A hook: it must never fail. Whatever goes wrong (no folder, a file it cannot read or
// rename), it prints nothing more, says nothing on stderr and exits 0.
const fs = require('fs');
const path = require('path');

process.stdout.on('error', () => {});

try {
  const dir = path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), '.bdh-stack');
  const handoff = path.join(dir, 'handoff.md');
  const text = fs.readFileSync(handoff, 'utf8');
  console.log(`Continue from this handoff, saved before /clear:\n\n${text}`);
  // Kept as handoff.last.md. If it cannot be moved, it stays and shows again next time.
  fs.renameSync(handoff, path.join(dir, 'handoff.last.md'));
} catch {
  // no handoff, or none that can be read or moved
}
process.exitCode = 0;
