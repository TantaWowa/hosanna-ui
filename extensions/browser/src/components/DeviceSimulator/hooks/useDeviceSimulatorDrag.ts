import { useCallback, useEffect } from "react";
import { useSettingsStore } from "../../../store/settings-store";
import { MODAL_SCALE, DEFAULT_SIMULATOR_POSITION } from "../constants";
import { getInitialSimulatorPosition } from "../utils/getSimulatorPosition";

export function useDeviceSimulatorDrag(
  panelRef: React.RefObject<HTMLDivElement | null>,
  handleRef: React.RefObject<HTMLDivElement | null>,
  isModalOpen: boolean
) {
  const deviceSimulatorPosition = useSettingsStore(
    (s) => s.deviceSimulatorPosition
  );
  const setDeviceSimulatorPosition = useSettingsStore(
    (s) => s.setDeviceSimulatorPosition
  );

  const getInitialPosition = useCallback(() => {
    return getInitialSimulatorPosition(deviceSimulatorPosition, MODAL_SCALE.XS);
  }, [deviceSimulatorPosition]);

  const savePosition = useCallback(() => {
    if (panelRef.current) {
      const rect = panelRef.current.getBoundingClientRect();
      setDeviceSimulatorPosition({
        left: rect.left,
        top: rect.top,
      });
    }
  }, [panelRef, setDeviceSimulatorPosition]);

  const resetPosition = useCallback(() => {
    if (panelRef.current) {
      const initialPos = getInitialSimulatorPosition(
        DEFAULT_SIMULATOR_POSITION, 
        MODAL_SCALE.XS
      );

      panelRef.current.style.left = `${initialPos.left}px`;
      panelRef.current.style.top = `${initialPos.top}px`;

      setDeviceSimulatorPosition(DEFAULT_SIMULATOR_POSITION);
    }
  }, [panelRef, setDeviceSimulatorPosition]);

  // Custom drag logic without restrictions
  useEffect(() => {
    const panel = panelRef.current;
    const handle = handleRef.current;
    if (!panel || !handle) return;

    let startX = 0;
    let startY = 0;
    let initialLeft = 0;
    let initialTop = 0;
    let isDragging = false;

    const initialPos = getInitialPosition();
    panel.style.position = "fixed";
    panel.style.left = `${initialPos.left}px`;
    panel.style.top = `${initialPos.top}px`;
    panel.style.zIndex = "10";

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;

      const clickedTarget = e.target as HTMLElement;
      if (clickedTarget.closest("button, input, select")) return;

      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;

      const rect = panel.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;

      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";

      e.preventDefault();
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      const newLeft = initialLeft + dx;
      const newTop = initialTop + dy;

      requestAnimationFrame(() => {
        panel.style.left = `${newLeft}px`;
        panel.style.top = `${newTop}px`;
      });

      e.preventDefault();
    };

    const handleMouseUp = () => {
      if (isDragging) {
        savePosition();
      }
      isDragging = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    handle.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      handle.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
   
  }, [isModalOpen, getInitialPosition, savePosition, panelRef, handleRef]);

  return { savePosition, resetPosition };
}
