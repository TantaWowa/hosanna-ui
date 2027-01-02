import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountExecutionPicker, simulatorFrame } from './WebExecutionPicker';

const id = '4f080f2c-61cf-418d-b7a8-061f7ea4d340';
const buildPath = '/__hosanna-preview/' + id + '/';
const launch = '?device=rokuhd&case=F%20%2B&env=dev&item=Ab&item=Cd#offer';
const original = location.href;
const fetchMock = vi.fn();
const navigate = vi.fn();
let cleanup: (() => void) | undefined;

function mount(hash = '') {
  document.head.innerHTML = '<meta name="hst-simulator" content="fixture" data-build="' + hash + '">';
  history.replaceState({}, '', (hash ? buildPath : '/') + launch);
  cleanup = mountExecutionPicker(document.body, vi.fn(), navigate);
  const select = (name: string) => document.querySelector<HTMLInputElement>('input[value="' + name + '"]')!.click();
  const action = document.querySelector<HTMLButtonElement>('.hosanna-execution > button')!;
  const error = document.querySelector<HTMLDivElement>('[role="alert"]')!;
  return { select, action, error };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  navigate.mockReset();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  sessionStorage.clear();
  history.replaceState({}, '', original);
});

it('leaves native channels and ordinary pages without switch controls', () => {
  expect(mountExecutionPicker(document.body, vi.fn())).toBeUndefined();
  expect(document.querySelector('[role="radiogroup"]')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('keeps JavaScript active until an explicit, successful build, preserving the raw URL', async () => {
  const { select, action } = mount();
  select('BrightScript');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(action.getAttribute('aria-label')).toBe('Restart in BrightScript');
  fetchMock.mockResolvedValueOnce(Response.json({ id }));
  action.click();
  expect(document.body.textContent).toContain('● Vite dev');
  expect(document.body.textContent).toContain('Building…');
  expect(fetchMock).toHaveBeenCalledWith('/__hosanna-preview/build', {
    method: 'POST', headers: { 'X-HST-Session': 'fixture' },
    referrerPolicy: 'no-referrer', redirect: 'error', signal: expect.any(AbortSignal),
  });
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(location.origin + buildPath + launch));
});

it.each(['env=qa', 'profile=other'])('rejects a different host configuration without switching (%s)', (setting) => {
  const { select, action, error } = mount();
  history.replaceState({}, '', '/?' + setting);
  select('BrightScript');
  action.click();
  expect(error.textContent).toContain('environment and profile');
  expect(navigate).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('restarts in JavaScript directly from the displayed HSC build', () => {
  const { select, action } = mount('abcd1234'.repeat(8));
  expect(document.body.textContent).toContain('● HSC abcd1234');
  select('JavaScript');
  action.click();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledWith(location.origin + '/' + launch);
});

it('renders the HSC failure as text, keeping the old channel available for retry', async () => {
  const { action, error } = mount('abcd1234'.repeat(8));
  fetchMock.mockResolvedValueOnce(new Response('<img src=example> failed', { status: 422 }))
    .mockResolvedValueOnce(Response.json({ id }));
  action.click();
  await vi.waitFor(() => expect(error.hidden).toBe(false));
  expect(error.textContent).toContain('BrightScript is still running. <img src=example> failed');
  expect(error.querySelector('img')).toBeNull();
  expect(navigate).not.toHaveBeenCalled();
  expect(action.getAttribute('aria-label')).toBe('Retry in BrightScript');
  action.click();
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
});

it.each(['cancel', 'pagehide', 'dispose'])('ignores a late build after %s', async (reason) => {
  const { select, action } = mount();
  select('BrightScript');
  let complete!: (value: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => { complete = resolve; }));
  action.click();
  if (reason === 'cancel') action.click();
  if (reason === 'pagehide') window.dispatchEvent(new Event('pagehide'));
  if (reason === 'dispose') cleanup?.();
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  complete(Response.json({ id }));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(navigate).not.toHaveBeenCalled();
});

it('shares frame overrides only in the active tab, preset and HST session', () => {
  mount();
  const params = new URLSearchParams('device=rokuhd');
  expect(simulatorFrame(params)).toBeUndefined();
  simulatorFrame(params, false);
  expect(simulatorFrame(params)).toBe(false);
  expect(simulatorFrame(new URLSearchParams('device=rokufhd'))).toBeUndefined();
  expect(simulatorFrame(new URLSearchParams('device=rokuhd&deviceChrome=on'))).toBeUndefined();
  document.head.querySelector('meta')!.content = 'other';
  expect(simulatorFrame(params)).toBeUndefined();
});
