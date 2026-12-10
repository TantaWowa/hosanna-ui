import * as path from 'path';
import { ViewIR } from './struct-generator';

export class OutputLocator {
  constructor(
    private config: {
      namespaces: { [key: string]: string };
      out: { runtime: string; types: string };
    }
  ) { }

  getConfig() {
    return this.config;
  }

  getRuntimePath(ir: ViewIR): string {
    const ns = this.getNamespace(ir.sourceAbsPath);
    const rel = this.getRelativePath(ns, ir.sourceAbsPath);
    const dir = path.dirname(rel);
    const base = path.basename(rel);
    return path.join(this.config.out.runtime, dir, `${base}-generated-struct.ts`);
  }

  getTypesPath(ir: ViewIR): string {
    const ns = this.getNamespace(ir.sourceAbsPath);
    const rel = this.getRelativePath(ns, ir.sourceAbsPath);
    const dir = path.dirname(rel);
    const base = path.basename(rel);
    return path.join(this.config.out.types, dir, `${base}-generated-struct.d.ts`);
  }

  getMapPath(ir: ViewIR): string {
    return `${this.getTypesPath(ir)}.map`;
  }

  private getNamespace(filePath: string): string {
    // Use symlink paths, not resolved real paths, so symlinks are preserved
    for (const [ns, root] of Object.entries(this.config.namespaces)) {
      if (filePath.startsWith(path.resolve(root))) return ns;
    }
    throw new Error(`No namespace found for ${filePath}`);
  }

  private getRelativePath(ns: string, filePath: string): string {
    const rel = path.relative(this.config.namespaces.app, filePath).replace(/\.ts$/, '');
    return rel;
  }
}
