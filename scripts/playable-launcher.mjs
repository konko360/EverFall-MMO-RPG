import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { platform } from "node:os";
import { join, resolve } from "node:path";
import {
  localBrowserUrl,
  serverExitAction,
} from "./playable-launcher-policy.mjs";

const port = Number(process.env.PLAYABLE_PORT ?? 8080);
const url = localBrowserUrl(port);
const browserUrl = localBrowserUrl(port, process.env.PLAYABLE_BROWSER_PATH);
const dataDir = resolve(process.env.PLAYABLE_DATA_DIR ?? "./data");
const serverEntry = resolve(
  process.env.PLAYABLE_SERVER_ENTRY ?? "dist/bin/playable-server.js",
);
const parsedMaxRestarts = Number.parseInt(
  process.env.PLAYABLE_MAX_RESTARTS ?? "3",
  10,
);
const maxRestarts = Number.isFinite(parsedMaxRestarts)
  ? Math.max(0, parsedMaxRestarts)
  : 3;
const logPath = join(dataDir, "playable-server.log");
const disableBrowser = process.env.PLAYABLE_DISABLE_BROWSER === "1";

await mkdir(dataDir, { recursive: true });
const log = createWriteStream(logPath, { flags: "a" });
let child = null;
let restartTimer = null;
let restartAttempt = 0;
let stopped = false;
let browserOpened = false;

function announce(message) {
  const line = `[${new Date().toISOString()}] [launcher] ${message}`;
  console.log(line);
  log.write(`${line}\n`);
}

function forwardOutput(stream, destination) {
  stream.on("data", (chunk) => {
    destination.write(chunk);
    log.write(chunk);
  });
}

function finish(code) {
  log.end(() => process.exit(code));
}

function launchServer() {
  if (stopped) return;
  const startedAt = Date.now();
  const candidate = spawn(process.execPath, [serverEntry], {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      PLAYABLE_PORT: String(port),
      PLAYABLE_DATA_DIR: dataDir,
    },
  });
  child = candidate;
  announce(
    `World server started (pid ${candidate.pid ?? "unknown"}, attempt ${restartAttempt + 1}).`,
  );
  forwardOutput(candidate.stdout, process.stdout);
  forwardOutput(candidate.stderr, process.stderr);

  void waitForHealth(candidate).then((ready) => {
    if (!ready || stopped || child !== candidate) return;
    if (!browserOpened) {
      browserOpened = true;
      if (!disableBrowser) openBrowser(browserUrl);
    }
    announce(`Everfall is ready at ${url}`);
    console.log(`Diagnostic log: ${logPath}`);
    console.log("Keep this window open while playing. Press Ctrl+C to stop.\n");
  });

  candidate.once("exit", (code, signal) => {
    if (child === candidate) child = null;
    const ranLongEnoughToResetBackoff = Date.now() - startedAt >= 30_000;
    if (ranLongEnoughToResetBackoff) restartAttempt = 0;
    announce(
      `World server exited (code ${code ?? "none"}, signal ${signal ?? "none"}).`,
    );
    const action = serverExitAction({
      stopped,
      attempt: restartAttempt,
      maxRestarts,
    });
    if (!action.restart) {
      if (!stopped)
        announce(
          `Automatic restart limit reached. Review ${logPath} and run 03_PLAY_EVERFALL.cmd again.`,
        );
      finish(stopped ? 0 : (code ?? 1));
      return;
    }
    restartAttempt += 1;
    announce(
      `Restarting the world server in ${action.delayMs} ms (${restartAttempt}/${maxRestarts}).`,
    );
    restartTimer = setTimeout(() => {
      restartTimer = null;
      launchServer();
    }, action.delayMs);
  });
}

async function waitForHealth(candidate) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (stopped || child !== candidate || candidate.exitCode !== null)
      return false;
    try {
      const response = await fetch(`${url}/health`, { cache: "no-store" });
      if (response.ok && child === candidate && candidate.exitCode === null)
        return true;
    } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  announce("World server health check timed out; waiting for its exit output.");
  return false;
}

function stop(signal = "SIGTERM") {
  if (stopped) return;
  stopped = true;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  if (child) child.kill(signal);
  else finish(0);
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
launchServer();

function openBrowser(target) {
  if (platform() === "win32")
    spawn("cmd", ["/c", "start", "", target], {
      detached: true,
      stdio: "ignore",
    }).unref();
  else if (platform() === "darwin")
    spawn("open", [target], { detached: true, stdio: "ignore" }).unref();
  else
    spawn("xdg-open", [target], { detached: true, stdio: "ignore" }).unref();
}
