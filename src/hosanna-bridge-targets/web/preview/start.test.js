import { expect, it, vi } from 'vitest';
import { start } from './start.js';

vi.mock('./platform.js', () => ({
  platform: vi.fn(async () => ({ fromData: value => value })),
}));

it('separates Vite build selectors from channel arguments only for generated simulator launches', async () => {
  const original = location.href;
  const received = [];
  const app = {
    bind: () => ({
      *main(args) {
        received.push(args);
      },
    }),
  };
  try {
    history.replaceState({}, '', '/?env=dev&profile=demo&case=Case%20A&device=rokuhd&item=no-spinner');
    await start(app, vi.fn());
    await start(app);
    const args = { case: 'Case A', device: 'rokuhd', item: 'no-spinner' };
    expect(received).toEqual([args, { ...args, env: 'dev', profile: 'demo' }]);
  } finally {
    history.replaceState({}, '', original);
  }
});
