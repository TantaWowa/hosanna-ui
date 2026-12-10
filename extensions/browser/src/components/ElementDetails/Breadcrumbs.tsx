import type { FC } from "react";
import { useElementPropertiesStore } from "../../store/elementProperties-store";
import { camelCaseToTitleCase } from "../../utils";
import Loader from "../shared/Loader";

type BreadcrumbsProps = {
  headerHeight: number;
  scrollToTop: () => void;
  filter?: string;
  onFilterChange?: (value: string) => void;
};

const Breadcrumbs: FC<BreadcrumbsProps> = ({ headerHeight, scrollToTop, filter = '', onFilterChange }) => {
  const breadcrumbs = useElementPropertiesStore((state) => state.breadcrumbs);
  const setBreadcrumbs = useElementPropertiesStore(
    (state) => state.setBreadcrumbs
  );
  const hasStateAvailable = useElementPropertiesStore((state) => state.hasStateAvailable);
  const loading = useElementPropertiesStore((state) => state.loading);
  const setLoading = useElementPropertiesStore((state) => state.setLoading);

  const handleBreadcrumbClick = (breadcrumb: string) => {
    if (breadcrumb === "All Properties") {
      setBreadcrumbs([]);
      setLoading(false);
      return;
    }

    setBreadcrumbs(
      breadcrumbs.slice(0, breadcrumbs.lastIndexOf(breadcrumb) + 1)
    );
    setLoading(false);
  };

  const renderBreadcrumbs = ["All Properties", ...breadcrumbs].map(
    (breadcrumb, index) => (
      <div key={breadcrumb + index} className="flex items-center">
        {index > 0 && <span className="text-gray-400 pr-2">{">"}</span>}
        {index === breadcrumbs.length ? (
          // Last element (current) - not clickable
          <span className="text-cyan-500 text-md font-bold">
            {camelCaseToTitleCase(breadcrumb)}
          </span>
        ) : (
          <button
            className="text-cyan-500 text-md font-semibold hover:text-cyan-400 underline cursor-pointer"
            onClick={() => handleBreadcrumbClick(breadcrumb)}
          >
            {camelCaseToTitleCase(breadcrumb)}
          </button>
        )}
      </div>
    )
  );

  const isAllPropertiesView = breadcrumbs.length === 0;
  const showStateToggle = hasStateAvailable || !isAllPropertiesView;

  const stateToggleButton = showStateToggle ? (
    <button
      className="flex items-center text-blue-400 hover:text-blue-300 cursor-pointer text-sm font-medium gap-2 px-2 py-1.5 rounded border border-gray-500 hover:border-gray-400 transition-colors"
      onClick={() => {
        setBreadcrumbs(isAllPropertiesView ? ['state'] : []);
        setLoading(false);
        scrollToTop();
      }}
      title={isAllPropertiesView ? 'Switch to State' : 'Switch to All Properties'}
    >
      {isAllPropertiesView ? (
        <>
          {/* State icon - circle/target to indicate state view */}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <circle cx="12" cy="12" r="3" />
            <circle cx="12" cy="12" r="9" />
          </svg>
          <span>State</span>
        </>
      ) : (
        <>
          {/* List icon - indicates all properties view */}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <line x1="3" y1="6" x2="3.01" y2="6" />
            <line x1="3" y1="12" x2="3.01" y2="12" />
            <line x1="3" y1="18" x2="3.01" y2="18" />
          </svg>
          <span>All Properties</span>
        </>
      )}
    </button>
  ) : null;

  return (
    <div
      className="sticky z-5 flex justify-between mt-7 items-center bg-gray-700 border-b border-gray-600 rounded-t-lg px-4 py-4 text-gray-200 shadow-sm gap-4"
      style={{ top: `${headerHeight}px` }}
    >
      <div className="flex flex-wrap gap-2 min-w-0 items-center flex-1">
        {renderBreadcrumbs}
      </div>
      {onFilterChange && (
        <input
          type="text"
          placeholder="Filter properties..."
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
          className="px-3 py-1.5 bg-gray-600 border border-gray-500 rounded text-sm text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 min-w-[140px] max-w-[200px]"
        />
      )}
      <div className="flex items-center gap-3 shrink-0">
        {loading && <Loader className="w-4 h-4 border-2" />}
        {stateToggleButton}
      </div>
    </div>
  );
};

export default Breadcrumbs;
