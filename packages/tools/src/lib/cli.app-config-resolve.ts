import * as fs from 'fs';
import * as path from 'path';
import { resolveAppConfig } from './app-config-resolver.js';

export interface AppConfigResolveCliArgs {
  cwd?: string;
  input?: string;
  expression?: string;
  platform?: string;
  out?: string;
}

export function runAppConfigResolveCommand(args: AppConfigResolveCliArgs, writeStdout: (text: string) => void = text => process.stdout.write(text)): void {
  const cwd = args.cwd ? path.resolve(args.cwd) : process.cwd();
  const result = resolveAppConfig({
    cwd,
    input: args.input,
    expression: args.expression,
    platform: args.platform,
  });
  const output = JSON.stringify(result.config, null, 2) + '\n';
  if (args.out) {
    const outPath = path.isAbsolute(args.out)
      ? path.normalize(args.out)
      : path.resolve(cwd, args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, output, 'utf-8');
    return;
  }
  writeStdout(output);
}
