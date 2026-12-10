import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export enum SystemMessageLevel {
  Info = 'INFO',
  Warn = 'WARN',
  Error = 'ERROR',
}

export interface ISystemMessageManager {
  init(appHolderGroup: ISGNGroup): void;
  addMessage(level: SystemMessageLevel, text: string): void;
}

export interface IDisplayStateChangeCallback {
  (displayText: string, visible: boolean): void;
}

export interface ISystemMessage {
  level: SystemMessageLevel;
  text: string;
}