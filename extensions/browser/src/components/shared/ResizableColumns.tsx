import React, { useRef, useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settings-store';

const ResizableColumns: React.FC<{
  left: React.ReactNode;
  right: React.ReactNode;
}> = ({ left, right }) => {
  const { rightPanelWidth, setRightPanelWidth } = useSettingsStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const [rightWidth, setRightWidth] = useState(rightPanelWidth);
  const isResizing = useRef(false);
  const lastRightWidth = useRef(rightPanelWidth);

  useEffect(() => {
    // Don't reset local state during active resize to avoid conflicts
    if (!isResizing.current) {
      setRightWidth(rightPanelWidth);
      lastRightWidth.current = rightPanelWidth;
    }
  }, [rightPanelWidth]);

  const handleMouseDown = () => {
    isResizing.current = true;
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isResizing.current || !containerRef.current) return;

    const containerOffsetLeft = containerRef.current.getBoundingClientRect().left;
    const mouseX = e.clientX - containerOffsetLeft;
    const newRightWidth = containerRef.current.clientWidth - mouseX;

    const minLeftWidth = 0;
    const minRightWidth = 200;

    if (newRightWidth >= minRightWidth && mouseX >= minLeftWidth) {
      setRightWidth(newRightWidth);
      lastRightWidth.current = newRightWidth;
    }
  };

  const handleMouseUp = () => {
    isResizing.current = false;
    setRightPanelWidth(lastRightWidth.current);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  };

  return (
    <div
      ref={containerRef}
      style={{
        display: 'flex',
        height: '100%',
        width: '100%',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <div style={{ flex: 1, minWidth: 0, background: 'inherit' }}>{left}</div>
      <div
        style={{
          width: 4,
          flexShrink: 0,
          cursor: 'col-resize',
          background: '#243142',
          zIndex: 1,
        }}
        onMouseDown={handleMouseDown}
      />
      <div
        style={{
          width: rightWidth,
          minWidth: 200,
          flexShrink: 1,
          overflow: 'auto',
          background: 'inherit',
        }}
      >
        {right}
      </div>
    </div>
  );
};

export default ResizableColumns;
