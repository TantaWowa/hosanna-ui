import { AbstractAsyncHandler, command, commandCategory } from './AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from './AsyncApi';
import {
  FileDeleteDirectoryArgs,
  FileListArgs,
  FilePathArgs,
  FilePathsArgs,
  FileReadArgs,
  FileRenameArgs,
} from '@hs-src/hosanna-ui/lib/files/FileTypes';
import { FileTaskManager } from '@hs-src/hosanna-ui/lib/files/FileTaskManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

@commandCategory('File')
export class FileCommands extends AbstractAsyncHandler {
  private managerInstance?: FileTaskManager;

  @command('ExtractZip')
  extractZip(command: IAsyncCommand<FileRenameArgs>) {
    return this.fileTaskManager().extractZip(command.args ?? { fromPath: '', toPath: '' })
      .then(result => this.completeCommand(command, result));
  }

  @command('Exists')
  exists(command: IAsyncCommand<FilePathArgs>) {
    this.completeCommand(command, this.fileTaskManager().exists(command.args ?? { path: '' }));
  }

  @command('Stat')
  stat(command: IAsyncCommand<FilePathArgs>) {
    this.completeCommand(command, this.fileTaskManager().stat(command.args ?? { path: '' }));
  }

  @command('StatMany')
  statMany(command: IAsyncCommand<FilePathsArgs>) {
    this.completeCommand(command, this.fileTaskManager().statMany(command.args ?? { paths: [] }));
  }

  @command('List')
  list(command: IAsyncCommand<FileListArgs>) {
    this.completeCommand(command, this.fileTaskManager().list(command.args ?? { path: '' }));
  }

  @command('FindRecurse')
  findRecurse(command: IAsyncCommand<FileListArgs>) {
    this.completeCommand(command, this.fileTaskManager().findRecurse(command.args ?? { path: '' }));
  }

  @command('ReadFile')
  readFile(command: IAsyncCommand<FileReadArgs>) {
    this.completeCommand(command, this.fileTaskManager().readFile(command.args ?? { path: '' }));
  }

  @command('GetFileContentBytes')
  getFileContentBytes(command: IAsyncCommand<FileReadArgs>) {
    this.completeCommand(command, this.fileTaskManager().getFileContentBytes(command.args ?? { path: '' }));
  }

  @command('Rename')
  rename(command: IAsyncCommand<FileRenameArgs>) {
    this.completeCommand(command, this.fileTaskManager().rename(command.args ?? { fromPath: '', toPath: '' }));
  }

  @command('DeleteFile')
  deleteFile(command: IAsyncCommand<FilePathArgs>) {
    this.completeCommand(command, this.fileTaskManager().deleteFile(command.args ?? { path: '' }));
  }

  @command('DeleteDirectory')
  deleteDirectory(command: IAsyncCommand<FileDeleteDirectoryArgs>) {
    this.completeCommand(command, this.fileTaskManager().deleteDirectory(command.args ?? { path: '' }));
  }

  @command('ClearDirectory')
  clearDirectory(command: IAsyncCommand<FilePathArgs>) {
    this.completeCommand(command, this.fileTaskManager().clearDirectory(command.args ?? { path: '' }));
  }

  private completeCommand(command: IAsyncCommand<unknown>, data: unknown): void {
    this.complete({
      id: command.id,
      data,
      state: AsyncCommandState.Completed,
    });
  }

  private fileTaskManager(): FileTaskManager {
    if (!this.managerInstance) {
      this.managerInstance = AppUtils.resolveOptional<FileTaskManager>('fileTaskManager') ?? new FileTaskManager();
    }
    return this.managerInstance;
  }
}
