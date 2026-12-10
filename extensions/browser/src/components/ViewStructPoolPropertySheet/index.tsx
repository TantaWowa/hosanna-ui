import type { FC } from 'react';
import type { IPoolInstanceDebugInfo } from '../../types/websocketResponses';

/**
 * Pooled `ViewStruct` instances are not mounted `BaseView`s — `GetHsViewByHid` cannot resolve them.
 * Use the instance-pool snapshot for inspection instead of the Hosanna property sheet.
 */
export function shouldUseViewStructPoolPropertySheet(row: IPoolInstanceDebugInfo): boolean {
  if (row.isViewStruct === true) return true;
  if (row.className.endsWith('Struct') && row.hasRenderer !== true) return true;
  return false;
}

function formatBool(v: boolean | undefined): string {
  if (v === undefined) return '—';
  return v ? 'yes' : 'no';
}

const Row: FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="grid grid-cols-[minmax(8rem,1fr)_minmax(0,2fr)] gap-x-3 gap-y-1 border-b border-gray-700/80 py-2 text-sm">
    <span className="font-semibold text-gray-400 shrink-0">{label}</span>
    <span className="text-gray-200 break-all min-w-0">{value}</span>
  </div>
);

const ViewStructPoolPropertySheet: FC<{ row: IPoolInstanceDebugInfo }> = ({ row }) => {
  return (
    <div
      className="h-full min-h-0 flex flex-col overflow-y-auto bg-gray-800 border-l border-gray-700"
      data-testid="view-struct-pool-property-sheet"
    >
      <div className="px-4 py-3 border-b border-gray-700 shrink-0">
        <h2 className="text-base font-semibold text-gray-100">Pooled view struct</h2>
        <p className="text-xs text-gray-500 mt-1 leading-snug">
          This object is a recycled <span className="text-gray-400">{row.className}</span>, not a mounted Hosanna
          view. The tree uses <span className="text-gray-400">GetHsViewByHid</span>, which only resolves{' '}
          <span className="text-gray-400">BaseView</span> instances. Details below come from the instance pool
          snapshot.
        </p>
      </div>
      <div className="px-4 py-3 flex-1 min-h-0">
        <Row label="Class" value={row.className} />
        <Row label="Pool key" value={row.key} />
        {row._hid != null && <Row label="_hid" value={row._hid} />}
        {row.id != null && <Row label="id" value={row.id} />}
        {row.viewPhase != null && <Row label="view phase" value={row.viewPhase} />}
        <Row label="has parent" value={formatBool(row.hasParent)} />
        <Row label="has viewOwner" value={formatBool(row.hasViewOwner)} />
        <Row label="has renderer" value={formatBool(row.hasRenderer)} />
        {row.rendererParentId != null && <Row label="renderer parent id" value={row.rendererParentId} />}
        {row.parentHid != null && <Row label="parent _hid" value={row.parentHid} />}
        {row.parentClassName != null && <Row label="parent class" value={row.parentClassName} />}
        {row.parentViewId != null && <Row label="parent view id" value={row.parentViewId} />}
        {row.isDangling && (
          <Row label="dangling" value={row.danglingReason ?? 'yes'} />
        )}
      </div>
    </div>
  );
};

export default ViewStructPoolPropertySheet;
