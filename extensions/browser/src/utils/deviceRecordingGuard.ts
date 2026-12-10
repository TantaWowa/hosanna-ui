import { WebSocketMessageEnum } from '../types';
import { useCVRecorderStore } from '../store/cv-recorder-store';
import { isSelectedDeviceApp } from './appIdentity';

const HEAVY_INSPECTION_COMMANDS = new Set<WebSocketMessageEnum>([
  WebSocketMessageEnum.GetHsViews,
  WebSocketMessageEnum.GetSGViews,
  WebSocketMessageEnum.GetCollectionView,
  WebSocketMessageEnum.GetCollectionViewDetails,
  WebSocketMessageEnum.GetCollectionViewDetailsByIndex,
  WebSocketMessageEnum.HighlightElementByHid,
  WebSocketMessageEnum.SetHighlightingEnabled,
]);

export function isDeviceCvRecordingActive(): boolean {
  return (
    useCVRecorderStore.getState().state === 'recording' &&
    isSelectedDeviceApp()
  );
}

export function shouldSuppressDuringDeviceCvRecording(command: WebSocketMessageEnum): boolean {
  return isDeviceCvRecordingActive() && HEAVY_INSPECTION_COMMANDS.has(command);
}
