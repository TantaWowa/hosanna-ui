import http from 'http';

/**
 * Check if an existing command debugger is already running by querying the management API.
 * Returns true if an existing debugger is found and responding.
 */
export function checkExistingDebugger(managementPort: number, host = 'localhost'): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`http://${host}:${managementPort}/connected-apps`, { timeout: 2000 }, (res) => {
      // If we get a response (any status), the debugger is running
      // Any HTTP response (200, 404, 500, etc.) means a server is listening
      resolve(true);
      res.resume(); // Consume response data to free up memory
    });
    req.on('error', () => {
      // Connection failed - no existing debugger
      resolve(false);
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}
