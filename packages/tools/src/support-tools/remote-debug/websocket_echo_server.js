// eslint-disable-next-line @typescript-eslint/no-require-imports, no-undef
const WebSocket = require('ws');

const rokuPort = 59152;
const browserPort = 59153;

let rokuClient = null;
let browserClient = null;

const rokuServer = new WebSocket.Server({ port: rokuPort });
const browserServer = new WebSocket.Server({ port: browserPort });
// eslint-disable-next-line no-undef
console.log(`WebSocket proxy running. Roku: ws://localhost:${rokuPort}, Browser: ws://localhost:${browserPort}`);

rokuServer.on('connection', (ws) => {
    // eslint-disable-next-line no-undef
    console.log('Roku connected');
    rokuClient = ws;

    ws.on('message', (message) => {
        // eslint-disable-next-line no-undef
        console.log(`Roku -> Browser: ${message}`);
        if (browserClient && browserClient.readyState === WebSocket.OPEN) {
            browserClient.send(message);
        }
    });

    ws.on('close', () => {
        // eslint-disable-next-line no-undef
        console.log('Roku disconnected');
        rokuClient = null;
    });
});

browserServer.on('connection', (ws) => {
    // eslint-disable-next-line no-undef
    console.log('Browser connected');
    browserClient = ws;

    ws.on('message', (message) => {
        // eslint-disable-next-line no-undef
        console.log(`Browser -> Roku: ${message}`);
        if (rokuClient && rokuClient.readyState === WebSocket.OPEN) {
            rokuClient.send(message);
        }
    });

    ws.on('close', () => {
        // eslint-disable-next-line no-undef
        console.log('Browser disconnected');
        browserClient = null;
    });
});
