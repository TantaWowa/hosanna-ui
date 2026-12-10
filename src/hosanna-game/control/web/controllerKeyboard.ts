export interface Hs2dControllerKeyBinding {
  key: string;
  control: string;
  x?: number;
  y?: number;
}

const DEFAULT_BINDINGS: Hs2dControllerKeyBinding[] = [
  { key: 'ArrowUp', control: 'leftStick', x: 0, y: -1 },
  { key: 'KeyW', control: 'leftStick', x: 0, y: -1 },
  { key: 'ArrowDown', control: 'leftStick', x: 0, y: 1 },
  { key: 'KeyS', control: 'leftStick', x: 0, y: 1 },
  { key: 'ArrowLeft', control: 'leftStick', x: -1, y: 0 },
  { key: 'KeyA', control: 'leftStick', x: -1, y: 0 },
  { key: 'ArrowRight', control: 'leftStick', x: 1, y: 0 },
  { key: 'KeyD', control: 'leftStick', x: 1, y: 0 },
  { key: 'Enter', control: 'a' },
  { key: 'Space', control: 'a' },
  { key: 'Escape', control: 'back' },
  { key: 'Backspace', control: 'back' },
  { key: 'KeyJ', control: 'b' },
  { key: 'KeyK', control: 'x' },
  { key: 'KeyL', control: 'y' },
  { key: 'ShiftLeft', control: 'leftShoulder' },
  { key: 'ShiftRight', control: 'rightShoulder' },
];

export function getDefaultControllerKeyBindings(): Hs2dControllerKeyBinding[] {
  return DEFAULT_BINDINGS.map(binding => ({ ...binding }));
}

export function resolveControllerKeyBinding(keyOrCode: string, bindings: Hs2dControllerKeyBinding[] = DEFAULT_BINDINGS): Hs2dControllerKeyBinding | undefined {
  for (let i = 0; i < bindings.length; i++) {
    const binding = bindings[i];
    if (binding.key === keyOrCode) {
      return { ...binding };
    }
  }
  return undefined;
}

