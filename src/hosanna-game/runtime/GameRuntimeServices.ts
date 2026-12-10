import type { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import type { GameInputAdapterManager } from '../input';
import type { GameReusable, IGameInstancePool } from './GameInstancePool';
import type { IGameNodePool } from './GameNodePool';

export interface GameRuntimeServices {
  inputManager: GameInputAdapterManager;
  timerService?: Pick<TimerService, 'registerTickable' | 'unregisterTickable' | '_tick'>;
  nodePool?: IGameNodePool;
  instancePool?: IGameInstancePool;
}

export interface GameRuntimeWarmupPlan {
  nodes?: Record<string, number>;
  instances?: Array<{
    className: string;
    clazz: new () => GameReusable;
    count: number;
  }>;
}

export function warmGameRuntime(services: Pick<GameRuntimeServices, 'nodePool' | 'instancePool'>, plan: GameRuntimeWarmupPlan): void {
  if (services.nodePool && plan.nodes) {
    for (const componentType in plan.nodes) {
      services.nodePool.prepopulate(componentType, plan.nodes[componentType]);
    }
  }
  if (services.instancePool && plan.instances) {
    for (const item of plan.instances) {
      services.instancePool.prepopulate(item.className, item.clazz, item.count);
    }
  }
}
