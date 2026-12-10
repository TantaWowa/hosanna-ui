const fs = require('fs');
const path = require('path');

function formatLocalISO(date) {
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const tzo = -date.getTimezoneOffset();
  const sign = tzo >= 0 ? '+' : '-';
  const hh = pad(tzo / 60);
  const mm = pad(tzo % 60);
  return (
    date.getFullYear() +
    '-' + pad(date.getMonth() + 1) +
    '-' + pad(date.getDate()) +
    'T' + pad(date.getHours()) +
    ':' + pad(date.getMinutes()) +
    ':' + pad(date.getSeconds()) +
    sign + hh + ':' + mm
  );
}

const now = new Date();
let gitHash = 'unknown';
try {
  gitHash = require('child_process').execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
} catch {
  // Not in a git repo or git unavailable
}

const buildInfo = {
  // Local time of build machine with offset, e.g. 2025-09-19T12:34:56+01:00
  buildDate: formatLocalISO(now),
  // Preserve UTC ISO for reference
  buildDateISO: now.toISOString(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  gitHash
};

const outputPath = path.resolve(__dirname, '../dist/build-info.json');
fs.writeFileSync(outputPath, JSON.stringify(buildInfo, null, 2));
console.log(`Build info written to ${outputPath}`);
