export interface Drawable<TScreen = unknown> {
  draw(screen: TScreen): void;
}
