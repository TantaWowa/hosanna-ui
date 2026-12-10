import { MODAL_SCALE, SERVER_DELAY } from "./constants";

interface SimulatorControlsProps {
  serverDelay: SERVER_DELAY;
  scale: MODAL_SCALE;
  onServerDelayChange: (delay: SERVER_DELAY) => void;
  onScaleChange: (scale: MODAL_SCALE) => void;
}

const selectBase = "bg-transparent text-cyan-200 focus:outline-none cursor-pointer text-xs font-semibold";

export const SimulatorControls = ({
  serverDelay,
  scale,
  onServerDelayChange,
  onScaleChange,
}: SimulatorControlsProps) => {
  return (
    <div className="flex items-center gap-2">
      <select
        name="serverDelay"
        value={serverDelay}
        className={`${selectBase} py-0.5 ${scale === MODAL_SCALE.XXS ? 'w-[60px]' : 'w-[70px]'}`}
        onChange={(e) => onServerDelayChange(Number(e.target.value) as SERVER_DELAY)}
      >
        <option value={SERVER_DELAY.ZERO} className="bg-gray-800">0ms</option>
        <option value={SERVER_DELAY.THREE_HUNDRED} className="bg-gray-800">300ms</option>
        <option value={SERVER_DELAY.FIVE_HUNDRED} className="bg-gray-800">500ms</option>
      </select>
      <select
        name="scale"
        value={scale}
        className={`${selectBase} py-0.5 ${scale === MODAL_SCALE.XXS ? 'w-[65px]' : 'w-[75px]'}`}
        onChange={(e) => onScaleChange(Number(e.target.value) as MODAL_SCALE)}
      >
        <option value={MODAL_SCALE.XXS} className="bg-gray-800">XXS 0.1x</option>
        <option value={MODAL_SCALE.XS} className="bg-gray-800">XS 0.2x</option>
        <option value={MODAL_SCALE.SM} className="bg-gray-800">SM 0.3x</option>
        <option value={MODAL_SCALE.MD} className="bg-gray-800">MD 0.5x</option>
      </select>
    </div>
  );
};
