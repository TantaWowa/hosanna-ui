// Only BrightScript preview uses this handler. A generator call can add four
// JavaScript frames, so V8's usual limit of ten loses even a short call chain.
export function installDiagnostics() {
  Error.stackTraceLimit = Math.max(Error.stackTraceLimit ?? 0, 100);
  const panel = document.querySelector('#brs-error');

  async function report(error) {
    const header = error instanceof Error || typeof error === 'string' ? String(error) : 'Unhandled preview exception';
    const stack = error?.stack;
    // The message can itself contain newlines that look like stack frames.
    const frames = typeof stack === 'string' && stack.startsWith(header + '\n') ? stack.slice(header.length + 1) : '';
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
      const response = await fetch('/diagnostics', {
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
