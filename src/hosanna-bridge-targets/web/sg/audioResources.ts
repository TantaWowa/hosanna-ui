// Detached media nodes can outlive their parent. Keep only active players
// alive until the session closes, including a start waiting on a microtask.
interface AudioSession {
  active: Set<{ unmount(): void }>;
  closed: boolean;
}

const sessions = new WeakMap<object, AudioSession>();

export function audioSession(owner: object): AudioSession {
  let session = sessions.get(owner);
  if (!session) sessions.set(owner, (session = { active: new Set(), closed: false }));
  return session;
}

export function closeAudio(owner: object): void {
  const session = sessions.get(owner);
  if (!session) return;
  session.closed = true;
  for (const player of session.active) player.unmount();
  sessions.delete(owner);
}
