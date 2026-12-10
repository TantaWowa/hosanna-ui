import * as fs from 'fs';
import * as path from 'path';


// Recursively find all .ts files in the directory
export function findAllTSFiles(dir: string): string[] {
  const results: string[] = [];
  let files: string[];

  try {
    files = fs.readdirSync(dir);
  } catch (err) {
    console.error(`Error reading directory: ${dir}`, err);
    return results;
  }

  files.forEach(file => {
    const filePath = path.join(dir, file);
    // console.info(`looking at ${filePath}`);

    let stat: fs.Stats;

    try {
      stat = fs.lstatSync(filePath);
    } catch (err) {
      console.error(`Error reading file stats: ${filePath}`, err);
      return;
    }

    if (stat.isSymbolicLink()) {
      try {
        const linkString = fs.readlinkSync(filePath);
        const realPath = path.resolve(path.dirname(filePath), linkString);
        let realStat: fs.Stats;

        try {
          realStat = fs.statSync(realPath);
        } catch (err) {
          console.error(`Error reading symlink path ${filePath} which points to path: ${realPath}`, err);
          console.info('continuing...');
          return;
        }

        if (realStat.isDirectory()) {
          results.push(...findAllTSFiles(filePath));
        } else if (filePath.endsWith('.ts') && !filePath.endsWith('.d.ts')) {
          results.push(filePath);
        }
      } catch (err) {
        console.error(`Error reading symlink: ${filePath}`, err);
      };
    } else if (stat.isDirectory()) {
      results.push(...findAllTSFiles(filePath));
    } else if (filePath.endsWith('.ts') && !filePath.endsWith('.d.ts')) {
      results.push(filePath);
    }
  });

  return results;
}
