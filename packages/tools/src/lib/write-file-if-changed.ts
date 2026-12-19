import fs from 'node:fs';
import path from 'node:path';

// Each write to an imported module can trigger a browser reload.
export function writeFileIfChanged(filePath: string, contents: string): boolean {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === contents) {
    return false;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf8');
  return true;
}
