// Global constants defined by Vite build process (web only)
declare const IS_WEB: boolean;
declare const IS_PRODUCTION: boolean;

// CORS test server port constant
export const CORS_TEST_PORT = 8080;

/**
 * Checks CORS functionality in debug mode for web builds only.
 * Shows a warning if CORS is not enabled (e.g., when CORS extension is disabled).
 */
export function checkCorsInDebugMode() {
  // Only run on web builds in debug mode
  if (typeof window === 'undefined') return;
  if (!IS_WEB) return;
  if (IS_PRODUCTION) return;

  // CORS test server is started by the Vite plugin in vite.config.ts
  const testEndpoint = `http://127.0.0.1:${CORS_TEST_PORT}/api/cors-test`;

  console.info('🔍 Testing CORS functionality...');
  console.info('🔍 Making CORS test request to:', testEndpoint);

  fetch(testEndpoint, {
    method: 'GET',
    mode: 'cors',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  })
    .then(response => {
      console.info('🔍 Fetch response received:', {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        url: response.url,
        type: response.type
      });

      // Log response headers
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
      console.info('🔍 Response headers:', headers);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return response.json();
    })
    .then(data => {
      console.info('✅ CORS extension is enabled - cross-origin request succeeded');
      console.info('🔍 Response data:', data);
    })
    .catch(error => {
      console.error('❌ CORS test failed - cross-origin request blocked or network error', error);

      const isLikelyCorsBlock = error instanceof TypeError;

      if (isLikelyCorsBlock) {
        fetch(testEndpoint, {
          method: 'GET',
          mode: 'no-cors',
          cache: 'no-store',
        })
          .then(() => {
            console.warn('⚠️ Browser blocked the request due to CORS policy - enable your CORS helper extension.');
            showCorsWarning();
          })
          .catch(probeError => {
            console.warn('⚠️ Unable to reach the local CORS test server:', probeError);
            console.warn(`⚠️ CORS test server is unreachable - make sure Vite dev server started the helper on port ${CORS_TEST_PORT}.`);
          });
      } else {
        console.warn('⚠️ CORS test failed due to an unexpected error.');
      }
    });
}

/**
 * Shows a visual warning when CORS is not enabled.
 */
function showCorsWarning() {
  const warningDiv = document.createElement('div');
  warningDiv.id = 'cors-warning';
  warningDiv.style.cssText = `
    position: fixed;
    top: 10px;
    right: 10px;
    background: #ff4444;
    color: white;
    padding: 15px 20px;
    border-radius: 8px;
    font-family: Arial, sans-serif;
    font-size: 14px;
    font-weight: bold;
    z-index: 10001;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
    max-width: 400px;
    border: 2px solid #cc0000;
    animation: corsWarningPulse 2s infinite;
  `;

  warningDiv.innerHTML = `
    🚫 CORS EXTENSION DISABLED<br>
    <small style="font-weight: normal;">
      Cross-origin requests are being blocked.<br>
      Enable your CORS browser extension for proper API testing.<br>
      <br>
      Check the browser console for details.
    </small>
  `;

  // Add CSS animation
  const style = document.createElement('style');
  style.textContent = `
    @keyframes corsWarningPulse {
      0% { opacity: 1; }
      50% { opacity: 0.7; }
      100% { opacity: 1; }
    }
  `;
  document.head.appendChild(style);

  // Add close button
  const closeButton = document.createElement('button');
  closeButton.textContent = '×';
  closeButton.style.cssText = `
    position: absolute;
    top: 5px;
    right: 5px;
    background: none;
    border: none;
    color: white;
    font-size: 20px;
    cursor: pointer;
    padding: 0;
    width: 20px;
    height: 20px;
    line-height: 1;
  `;
  closeButton.onclick = () => {
    warningDiv.remove();
    style.remove();
  };

  warningDiv.appendChild(closeButton);
  document.body.appendChild(warningDiv);

  // Auto-hide after 2 seconds
  setTimeout(() => {
    if (warningDiv.parentNode) {
      warningDiv.remove();
      style.remove();
    }
  }, 2000);
}
