import { access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';

const report = resolve('test-results/latest.html');
await access(report).catch(() => {
  throw new Error(`No Hosanna UI report found at ${report}. Run npm run test:ui first.`);
});

const command = process.platform === 'darwin'
  ? ['open', [report]]
  : process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', report]]
    : ['xdg-open', [report]];

execFile(command[0], command[1], (error) => {
  if (error) {
    console.error(`Could not open ${report}: ${error.message}`);
    process.exitCode = 1;
  }
});
