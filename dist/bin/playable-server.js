import { resolve } from "node:path";
import { startPlayableServer } from "../playable/server.js";
// Keep credentials and session tokens off the network unless the operator
// deliberately opts into LAN exposure through PLAYABLE_HOST.
const host = process.env.PLAYABLE_HOST ?? "127.0.0.1";
const port = Number(process.env.PLAYABLE_PORT ?? 8080);
const dataDir = resolve(process.env.PLAYABLE_DATA_DIR ?? "./data");
const server = await startPlayableServer({
    host,
    port,
    dataDir,
    ...(process.env.PLAYABLE_ADMIN_TOKEN
        ? { adminToken: process.env.PLAYABLE_ADMIN_TOKEN }
        : {}),
});
console.log(`[Everfall] Playable Edition is running at ${server.url}`);
console.log("[Everfall] Controls: WASD move, mouse/Space attack, Q skill, E interact, 1 potion, Enter chat.");
let stopping = false;
async function stop() {
    if (stopping)
        return;
    stopping = true;
    console.log("[Everfall] Saving world and stopping...");
    await server.close();
    process.exit(0);
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
//# sourceMappingURL=playable-server.js.map