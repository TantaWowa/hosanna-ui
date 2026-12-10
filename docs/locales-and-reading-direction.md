# Locales and reading direction

Hosanna exposes one shared `ReadingDirection` enum for theme resolution and CollectionView layout. `CollectionViewAPI` re-exports it as `CollectionViewReadingDirection` for discoverability; the two names refer to the same type and runtime enum.

## AppConfig locale state

Declare translations and optional direction metadata in the theme:

```ts
appConfig.setConfig({
  translations: {
    en: { navigation: { home: 'Home' } },
    ar: { navigation: { home: 'الرئيسية' } },
  },
  locales: {
    ar: { readingDirection: ReadingDirection.RightToLeft },
  },
});
```

`setLocale(tag)` atomically installs the translation branch, clears resolved-style caches, invalidates fragments created for the previous style/locale revision, and synchronously notifies subscribers after the new locale has committed. Selecting the active tag again is a no-op. Direction metadata takes precedence; otherwise common RTL language prefixes are inferred.

```ts
const subscription = appConfig.subscribeLocaleChanges((event) => {
  collectionView.setState({ readingDirection: event.readingDirection });
});

appConfig.setLocale('ar');
appConfig.unsubscribeLocaleChanges(subscription);
```

`getLocale()` and `getReadingDirection()` provide initial state. There is no polling or per-frame locale work when no subscriber is registered.

## Logical declarative layout values

Resolved styles accept `start` and `end` for `horizontalAlignment`, `horizAlign`, `horizAlignment`, and `horizOrigin`. Declarative `pin` and `fillX` constraint edges also accept `start` and `end`. AppConfig resolves these values to physical left/right edges before compiling the fragment constraint plan, so the renderer and constraint hot paths remain unchanged.

Locale-specific component rearrangement remains explicit application code: subscribe once, then select the appropriate declarative style/layout branch or state. This keeps locale switching observable without adding a second breakpoint expression language to every style lookup.

## CollectionView

Set the collection-level default directly from AppConfig:

```ts
collectionView.setState({
  readingDirection: appConfig.getReadingDirection(),
});
```

Rows inherit this direction unless `settings.readingDirection` overrides it. In RTL horizontal rails and grids:

- item indexes and data order remain logical and stable;
- physical cell positions, pointer hit testing, initial scroll position, focus anchors, and Left/Right navigation are mirrored;
- variable-width rails use their measured physical extent;
- FastForward and Rewind continue to mean logical next and previous page.

The default LTR path uses a cached direction multiplier and the existing layout methods. Locale subscriptions and fragment invalidation only run when the locale actually changes.
