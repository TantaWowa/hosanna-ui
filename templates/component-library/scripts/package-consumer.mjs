import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import AdmZip from 'adm-zip';

const address = process.argv[2];
if (!address || !/^https?:\/\//.test(address)) {
  console.error('Usage: npm run package:consumer -- http://<computer-LAN-IP>:8061/starter-components.zip');
  process.exit(1);
}
const url = new URL(address);
if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
  throw new Error("Use this computer's LAN IP or hostname reachable from the Roku.");
}
const zip = new AdmZip();
zip.addLocalFolder(resolve('consumer'));
zip.addLocalFile(resolve('LICENSE-HOSANNA-STARTER.txt'), 'assets/licenses/hosanna-starter', 'LICENSE.txt');
const source = readFileSync('consumer/components/MainScene.brs', 'utf8').replace('__LIBRARY_URL__', url.href.replaceAll('"', '%22'));
zip.updateFile('components/MainScene.brs', Buffer.from(source));
mkdirSync('dist', { recursive: true });
zip.writeZip('dist/consumer.zip');
console.log('Built dist/consumer.zip. Sideload it on your Roku to check the hosted library.');
