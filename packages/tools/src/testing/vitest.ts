// Vitest global setup runs outside a test worker and must not import `vitest`.
// Worker fixtures and matchers live in the sibling `vitest/fixture` export.
export { createHosannaGlobalSetup } from './global-setup.js';
