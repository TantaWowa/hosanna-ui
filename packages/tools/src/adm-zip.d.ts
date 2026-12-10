declare module 'adm-zip' {
  class AdmZip {
    constructor(inputFilePath?: string | Buffer);
    getEntries(): Array<{ entryName: string; header: { time: Date }; getData(): Buffer }>;
    extractAllTo(targetPath: string, overwrite?: boolean): void;
    addFile(entryPath: string, content: Buffer): void;
    addLocalFile(localPath: string, zipPath?: string): void;
    addLocalFolder(localPath: string, zipPath?: string): void;
    toBuffer(): Buffer;
    writeZip(targetFilePath: string, callback?: (error?: Error) => void): void;
  }
  export = AdmZip;
}
