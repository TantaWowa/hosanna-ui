import type { RokuConfig } from '@roku-sdk/rsg-ts/roku-config';
import { batched } from './src/workload';

const config: RokuConfig = {
  app: {
    compat: false,
    entryPoint: 'src/bootstrap.ts',
    manifestEntries: {
      title: batched ? 'Hosanna Batched replay' : 'Hosanna Hermes replay',
      major_version: 1,
      minor_version: 0,
      build_version: 0,
      ui_resolutions: 'fhd',
      rsg_version: '2.0',
      splash_min_time: 0,
    },
  },
};
export default config;
