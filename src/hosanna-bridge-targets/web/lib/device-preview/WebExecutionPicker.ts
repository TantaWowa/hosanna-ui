// hs:exclude-from-platform roku
function simulatorSession() {
  if (window.top !== window || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    return undefined;
  }
  return document.querySelector<HTMLMetaElement>('meta[name="hst-simulator"]') ?? undefined;
}

// Frame overrides belong to the simulator tab. Never add them to app arguments.
export function simulatorFrame(params: URLSearchParams, visible?: boolean): boolean | undefined {
  const session = simulatorSession()?.content;
  if (!session) return undefined;
  const key = ['hst-frame', session.slice(0, 8), params.get('device'), params.get('deviceChrome')].join('.');
  try {
    if (visible !== undefined) sessionStorage.setItem(key, String(visible));
    const value = sessionStorage.getItem(key);
    return value === null ? undefined : value === 'true';
  } catch {
    // Restricted storage must not prevent launch or live frame toggling.
    return undefined;
  }
}

/** HST advertises a session only on a supported, local development server. */
export function mountExecutionPicker(
  rail: HTMLElement,
  refresh: () => void,
  restart = (url: string) => window.location.replace(url),
): (() => void) | undefined {
  const session = simulatorSession();
  if (!session?.content) {
    return undefined;
  }
  const hash = session.dataset.build;
  const mode = hash ? 'BrightScript' : 'JavaScript';
  const build = hash ? 'HSC ' + hash.slice(0, 8) : 'Vite dev';
  const group = document.createElement('div');
  group.className = 'hosanna-execution';
  const options = document.createElement('div');
  options.setAttribute('role', 'radiogroup');
  options.setAttribute('aria-label', 'Execution mode');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.title = hash || 'Development server';
  const alternate = document.createElement('span');
  const radios = ['JavaScript', 'BrightScript'].map(name => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'hosanna-execution-mode';
    input.checked = name === mode;
    input.value = name;
    input.setAttribute('aria-label', name);
    label.append(input, name);
    if (input.checked) {
      label.append(status);
    } else {
      label.append(alternate);
    }
    options.append(label);
    return input;
  });
  const selection = () => radios[1].checked ? 'BrightScript' : 'JavaScript';
  const action = document.createElement('button');
  action.type = 'button';
  const panel = document.createElement('div');
  panel.className = 'hosanna-execution-error';
  panel.setAttribute('role', 'alert');
  panel.hidden = true;
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  const error = document.createElement('span');
  panel.append(error, dismiss);
  group.append(options, action, panel);
  rail.prepend(group);

  let pending: AbortController | undefined;
  function render() {
    for (const input of radios) input.disabled = !!pending;
    status.textContent = '● ' + build + (pending && hash ? ' · Building…' : '');
    status.setAttribute('aria-label', mode + ' running, ' + build + (pending ? '. Building BrightScript.' : ''));
    alternate.textContent = hash ? 'Vite dev' : pending ? 'Building…' : 'Build with HSC';
    action.textContent = pending ? 'Cancel' : panel.hidden ? 'Restart' : 'Retry';
    action.title = pending ? 'Cancel build' : 'Restart the app in ' + selection();
    action.setAttribute('aria-label', pending ? action.title : action.textContent + ' in ' + selection());
    refresh();
  }
  function clearError() {
    panel.hidden = true;
    render();
  }
  function cancel() {
    pending?.abort();
    pending = undefined;
  }
  dismiss.onclick = () => {
    clearError();
    radios.find(option => option.checked)?.focus();
  };
  options.onchange = clearError;
  action.onclick = async () => {
    if (pending) {
      cancel();
      render();
      return;
    }
    const target = new URL(location.href);
    if (selection() === 'JavaScript') {
      target.pathname = '/';
      restart(target.href);
      return;
    }
    const request = new AbortController();
    pending = request;
    clearError();
    try {
      const env = target.searchParams.get('env');
      const profile = target.searchParams.get('profile');
      if ((env && env !== 'dev') || (profile && encodeURIComponent(profile) !== session.dataset.profile)) {
        throw Error('Use the environment and profile of the running HST dev session.');
      }
      const response = await fetch('/__hosanna-preview/build', {
        method: 'POST',
        headers: { 'X-HST-Session': session.content },
        signal: request.signal,
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      });
      if (!response.ok) {
        const detail = response.status === 409 || response.status === 422 ? await response.text() : '';
        throw Error(detail || 'Reload the HST development session and try again.');
      }
      const { id } = await response.json();
      if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Missing BrightScript build.');
      if (request.signal.aborted) return;
      target.pathname = '/__hosanna-preview/' + id + '/';
      restart(target.href);
    } catch (reason) {
      if (request.signal.aborted) return;
      pending = undefined;
      const detail = reason instanceof Error ? reason.message : 'Check the HST terminal.';
      error.textContent = 'BrightScript build failed. ' + mode + ' is still running. ' + detail;
      panel.hidden = false;
      render();
    }
  };
  window.addEventListener('pagehide', cancel);
  render();
  return () => {
    window.removeEventListener('pagehide', cancel);
    cancel();
    group.remove();
  };
}
