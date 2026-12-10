import { type FC } from 'react';
import ElementDetails from '../components/ElementDetails';
import { useHosannaStore } from '../store/hosanna-store';
import { useCollectionViewsStore } from '../store/collectionViews-store';
import { NavTab } from '../types/store';
import ResizableColumns from '../components/shared/ResizableColumns';
import HosannaTreeComponent from '../features/HosannaPanel/HosannaTreeComponent';

const HosannaPage: FC = () => {
  const selectedId = useHosannaStore((state) => state.selectedId);
  const cvSelectedElement = useCollectionViewsStore((state) => state.selectedElement);
  // When HS selection matches a CV cell child (e.g. poster/label), pass it so GetHsViewByHid gets fragmentId
  const element =
    selectedId && cvSelectedElement && (cvSelectedElement as { _hid?: string })._hid === selectedId
      ? (cvSelectedElement as Record<string, unknown>)
      : undefined;

  return (
    <div className="flex flex-row w-full h-full min-w-0 min-h-0">
      <ResizableColumns
        left={<HosannaTreeComponent />}
        right={<ElementDetails type={NavTab.Hosanna} selectedId={selectedId} element={element} />}
      />
    </div>
  );
};

export default HosannaPage;
