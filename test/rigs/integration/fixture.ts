import { createHosannaVitest } from '@tantawowa/hosanna-tools/testing/vitest/fixture';
import config from './hosanna-test.config';

export const { test, expect } = createHosannaVitest(config);
