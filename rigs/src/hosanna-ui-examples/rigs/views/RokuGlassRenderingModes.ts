export type RokuGlassRenderingMode = 'reference' | 'live' | 'safe';

export const ROKU_GLASS_RENDERING_INITIAL_MODE: RokuGlassRenderingMode = 'reference';

export interface RokuGlassRenderingModeDefinition {
  id: RokuGlassRenderingMode;
  buttonLabel: string;
  title: string;
  description: string;
  fragmentStyleKey: string;
}

export const ROKU_GLASS_RENDERING_MODES: readonly RokuGlassRenderingModeDefinition[] = [
  {
    id: 'reference',
    buttonLabel: '1 · Generated reference',
    title: 'GENERATED GLASS REFERENCE',
    description: 'The same Hosanna Tools-generated 9-patch on Roku and its browser emulator.',
    fragmentStyleKey: 'rokuGlassRendering.surface.reference',
  },
  {
    id: 'live',
    buttonLabel: '2 · Live alpha',
    title: 'LIVE TRANSLUCENT TREATMENT',
    description: 'Runtime alpha rectangles over the diagnostic background',
    fragmentStyleKey: 'rokuGlassRendering.surface.live',
  },
  {
    id: 'safe',
    buttonLabel: '3 · Opaque control',
    title: 'OPAQUE CONTROL TREATMENT',
    description: 'Opaque depth bands, crisp borders, and high-contrast content wells',
    fragmentStyleKey: 'rokuGlassRendering.surface.safe',
  },
];

export function getRokuGlassRenderingMode(
  mode: RokuGlassRenderingMode
): RokuGlassRenderingModeDefinition {
  return ROKU_GLASS_RENDERING_MODES.find(definition => definition.id === mode) ??
    ROKU_GLASS_RENDERING_MODES[0];
}
