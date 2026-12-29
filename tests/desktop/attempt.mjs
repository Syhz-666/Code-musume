// WDIO races the spec against a timer. Losing that race does not stop the
// spec, and Mocha's own timeout can start the next beforeEach while WDIO
// is still collecting screenshots. Both steps need exclusive window access.
let active;

export function desktopCase(title, run) {
  return globalThis.it(title, function () {
    if (active) throw Error(`Previous desktop case is still active: ${active.title}`);
    const controller = new AbortController();
    const released = Promise.withResolvers();
    const result = Promise.resolve().then(() => run.call(this));
    // The original promise, including its finally blocks, belongs to this
    // attempt. Return its actual rejection to WDIO, even on a later retry.
    const settled = result.then(
      () => {},
      () => {},
    );
    active = { title, controller, settled, released };
    return result;
  });
}

// Stop issuing new work from a timed-out test. Native cleanup commands
// remain available until its finally block settles.
export function checkAttempt() {
  active?.controller.signal.throwIfAborted();
}

export async function finishAttempt(diagnose) {
  const attempt = active;
  if (!attempt) return diagnose();
  attempt.controller.abort();
  try {
    await attempt.settled;
    await diagnose();
  } finally {
    active = undefined;
    attempt.released.resolve();
  }
}

export async function waitForPreviousAttempt() {
  const previous = active;
  if (!previous) return;
  previous.controller.abort();
  // The existing hook timeout bounds this wait. Never reset a live fixture.
  await previous.released.promise;
}
