export interface GameUiPageDefinition {
  id: string;
  title: string;
}

/** Reusable page state for remote-driven property editors. It owns no domain rules. */
export class GameUiPageDeck {
  private pageIndexValue: number;
  private readonly focusByPage: Record<string, string> = {};

  constructor(readonly pages: readonly GameUiPageDefinition[], initialPage = 0) {
    if (pages.length === 0) throw new Error('GameUiPageDeck needs at least one page.');
    this.pageIndexValue = clampPage(initialPage, pages.length);
  }

  get pageIndex(): number { return this.pageIndexValue; }
  get page(): GameUiPageDefinition { return this.pages[this.pageIndexValue]; }
  get label(): string { return this.page.title + ' · ' + String(this.pageIndexValue + 1) + '/' + String(this.pages.length); }

  select(index: number): boolean {
    const selectedPage = clampPage(index, this.pages.length);
    if (selectedPage === this.pageIndexValue) return false;
    this.pageIndexValue = selectedPage;
    return true;
  }

  next(): boolean { return this.select(this.pageIndexValue + 1); }
  previous(): boolean { return this.select(this.pageIndexValue - 1); }

  rememberFocus(controlId: string | undefined): void {
    if (controlId) this.focusByPage[this.page.id] = controlId;
  }

  rememberedFocus(): string | undefined {
    return this.focusByPage[this.page.id];
  }
}

function clampPage(index: number, count: number): number {
  const rounded = Math.round(index);
  return rounded < 0 ? 0 : (rounded >= count ? count - 1 : rounded);
}
