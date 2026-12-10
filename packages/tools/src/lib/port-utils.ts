import net from 'net';

/**
 * Check if a port is already in use
 * @param port The port number to check
 * @param host The host to check (default: '127.0.0.1')
 * @returns Promise that resolves to true if port is in use, false otherwise
 */
export function checkPortInUse(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.on('error', () => {
      resolve(true);
    });
    server.listen(port, host, () => {
      server.close(() => {
        resolve(false);
      });
    });
  });
}
