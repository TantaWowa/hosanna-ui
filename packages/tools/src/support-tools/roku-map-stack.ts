import * as fs from 'fs';
import * as path from 'path';
import { processText } from './roku-stack-resolver.js';

export interface RokuMapStackArgs {
  sourceMapRoot?: string;
  text?: string;
  file?: string;
}

export async function mapRokuStackText(args: RokuMapStackArgs): Promise<string> {
  const sourceMapRoot = args.sourceMapRoot || 'platforms/roku/src';
  const resolvedSourceMapRoot = path.isAbsolute(sourceMapRoot)
    ? sourceMapRoot
    : path.resolve(process.cwd(), sourceMapRoot);

  return processText(args.text || '', resolvedSourceMapRoot);
}

export async function runRokuMapStackCommand(
  args: RokuMapStackArgs,
  writeStdout: (text: string) => void = text => process.stdout.write(text)
): Promise<void> {
  const text = await readInputText(args);
  const output = await mapRokuStackText({ ...args, text });
  writeStdout(output);
  if (output && !output.endsWith('\n')) {
    writeStdout('\n');
  }
}

async function readInputText(args: RokuMapStackArgs): Promise<string> {
  if (args.text != null) return args.text;

  if (args.file) {
    const filePath = path.isAbsolute(args.file) ? args.file : path.resolve(process.cwd(), args.file);
    return fs.readFileSync(filePath, 'utf8');
  }

  if (process.stdin.isTTY) {
    throw new Error('Provide stack text with --text, --file, or piped stdin.');
  }

  return readStdin();
}

function readStdin(): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', reject);
  });
}
