import { type FC } from 'react';
import { useIoCStore } from '../../store/ioc-store';
import { cn } from '../../utils';
import { useLoadingStore } from '../../store/loading-store';
import { sendMessageToServer } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types';
import { useElementPropertiesStore } from '../../store/elementProperties-store';

type IocTreeComponentProps = {};

const IocTreeComponent: FC<IocTreeComponentProps> = () => {
  const setSelectedId = useIoCStore((state) => state.setSelectedId);
  const setIsLoading = useLoadingStore((state) => state.setIsLoading);
  const selectedId = useIoCStore((state) => state.selectedId);
  const list = useIoCStore((state) => state.list);
  const setBreadcrumbs = useElementPropertiesStore((state) => state.setBreadcrumbs);

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setBreadcrumbs([]);
    setIsLoading(true);

    sendMessageToServer(WebSocketMessageEnum.GetIoCDetails, { id, path: '' });
  };

  return (
    <div className="relative min-w-0 box-border pt-0 h-full overflow-y-auto border-r bg-gray-700 border-gray-800">
      <div className="sticky top-0 pb-1 px-4 pt-3 md:px-6 md:pt-4 md:pb-3 border-b border-gray-700 shadow-md w-full bg-gray-700 py-3 md:py-4">
        <p className="text-sm text-gray-300">Click on an item to view its properties</p>
      </div>

      <div className="px-4 pt-3 md:px-6 md:pt-4 md:pb-3">
        <div className="flex-1 overflow-y-auto">
          {list && list.length > 0 ? (
            <div className="space-y-1 pr-1">
              {list.map((item, index) => (
          <div
            key={item.id}
            className={cn(
              'group flex items-center px-4 py-3 rounded-lg cursor-pointer transition-all duration-200 border',
              item.id === selectedId
                ? 'bg-gradient-to-r from-cyan-600/20 to-blue-600/20 border-cyan-500/50 shadow-lg shadow-cyan-500/10'
                : 'bg-gray-800/50 border-gray-700/50 hover:bg-gray-700/70 hover:border-gray-600/70 hover:shadow-md'
            )}
            onClick={() => handleSelect(item.id)}
          >
            {/* Icon/Indicator */}
            <div className={cn(
              'flex-shrink-0 w-8 h-8 rounded-md flex items-center justify-center mr-3 transition-colors',
              item.id === selectedId
                ? 'bg-cyan-500/20 text-cyan-400'
                : 'bg-gray-700/50 text-gray-400 group-hover:bg-gray-600/50 group-hover:text-gray-300'
            )}>
              <div className="w-2 h-2 rounded-full bg-current"></div>
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className={cn(
                'font-medium text-sm truncate transition-colors',
                item.id === selectedId ? 'text-cyan-300' : 'text-gray-200 group-hover:text-white'
              )}>
                {item.id}
              </div>
              <div className="text-xs text-gray-400 mt-0.5">
                IoC Service #{index + 1}
              </div>
            </div>

          </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12">
              <div className="text-gray-500 mb-4">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gray-700/30 flex items-center justify-center">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-8 h-8 text-gray-400"
                  >
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                    <polyline points="7.5,4.27 7.5,9.09" />
                    <polyline points="16.5,4.27 16.5,9.09" />
                    <polyline points="12,2.09 12,6.91" />
                    <polyline points="12,13.91 12,17.73" />
                    <polyline points="7.5,13.91 7.5,18.73" />
                    <polyline points="16.5,13.91 16.5,18.73" />
                  </svg>
                </div>
              </div>
              <h3 className="text-lg font-medium text-gray-300 mb-2">IoC Container is Empty</h3>
              <p className="text-sm text-gray-400 max-w-xs mx-auto">
                No IoC services are currently registered in the container.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default IocTreeComponent;
