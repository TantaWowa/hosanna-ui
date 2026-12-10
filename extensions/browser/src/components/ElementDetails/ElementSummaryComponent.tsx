import { useNavStore } from "../../store/nav-store";
import { NavTab } from "../../types/store";
import MappedProperties from "./MappedProperties";
import { useElementPropertiesStore } from "../../store/elementProperties-store";

const ElementSummaryComponent = () => {
  const activeTab = useNavStore((state) => state.activeTab);
  const mappedProperties = useElementPropertiesStore((state) => state.mappedProperties);

  if (activeTab === NavTab.Hosanna || activeTab === NavTab.SGNode) {
    return null;
  }
  if (activeTab === NavTab.CollectionView && mappedProperties && mappedProperties.length > 0) {
    return <MappedProperties />;
  }

  return null;
};

export default ElementSummaryComponent;
