import { type FC, type ReactNode } from 'react';

type GamePageChromeProps = {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
};

const GamePageChrome: FC<GamePageChromeProps> = ({ title, actions, children }) => (
  <div className="h-full min-h-0 flex flex-col overflow-hidden bg-gray-700 text-gray-100">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 bg-gray-700 px-4 py-3 md:px-6 md:py-4 shrink-0">
      <h1 className="text-sm font-semibold text-gray-100">{title}</h1>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
    <div className="min-h-0 flex-1 overflow-auto p-4 md:px-6 md:py-4">{children}</div>
  </div>
);

export default GamePageChrome;
