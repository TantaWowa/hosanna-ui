import type { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { GameUiStyleResolver, GameUiStyleableProps } from './StyleResolver';

export interface GameUiContext {
  styles: GameUiStyleResolver;
}

export interface GameUiBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GameUiNodeProps extends GameUiStyleableProps {
  id?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  visible?: boolean;
  disabled?: boolean;
}

export abstract class GameUiNode<TProps extends GameUiNodeProps = GameUiNodeProps> {
  id?: string;
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  visible = true;
  disabled = false;
  parent?: GameUiNode;
  protected resolved: Record<string, unknown> = {};

  constructor(readonly props: TProps, protected readonly context: GameUiContext) {
    this.applyResolvedProps();
  }

  get canFocus(): boolean {
    return false;
  }

  get bounds(): GameUiBounds {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }

  applyResolvedProps(): void {
    this.resolved = this.context.styles.resolve(this.props);
    this.id = this.read<string | undefined>('id', undefined);
    this.x = this.readNumber('x', this.props.x ?? 0);
    this.y = this.readNumber('y', this.props.y ?? 0);
    this.width = this.readNumber('width', this.props.width ?? 0);
    this.height = this.readNumber('height', this.props.height ?? 0);
    this.visible = this.read('visible', this.props.visible ?? true) !== false;
    this.disabled = this.read('disabled', this.props.disabled ?? false) === true;
  }

  measure(): GameUiBounds {
    return this.bounds;
  }

  layout(x = this.x, y = this.y): void {
    this.x = x;
    this.y = y;
  }

  abstract draw(screen: GameScreen, isFocused?: boolean): void;

  handleInput(_input: GameInput): boolean {
    return false;
  }

  getFocusableNodes(): GameUiNode[] {
    return this.visible && !this.disabled && this.canFocus ? [this] : [];
  }

  getChildren(): GameUiNode[] {
    return [];
  }

  protected read<T>(key: string, fallback: T): T {
    if (!Object.keys(this.resolved).includes(key)) {
      return fallback;
    }
    const value = this.resolved[key];
    return (value === undefined ? fallback : value) as T;
  }

  protected readNumber(key: string, fallback: number): number {
    const value = this.read<unknown>(key, fallback);
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }

  protected readString(key: string, fallback: string): string {
    const value = this.read<unknown>(key, fallback);
    return typeof value === 'string' ? value : fallback;
  }
}
