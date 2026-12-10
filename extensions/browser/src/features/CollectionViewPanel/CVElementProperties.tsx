import { useCollectionViewsStore } from "../../store/collectionViews-store";
import { NavTab } from "../../types/store";
import ElementDetails from "../../components/ElementDetails";

const CVElementProperties = () => {
  const selectedElement = useCollectionViewsStore(
    (state) => state.selectedElement
  );

  const renderProperties = () => {
    if (selectedElement === null) {
      // Show default header when nothing is selected
      return (
        <ElementDetails
          type={NavTab.CollectionView}
          selectedId={null}
          element={null}
        />
      );
    }

    return (
      <ElementDetails
        type={NavTab.CollectionView}
        selectedId={selectedElement?._hid ?? null}
        element={selectedElement as Record<string, unknown>}
      />
    );
  };

  return (
    <div className="min-w-[450px] box-border h-full overflow-y-auto bg-gray-800">
      {renderProperties()}
    </div>
  );
};

export default CVElementProperties;
