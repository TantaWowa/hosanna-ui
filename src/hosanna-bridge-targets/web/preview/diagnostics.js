import { errorDetails } from './exceptions.js';

// The 38-frame Roku probe exceeds 150 JS frames with generator helpers.
// Keep room for debug wrappers while bounding the cost of capturing a throw.
export function installDiagnostics() {
  Error.stackTraceLimit = Math.max(Error.stackTraceLimit ?? 0, 256);
  const panel = document.querySelector('#brs-error');

  async function report(error) {
    const { header, frames } = errorDetails(error);
    // Mask complete values before shorter ones, including repeated keys.
    const values = [...new Set(new URLSearchParams(location.search).values())];
    let message = header;
    for (const value of values.sort((a, b) => b.length - a.length)) {
      if (value) message = message.replaceAll(value, '[redacted]');
    }
    message = message.slice(0, 1024);
    const raw = message + '\n' + frames;
    let text = raw;
    try {
      const response = await fetch('./diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Preview': panel.dataset.preview },
        body: JSON.stringify({ message, stack: frames.slice(0, 16384) }),
        referrerPolicy: 'no-referrer',
      });
      if (response.ok) text = await response.text();
    } catch {
      // The server can stop while a preview tab is still open.
    }
    panel.querySelector('output').textContent = text;
    panel.querySelector('pre').textContent = raw;
    panel.hidden = false;
    console.error(text);
  }

  // A resumed Task, input handler or observer may run outside start().
  window.addEventListener('error', event => {
    if (!event.error) return;
    event.preventDefault();
    report(event.error);
  });
  window.addEventListener('unhandledrejection', event => {
    event.preventDefault();
    report(event.reason);
  });
  return report;
}
