// hs:exclude-from-platform roku
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

const status = document.getElementById('boot-status-message');
if (status) status.textContent = `Hosanna validation host: ${AppUtils.getPlatform()}`;
