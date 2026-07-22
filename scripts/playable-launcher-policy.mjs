export function serverExitAction({ stopped, attempt, maxRestarts }) {
  if (stopped || attempt >= maxRestarts)
    return { restart: false, delayMs: 0 };
  return {
    restart: true,
    delayMs: Math.min(5_000, 750 * 2 ** Math.max(0, attempt)),
  };
}

export function localBrowserUrl(port, requestedPath = "") {
  const path = typeof requestedPath === "string" && requestedPath.startsWith("/")
    ? requestedPath
    : "";
  return `http://127.0.0.1:${port}${path}`;
}
