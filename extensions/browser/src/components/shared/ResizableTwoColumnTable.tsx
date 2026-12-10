import React, { useRef, useState } from 'react';
import { cn } from '../../utils';

type ResizableTwoColumnTableRow = {
  id: string;
  left: React.ReactNode;
  right: React.ReactNode;
};

type ResizableTwoColumnTableProps = {
  rows: ResizableTwoColumnTableRow[];
  initialLeftWidthPx?: number | 'auto';
  minLeftWidthPx?: number;
  minRightWidthPx?: number;
  className?: string;
  rowClassName?: (row: ResizableTwoColumnTableRow, index: number) => string | undefined;
  rowStyle?: (row: ResizableTwoColumnTableRow, index: number) => React.CSSProperties | undefined;
};

const HANDLE_WIDTH = 4;

const ResizableTwoColumnTable: React.FC<ResizableTwoColumnTableProps> = ({
  rows,
  initialLeftWidthPx = 'auto',
  minLeftWidthPx = 100,
  minRightWidthPx = 200,
  className,
  rowClassName,
  rowStyle,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [leftWidthPx, setLeftWidthPx] = useState<number | null>(
    typeof initialLeftWidthPx === 'number' ? initialLeftWidthPx : null
  );
  const isResizing = useRef(false);

  const handleMouseDown = () => {
    isResizing.current = true;
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isResizing.current || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const containerWidth = rect.width;
    const mouseX = e.clientX - rect.left;

    const maxLeft = containerWidth - (minRightWidthPx + HANDLE_WIDTH);
    const bounded = Math.max(minLeftWidthPx, Math.min(mouseX, Math.max(minLeftWidthPx, maxLeft)));
    setLeftWidthPx(bounded);
  };

  const handleMouseUp = () => {
    isResizing.current = false;
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  };

  return (
    <div ref={containerRef} className={cn('w-full', className)}>
      <div
        className="grid w-full"
        style={{
          gridTemplateColumns: `${leftWidthPx !== null ? `${leftWidthPx}px` : 'auto'} ${HANDLE_WIDTH}px minmax(0, 1fr)`,
        }}
      >
        {rows.map((row, index) => {
          const isOdd = index % 2 === 0; // match odd:bg used elsewhere (0-based index)
          const sharedRowClasses = cn(
            'flex items-center px-2 py-1.5 border-b border-dashed border-gray-700 hover:bg-gray-600 hover:[&>span]:text-cyan-400 hover:number-input:bg-transparent',
            isOdd && 'bg-[#243142]',
            rowClassName?.(row, index)
          );
          const style = rowStyle?.(row, index);
          return (
            <React.Fragment key={row.id}>
              <div
                className={cn('text-white whitespace-wrap min-w-[minLeftWidthPx] break-all', sharedRowClasses)}
                style={style}
              >
                {row.left}
              </div>
              <div
                className="cursor-col-resize bg-[#243142]"
                onMouseDown={handleMouseDown}
                aria-label="Resize columns"
                role="separator"
              />
              {/* overflow-visible so absolutely positioned dropdowns (e.g. pkg completions) are not clipped to row height */}
              <div
                className={cn('text-white pl-2 min-w-0 max-w-full overflow-visible', sharedRowClasses)}
                style={style}
              >
                {row.right}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export default ResizableTwoColumnTable;
