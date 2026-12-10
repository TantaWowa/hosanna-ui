# EPG forced-horizontal-reset regression contract

This deterministic fixture preserves the time-header geometry from the
`EPGCollectionViewRig` sample: 144 half-hour cells, 200 pixels per cell, a
240-pixel channel overlay, and a 1680-pixel viewport.

The hermetic test mounts a real production `HorizontalRow` in a real
`CollectionView`, renders it at `virtualX=4500`, then forces it back to
`virtualX=0` in one frame. It asserts that the active rendered cells and their
positions are recalculated from the destination offset immediately. This is
the behavior required for EPG hour headers to remain visible after switching
back from a previously scrolled tab.

The fixture intentionally does not import or mutate `hosanna-ui-samples`,
matching the other framework-owned CollectionView runtime contracts.
