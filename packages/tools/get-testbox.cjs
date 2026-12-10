const WebSocket = require('ws');
const ws = new WebSocket('ws://localhost:59153');
ws.on('open', () => {
  ws.send(JSON.stringify({ command: 'GetHsViews', payload: {} }));
});
ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.message) {
    const views = JSON.parse(msg.message);
    const findView = (obj, targetId, path) => {
      if (!obj) return null;
      if (obj.id === targetId) return { _hid: obj._hid, id: obj.id, translation: obj.translation, backgroundColor: obj.backgroundColor, path };
      if (obj.children) {
        for (const child of obj.children) {
          const found = findView(child, targetId, path + '/' + (obj.id || obj._hid));
          if (found) return found;
        }
      }
      return null;
    };
    const testBox = findView(views, 'testBox', '');
    console.log(JSON.stringify(testBox, null, 2));
    ws.close();
    process.exit(0);
  }
});
ws.on('error', (e) => { console.error('WS Error:', e.message); process.exit(1); });
setTimeout(() => { console.log('Timeout'); process.exit(1); }, 5000);
