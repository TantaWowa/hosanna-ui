#!/usr/bin/env node

import { PERFORMANCE_SCENARIO_DEFINITIONS } from './performance-framework-source.mjs';

console.info('Available performance scenarios:\n');
for (const scenario of PERFORMANCE_SCENARIO_DEFINITIONS) {
  console.info(`  ${scenario.id}`);
  console.info(`    ${scenario.description}`);
}

console.info('\nRun all scenarios:');
console.info('  npm run perf:web');
console.info('  npm run perf:roku -- --device=<ROKU_IP>');
console.info('\nRun a scenario group:');
console.info('  npm run perf:web:horizontal');
console.info('  npm run perf:roku:horizontal -- --device=<ROKU_IP>');
console.info('  npm run perf:web:vertical');
console.info('  npm run perf:roku:vertical -- --device=<ROKU_IP>');
console.info('  npm run perf:web -- --group=vertical-focusable-headers');
console.info('  npm run perf:roku -- --device=<ROKU_IP> --group=vertical-focusable-headers');
console.info('\nRun one scenario:');
console.info('  npm run perf:web -- --scenario=<SCENARIO_ID>');
console.info('  npm run perf:roku -- --device=<ROKU_IP> --scenario=<SCENARIO_ID>');
