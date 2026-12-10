import { useEffect } from 'react';
import { sendRegistryRequestWhenOpenOrNow } from '../utils/socketUtils';
import { useRegistryStore } from '../store/registry-store';
import { useConnectionStore } from '../store/connection-store';
import ResizableColumns from '../components/shared/ResizableColumns';
import RegistryTreeComponent from '../features/RegistryPanel/RegistryTreeComponent';
import ElementDetails from '../components/ElementDetails';
import { NavTab } from '../types/store';

const RegistryPage = () => {
  const selectedId = useRegistryStore((state) => state.selectedId);
  const proxyConnected = useConnectionStore((state) => state.proxyConnected);

  useEffect(() => {
    if (!proxyConnected) {
      return;
    }
    sendRegistryRequestWhenOpenOrNow();
  }, [proxyConnected]);

  return (
    <div className="flex flex-row w-full h-full min-w-0 min-h-0">
      <ResizableColumns
        left={<RegistryTreeComponent />}
        right={<ElementDetails type={NavTab.Registry} selectedId={selectedId} key={selectedId + NavTab.Registry} />}
      />
    </div>
  );
};

export default RegistryPage;
