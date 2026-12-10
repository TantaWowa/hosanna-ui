// hs:exclude-from-platform roku

interface ImportMeta {
  glob(
    pattern: string | string[],
    options: {
      as: 'url';
      eager?: false;
    }
  ): Record<string, () => Promise<string>>;
  glob(
    pattern: string | string[],
    options: {
      eager?: boolean;
      import?: string;
      query?: string | Record<string, string | number | boolean>;
    }
  ): Record<string, string>;
  glob<T = Record<string, unknown>>(
    pattern: string | string[],
    options?: {
      eager?: false;
    }
  ): Record<string, () => Promise<T>>;
  glob<T = unknown>(
    pattern: string | string[],
    options: {
      eager: true;
    }
  ): Record<string, T>;
  resolve?(specifier: string): string;
}
