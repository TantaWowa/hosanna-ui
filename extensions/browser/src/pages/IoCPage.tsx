import { useEffect, type FC } from 'react';
import { sendMessageToServer, isWebSocketConnected } from '../utils/socketUtils';
import { WebSocketMessageEnum } from '../types';
import IocTreeComponent from '../features/IoC/IocTreeComponent';
import ResizableColumns from '../components/shared/ResizableColumns';
import ElementDetails from '../components/ElementDetails';
import { NavTab } from '../types/store';
import { useIoCStore } from '../store/ioc-store';
import { useElementPropertiesStore } from '../store/elementProperties-store';

type IoCPageProps = {};

const IoCPage: FC<IoCPageProps> = () => {
  const selectedId = useIoCStore((state) => state.selectedId);
  const clearObjDetails = useElementPropertiesStore((state) => state.clearObjDetails);

  useEffect(() => {
    clearObjDetails();
    if (isWebSocketConnected()) {
      sendMessageToServer(WebSocketMessageEnum.GetIOC);
    }
  }, [clearObjDetails]);

  return (
    <div className="flex flex-row w-full h-full">
      <ResizableColumns
        left={<IocTreeComponent />}
        right={<ElementDetails type={NavTab.IoC} selectedId={selectedId} key={selectedId + NavTab.IoC} />}
      />
    </div>
  );
};

export default IoCPage;
