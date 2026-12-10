import { ShapePatchRequest } from '../lib/shapes/ShapeTypes';

export interface ImageGeneratorEnsureShapePatchesArgs {
  requests: ShapePatchRequest[];
}

export interface ImageGeneratorGenerateShapePatchArgs {
  request: ShapePatchRequest;
}

export interface ImageGeneratorShapePatchResult {
  uri: string;
  cacheKey: string;
  cacheHit: boolean;
  generated: boolean;
  success: boolean;
  error?: string;
}

export interface ImageGeneratorEnsureShapePatchesResult {
  requests: ImageGeneratorShapePatchResult[];
}

export interface ImageGeneratorCompileShapesArgs {
  requests: Record<string, ShapePatchRequest>;
}

export interface ImageGeneratorCompileShapesResult {
  results: Record<string, ImageGeneratorShapePatchResult>;
}
