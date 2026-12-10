"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const path_1 = require("node:path");
const config_1 = require("vitest/config");
exports.default = (0, config_1.defineConfig)({
    test: {
        globals: true,
        environment: 'node',
        include: ['src/**/*.{test,spec}.{ts,tsx}'],
        exclude: [
            'node_modules/**',
            'dist/**',
            'hosanna-ui/**/*.{test,spec}.{ts,tsx}',
            'src/hosanna-*/**/*.{test,spec}.{ts,tsx}',
            '**/*.config.*',
            'out/**',
            'test-files/**',
            'src/test-files/**',
        ],
        fileParallelism: false,
    },
    resolve: {
        alias: {
            vscode: (0, path_1.resolve)(__dirname, './vitest.vscode.mock.ts'),
        },
    },
});
//# sourceMappingURL=vitest.config.js.map