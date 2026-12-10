import { type ViteDevServer } from 'vite';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'http';

// CORS test server port constant
export const CORS_TEST_PORT = 8080;

export function corsTestServer() {
  let corsServer: Server | null = null;

  return {
    name: 'cors-test-server',
    //eslint-disable-next-line @typescript-eslint/no-unused-vars
    configureServer(server: ViteDevServer) {
      // Start a secondary server on port CORS_TEST_PORT for CORS testing
      corsServer = createServer((req: IncomingMessage, res: ServerResponse) => {
        // IMPORTANT: Do NOT send CORS headers - this should be blocked by browser CORS policy
        // when the CORS extension is disabled, creating a true cross-origin test scenario

        // Handle the CORS test endpoint WITHOUT CORS headers
        if (req.url === '/api/cors-test' && req.method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'application/json'
          });
          res.end(JSON.stringify({
            success: true,
            message: 'CORS test successful - cross-origin request was allowed.',
            timestamp: new Date().toISOString()
          }));
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
        }
      });

      corsServer.listen(CORS_TEST_PORT, '127.0.0.1', () => {
        console.info(`🔍 CORS test server started on http://127.0.0.1:${CORS_TEST_PORT}`);
      });

      corsServer.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`⚠️  CORS test server port ${CORS_TEST_PORT} is already in use. Skipping CORS test server.`);
          console.warn(`   This is usually fine - the server may already be running from another instance.`);
        } else {
          console.error(`❌ CORS test server error:`, err);
        }
      });
    },
    buildEnd() {
      // Close the CORS test server when build ends
      if (corsServer) {
        corsServer.close();
      }
    }
  };
}
