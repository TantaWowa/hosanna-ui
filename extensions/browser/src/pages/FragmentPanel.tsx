import { type FC } from 'react';
import ElementDetails from '../components/ElementDetails';
import FragmentPanelContent from '../components/FragmentPanelContent';
import ResizableColumns from '../components/shared/ResizableColumns';
import { useFragmentStore } from '../store/fragment-store';
import { NavTab } from '../types/store';

const FragmentPanel: FC = () => {
  const propertySheetSelectedHid = useFragmentStore((s) => s.propertySheetSelectedHid);
  const propertySheetElement = useFragmentStore((s) => s.propertySheetElement);

  const rightPanel =
    propertySheetSelectedHid && propertySheetElement ? (
      <ElementDetails
        key={`fragment-sheet-${propertySheetSelectedHid}`}
        type={NavTab.CollectionView}
        selectedId={propertySheetSelectedHid}
        element={propertySheetElement as unknown as Record<string, unknown>}
      />
    ) : (
      <div className="h-full min-h-0 flex flex-col items-center justify-center bg-gray-800 text-gray-500 text-sm px-6 text-center border-l border-gray-700">
        Click a fragment row to show Collection View–style properties here. Use the &gt; control on a row to open that
        fragment in the Collection View tab.
      </div>
    );

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      <ResizableColumns left={<FragmentPanelContent />} right={rightPanel} />
    </div>
  );
};

export default FragmentPanel;
