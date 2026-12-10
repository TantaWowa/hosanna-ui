# Pooled custom-view focus contract

This human-maintained contract reproduces the focus lifecycle used when a
screen replaces a loading `CustomViewRow` with loaded content of the same
custom-view type.

The executable fixture uses the production `CollectionViewView`,
`CollectionViewDataSource.replaceAllRows()`, `CustomViewRow`, `BaseView`
release path, `FocusManager`, and `InstancePool`. The loading view owns one
initially focused action. The replacement reuses the same pooled custom-view
instance and renders two actions; the first is initial focus and Right moves to
the second.

The test protects these externally meaningful invariants:

- focus leaves the loading subtree before that subtree is released;
- the same custom-view instance is acquired after replacement;
- global focus resolves to the live first loaded action in the replacement
  hierarchy;
- focused and normal action presentation follow the real focus state;
- Right moves focus and presentation to the second loaded action;
- reapplying CollectionView focus keeps that already-focused descendant instead
  of resetting the custom row to its initial action.

Run it without snapshot or baseline update mode:

```sh
npm run test:collection-view-contracts:runtime -- pooled-custom-view-focus-rig
```
