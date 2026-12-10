import { type FC } from 'react';
import InstancePoolContent from '../components/InstancePoolContent';
import ElementDetails from '../components/ElementDetails';
import ViewStructPoolPropertySheet, {
  shouldUseViewStructPoolPropertySheet,
} from '../components/ViewStructPoolPropertySheet';
import ResizableColumns from '../components/shared/ResizableColumns';
import { useInstancePoolStore } from '../store/instance-pool-store';
import { NavTab } from '../types/store';

const InstancePoolPage: FC = () => {
  const propertySheetKind = useInstancePoolStore((s) => s.propertySheetKind);
  const propertySheetSelectedId = useInstancePoolStore((s) => s.propertySheetSelectedId);
  const propertySheetPoolRow = useInstancePoolStore((s) => s.propertySheetPoolRow);

  const showViewStructSheet =
    propertySheetKind === 'hs' &&
    propertySheetPoolRow != null &&
    shouldUseViewStructPoolPropertySheet(propertySheetPoolRow);

  const rightPanel =
    propertySheetKind && propertySheetSelectedId ? (
      showViewStructSheet && propertySheetPoolRow ? (
        <ViewStructPoolPropertySheet
          key={`pool-struct-${propertySheetPoolRow.key}-${propertySheetSelectedId}`}
          row={propertySheetPoolRow}
        />
      ) : (
        <ElementDetails
          key={`pool-sheet-${propertySheetKind}-${propertySheetSelectedId}`}
          type={propertySheetKind === 'hs' ? NavTab.Hosanna : NavTab.SGNode}
          selectedId={propertySheetSelectedId}
        />
      )
    ) : (
      <div className="h-full min-h-0 flex flex-col items-center justify-center bg-gray-800 text-gray-500 text-sm px-6 text-center border-l border-gray-700">
        Click a row in the list to show Hosanna or SceneGraph properties here. Use the &gt; control on a row to
        open that item in the Hosanna or SG tab.
      </div>
    );

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      <ResizableColumns left={<InstancePoolContent />} right={rightPanel} />
    </div>
  );
};

export default InstancePoolPage;
