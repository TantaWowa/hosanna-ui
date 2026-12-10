import { useElementPropertiesStore } from "../../store/elementProperties-store";

const SGNodeProperties = () => {
  const sgObjDetails = useElementPropertiesStore((state) => state.sgObjDetails);

  if (!sgObjDetails) {
    return null;
  }

  const getTranslation = () => {
    const translation = (sgObjDetails.translation as number[]) || [0, 0];
    return translation;
  };

  const getChildrenCount = () => {
    const children = Array.isArray(sgObjDetails?.children)
      ? sgObjDetails.children
      : [];
    return children.length;
  };

  // Compact properties (type and link moved to header/navigate button)
  return (
    <div className="text-xs text-gray-300 leading-tight font-mono">
      <span className="text-gray-500">Children</span> <span>{getChildrenCount()}</span>
      <span className="text-gray-600 mx-1">·</span>
      <span className="text-gray-500">Pos</span> <span>[{getTranslation().join(",")}]</span>
    </div>
  );
};

export default SGNodeProperties;
