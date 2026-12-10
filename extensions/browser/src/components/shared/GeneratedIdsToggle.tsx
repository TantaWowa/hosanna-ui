import { type FC, type HTMLAttributes } from "react";
import { useSettingsStore } from "../../store/settings-store";
import { cn } from "../../utils";
import Tooltip from "./Tooltip";

interface GeneratedIdsToggleProps extends HTMLAttributes<HTMLButtonElement> {
  className?: string;
}

const GeneratedIdsToggle: FC<GeneratedIdsToggleProps> = ({
  className,
  ...props
}) => {
  const { autoHideGeneratedIds, setAutoHideGeneratedIds } = useSettingsStore();

  const handleToggle = () => {
    setAutoHideGeneratedIds(!autoHideGeneratedIds);
  };

  const buttonText = autoHideGeneratedIds
    ? "Show Generated IDs"
    : "Hide Generated IDs";

  return (
    <Tooltip content={buttonText} className="w-fit" delay={400}>
      <button
        {...props}
        onClick={handleToggle}
        className={cn(
          "flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100",
          className
        )}
      >
        {!autoHideGeneratedIds ? (
          <span className="text-cyan-200 font-semibold text-md tracking-wider mt-0.5 ml-0.5">
            ID
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 mt-0.5 text-cyan-200 font-medium">
            <span className="relative inline-block select-none">
              <span className="relative z-10 text-cyan-200 font-semibold text-md tracking-wider ml-0.5">
                ID
              </span>
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <div
                  className="absolute h-0.5 bg-red-300/60 shadow-md"
                  style={{
                    width: "150%",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%) rotate(45deg)",
                  }}
                />
                <div
                  className="absolute h-2 bg-red-400/30 blur-md"
                  style={{
                    width: "170%",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%) rotate(45deg)",
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-br from-transparent via-black/10 to-transparent rounded-full"></div>
              </div>
            </span>
          </span>
        )}
      </button>
    </Tooltip>
  );
};

export default GeneratedIdsToggle;
