import { type FC } from 'react';
import SceneOverflowToggle from './SceneOverflowToggle';
import MouseInspectionToggle from './MouseInspectionToggle';
import InspectComponent from '../DeviceSimulator';
import RemoteControl from '../../features/remout/Remote';
import { cn } from '../../utils';

/** Central control strip in top bar - always visible: scene overflow, mouse highlighting, remote, simulator */
const CentralControlStrip: FC = () => (
  <div
    className={cn(
      'flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-gray-800/60 border border-gray-600'
    )}
  >
    <SceneOverflowToggle variant="toolbar" />
    <MouseInspectionToggle variant="toolbar" />
    <RemoteControl variant="toolbar" />
    <InspectComponent variant="toolbar" />
  </div>
);

export default CentralControlStrip;
