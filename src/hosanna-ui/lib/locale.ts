/** Physical reading direction resolved for a locale. */
export enum ReadingDirection {
  LeftToRight = 'ltr',
  RightToLeft = 'rtl',
}

/** Logical horizontal values resolved by AppConfig during style resolution. */
export enum LogicalHorizontalAlignment {
  Start = 'start',
  End = 'end',
}

export interface LocaleSettings {
  readingDirection?: ReadingDirection;
}

export interface LocaleChangeEvent {
  locale: string;
  previousLocale: string;
  readingDirection: ReadingDirection;
}

export type LocaleChangeHandler = (event: LocaleChangeEvent) => void;
