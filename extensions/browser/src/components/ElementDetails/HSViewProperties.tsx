import { useElementPropertiesStore } from "../../store/elementProperties-store";

const HSViewProperties = () => {
  const fullObjDetails = useElementPropertiesStore(
    (state) => state.fullObjDetails
  );


  if (!fullObjDetails) {
    return null;
  }

  const getBoundsInApp = () => {
    const calculatedX = (fullObjDetails.calculatedX as number) || 0;
    const calculatedY = (fullObjDetails.calculatedY as number) || 0;
    const calculatedWidth = (fullObjDetails.calculatedWidth as number) || 0;
    const calculatedHeight = (fullObjDetails.calculatedHeight as number) || 0;
    return [calculatedX, calculatedY, calculatedWidth, calculatedHeight];
  };

  const getBounds = () => {
    const width = (fullObjDetails.width as number) || 0;
    const height = (fullObjDetails.height as number) || 0;
    return [0, 0, width, height];
  };

  const getCalculatedSize = () => {
    const calculatedWidth = (fullObjDetails.calculatedWidth as number) || 0;
    const calculatedHeight = (fullObjDetails.calculatedHeight as number) || 0;
    return [calculatedWidth, calculatedHeight];
  };

  const getSize = () => {
    const width = (fullObjDetails.width as number) || 0;
    const height = (fullObjDetails.height as number) || 0;
    return [width, height];
  };

  const getTranslation = () => {
    const translation = (fullObjDetails.translation as number[]) || [0, 0];
    return translation;
  };

  const getViewPhase = () => {
    const viewPhase = fullObjDetails._viewPhase as number;
    switch (viewPhase) {
      case 0:
        return "Created";
      case 1:
        return "Initializing";
      case 2:
        return "Mounted";
      case 3:
        return "Unmounted";
      default:
        return "Unknown";
    }
  };

  const boundsInApp = getBoundsInApp();
  const bounds = getBounds();
  const size = getSize();
  const calcSize = getCalculatedSize();
  const boundsSame = boundsInApp.join() === bounds.join();
  const sizeStr = size[0] === calcSize[0] && size[1] === calcSize[1]
    ? `${size[0]}×${size[1]}`
    : `${size[0]}×${size[1]}/${calcSize[0]}×${calcSize[1]}`;

  // DevTools-style: inline key:value flow, compact notation (type and SG link moved to header/navigate button)
  return (
    <div className="text-xs text-gray-300 leading-tight font-mono">
      <span className="text-gray-500">Phase</span>{" "}<span className="text-gray-400">{getViewPhase()}</span>
      <span className="text-gray-600 mx-1">·</span>
      {boundsSame ? (
        <><span className="text-gray-500">Rect</span> <span>[{boundsInApp.join(",")}]</span></>
      ) : (
        <><span className="text-gray-500">App</span> <span>[{boundsInApp.join(",")}]</span>
        <span className="text-gray-600 mx-1">·</span>
        <span className="text-gray-500">Local</span> <span>[{bounds.join(",")}]</span></>
      )}
      <span className="text-gray-600 mx-1">·</span>
      <span className="text-gray-500">Size</span> <span>{sizeStr}</span>
      <span className="text-gray-600 mx-1">·</span>
      <span className="text-gray-500">Pos</span> <span>[{getTranslation().join(",")}]</span>
      {(fullObjDetails.focusedChildId != null && String(fullObjDetails.focusedChildId) !== "None") && (
        <><span className="text-gray-600 mx-1">·</span><span className="text-gray-500">Focus</span> <span>{String(fullObjDetails.focusedChildId)}</span></>
      )}
    </div>
  );
};

export default HSViewProperties;
