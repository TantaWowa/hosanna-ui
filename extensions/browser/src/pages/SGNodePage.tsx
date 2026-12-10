import { type FC } from 'react';
import ElementDetails from '../components/ElementDetails';
import { useSGNodeStore } from '../store/sgnode-store';
import { NavTab } from '../types/store';
import ResizableColumns from '../components/shared/ResizableColumns';
import SGTreeComponent from '../features/SGPanel/SGTreeComponent';

type SGNodePageProps = {};

const SGNodePage: FC<SGNodePageProps> = () => {
  const selectedId = useSGNodeStore((state) => state.selectedId);
  const selectedHid = useSGNodeStore((state) => state.selectedHid);
  const selectedElement = useSGNodeStore((state) => state.selectedElement);
  const effectiveSelectedId = selectedHid ?? selectedId;

  return (
    <div className="flex flex-row w-full h-full min-w-0 min-h-0">
      <ResizableColumns
        left={<SGTreeComponent />}
        right={<ElementDetails type={NavTab.SGNode} selectedId={effectiveSelectedId} element={selectedElement} />}
      />
    </div>
  );
};

export default SGNodePage;
