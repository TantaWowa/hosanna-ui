import {
  ParsedRiveFile,
  RiveArtboard,
  RiveFileAsset,
  RiveLinearAnimation,
} from './RiveFileParser';
import type { RiveCompatibilityReport } from './RiveCompatibility';

export type RiveLoopMode = 'once' | 'loop' | 'ping-pong';

export interface PreparedRiveFile {
  filePath: string;
  cacheDirectory: string;
  file: ParsedRiveFile;
  artboard: RiveArtboard;
  compatibility: RiveCompatibilityReport;
  assetPaths: Record<string, string>;
  fromCache: boolean;
}

export interface EnsureRiveFileArgs {
  fileId: string;
  filePath?: string;
  fileUrl?: string;
  fileName?: string;
  version?: string;
  artboardName?: string;
  headers?: Record<string, string>;
  externalAssetUrls?: Record<string, string>;
  forceDownload?: boolean;
}

export interface RiveResolvedAsset {
  asset: RiveFileAsset;
  key: string;
  path?: string;
}

export interface RiveAnimationSelection {
  artboard: RiveArtboard;
  animation: RiveLinearAnimation;
}
