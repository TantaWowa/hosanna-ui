// Runs before test files & before app modules are loaded
if (!('navigator' in globalThis)) {
    Object.defineProperty(globalThis, 'navigator', {
        value: { userAgent: 'node', mediaCapabilities: {} },
        writable: true
    });
}
