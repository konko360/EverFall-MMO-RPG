import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { AccountStore } from "./account-store.js";
import { PlayableAdminStore } from "./admin-store.js";
import { advanceRound, archiveRound, beginSettlement, createActiveRound, normalizeRoundState, rankRound, recordRoundFact, roundRemainingMs, } from "./round-state.js";
import { ALL_SHOP_ITEMS, ITEM_CATALOG } from "./items.js";
import { PlayableSimulation } from "./simulation.js";
import { createDefaultWardState, normalizeWardState } from "./ward-state.js";
import { GAME_TICK_MS, LANDMARKS, NPCS, OBSTACLES, SNAPSHOT_RATE, ZONES, } from "./world.js";
const PLAYABLE_RESET_FILES = [
    "playable-accounts.json",
    "playable-saves.json",
    "playable-world-wards.json",
    "playable-round.json",
    "playable-admin.json",
];
async function handleAdminApi(request, response, url, simulation, sessions, accounts, admin) {
    const timestamp = Date.now();
    if (request.method === "GET") {
        if (url.pathname === "/admin/api/summary") {
            json(response, 200, { ok: true, players: simulation.players.size, connections: sessions.size, totalAccounts: accounts.totalAccounts, round: roundSnapshot(admin.round(), accounts, timestamp), persistence: { accounts: true, saves: true, wards: true, round: true, admin: true } });
            return;
        }
        if (url.pathname === "/admin/api/players") {
            const players = [...sessions].flatMap((session) => {
                if (!session.playerId || !session.memberId)
                    return [];
                const player = simulation.players.get(session.playerId);
                const profile = accounts.profile(session.memberId);
                return player && profile ? [{ memberId: profile.memberId, nickname: profile.nickname, classId: player.classId, zone: player.zone, level: player.level, connectedAt: session.connectedAt }] : [];
            });
            json(response, 200, { ok: true, players });
            return;
        }
        if (url.pathname === "/admin/api/members") {
            const state = admin.store.toJSON(timestamp);
            json(response, 200, { ok: true, members: accounts.adminFind(url.searchParams.get("q") ?? "").map((member) => ({ ...member, mute: state.mutes[member.memberId] ?? null, ban: state.bans[member.memberId] ?? null })) });
            return;
        }
        if (url.pathname === "/admin/api/audit") {
            json(response, 200, { ok: true, audit: admin.store.toJSON(timestamp).audit });
            return;
        }
        return json(response, 404, { ok: false, error: "not_found" });
    }
    if (request.method !== "POST")
        return json(response, 405, { ok: false, error: "method_not_allowed" });
    const body = await readAdminBody(request);
    if (body === "too_large")
        return json(response, 413, { ok: false, error: "payload_too_large" });
    if (!body)
        return json(response, 400, { ok: false, error: "invalid_json" });
    const memberMatch = /^\/admin\/api\/members\/(EF-[A-Z0-9]+)\/(mute|unmute|ban|unban)$/.exec(url.pathname);
    if (memberMatch) {
        const memberId = memberMatch[1];
        const action = memberMatch[2];
        const fields = action === "mute" ? ["durationMs", "reason"] : ["reason"];
        if (!hasOnlyKeys(body, fields))
            return invalidAdminInput(response);
        if (!accounts.profile(memberId))
            return json(response, 404, { ok: false, error: "member_not_found" });
        const reason = normalizeAdminReason(body.reason, true);
        if (reason === null)
            return invalidAdminInput(response);
        const previousAdminState = admin.store.toJSON(timestamp);
        const previousAccounts = accounts.toJSON();
        const result = action === "mute"
            ? admin.store.mute(memberId, Number(body.durationMs), String(body.reason ?? ""), timestamp)
            : action === "ban" ? admin.store.ban(memberId, String(body.reason ?? ""), timestamp)
                : action === "unmute" ? admin.store.unmute(memberId) : admin.store.unban(memberId);
        if (!result.ok)
            return json(response, 400, { ok: false, error: result.error });
        if (action === "ban")
            accounts.revokeTokens(memberId);
        admin.store.record({ action: action, at: timestamp, target: memberId, reason });
        try {
            if (action === "ban")
                await admin.persistAccounts();
            await admin.persist();
        }
        catch {
            admin.store = PlayableAdminStore.fromJSON(previousAdminState, timestamp);
            accounts.restoreFromJSON(previousAccounts);
            if (action === "ban") {
                try {
                    await admin.persistAccounts();
                }
                catch { /* report the original failed transaction */ }
            }
            return json(response, 500, { ok: false, error: "persistence_failed" });
        }
        if (action === "ban")
            closeMemberSessions(sessions, memberId, 1008, "banned");
        return json(response, 200, { ok: true });
    }
    const kickMatch = /^\/admin\/api\/players\/(EF-[A-Z0-9]+)\/kick$/.exec(url.pathname);
    if (kickMatch) {
        if (!hasOnlyKeys(body, ["reason"], []))
            return invalidAdminInput(response);
        const reason = normalizeAdminReason(body.reason, false);
        if (reason === null)
            return invalidAdminInput(response);
        if (!accounts.profile(kickMatch[1]))
            return json(response, 404, { ok: false, error: "member_not_found" });
        const previousAdminState = admin.store.toJSON(timestamp);
        admin.store.record({ action: "kick", at: timestamp, target: kickMatch[1], ...(reason ? { reason } : {}) });
        try {
            await admin.persist();
        }
        catch {
            admin.store = PlayableAdminStore.fromJSON(previousAdminState, timestamp);
            return json(response, 500, { ok: false, error: "persistence_failed" });
        }
        closeMemberSessions(sessions, kickMatch[1], 1008, "kicked by administrator");
        return json(response, 200, { ok: true });
    }
    if (url.pathname === "/admin/api/announce") {
        if (!hasOnlyKeys(body, ["message"]))
            return invalidAdminInput(response);
        const message = normalizeAdminMessage(body.message);
        if (!message)
            return invalidAdminInput(response);
        const previousAdminState = admin.store.toJSON(timestamp);
        admin.store.record({ action: "announce", at: timestamp, reason: message });
        try {
            await admin.persist();
        }
        catch {
            admin.store = PlayableAdminStore.fromJSON(previousAdminState, timestamp);
            return json(response, 500, { ok: false, error: "persistence_failed" });
        }
        broadcast(sessions, { type: "system", message, at: timestamp });
        return json(response, 200, { ok: true });
    }
    if (url.pathname === "/admin/api/round/reset") {
        if (!hasOnlyKeys(body, ["reason"]))
            return invalidAdminInput(response);
        const reason = normalizeAdminReason(body.reason, true);
        if (reason === null)
            return invalidAdminInput(response);
        const previousAdminState = admin.store.toJSON(timestamp);
        let staged;
        try {
            staged = await admin.stageRoundReset();
        }
        catch {
            return json(response, 500, { ok: false, error: "persistence_failed" });
        }
        admin.store.record({ action: "round-reset", at: timestamp, reason });
        try {
            await admin.persist();
        }
        catch {
            admin.store = PlayableAdminStore.fromJSON(previousAdminState, timestamp);
            try {
                await admin.restoreRound(staged.previousRound);
            }
            catch { /* report the original failed transaction */ }
            return json(response, 500, { ok: false, error: "persistence_failed" });
        }
        admin.commitRoundReset(staged);
        return json(response, 200, { ok: true });
    }
    if (url.pathname === "/admin/api/database/reset") {
        if (!hasOnlyKeys(body, ["confirmation", "reason"]))
            return invalidAdminInput(response);
        const reason = normalizeAdminReason(body.reason, true);
        if (body.confirmation !== "RESET" || reason === null)
            return invalidAdminInput(response);
        try {
            await admin.resetDatabase(reason, timestamp);
        }
        catch {
            return json(response, 500, { ok: false, error: "persistence_failed" });
        }
        return json(response, 200, { ok: true });
    }
    return json(response, 404, { ok: false, error: "not_found" });
}
async function serveStatic(response, root, requested) {
    const normalizedPath = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, "");
    const filePath = resolve(root, normalizedPath);
    if (!filePath.startsWith(root))
        return json(response, 403, { ok: false, error: "forbidden" });
    const content = await readFile(filePath);
    const extension = extname(filePath).toLowerCase();
    response.writeHead(200, { "content-type": MIME_TYPES[extension] ?? "application/octet-stream", "cache-control": [".html", ".js", ".css"].includes(extension) ? "no-store" : "public, max-age=3600", "cross-origin-opener-policy": "same-origin" });
    response.end(content);
}
function normalizeAdminToken(value) {
    const token = value?.trim();
    return token ? token : undefined;
}
function hasAdminAuthorization(request, token) {
    if (!token)
        return false;
    const actual = Buffer.from(request.headers.authorization ?? "", "utf8");
    const expected = Buffer.from(`Bearer ${token}`, "utf8");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}
const MAX_ADMIN_BODY_BYTES = 16 * 1024;
async function readAdminBody(request) {
    try {
        const chunks = [];
        let total = 0;
        for await (const chunk of request) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buffer.length;
            if (total > MAX_ADMIN_BODY_BYTES)
                return "too_large";
            chunks.push(buffer);
        }
        const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    }
    catch {
        return null;
    }
}
function hasOnlyKeys(body, keys, required = keys) {
    return Object.keys(body).every((key) => keys.includes(key)) && required.every((key) => key in body);
}
function invalidAdminInput(response) {
    json(response, 400, { ok: false, error: "invalid_input" });
}
function normalizeAdminReason(value, required) {
    if (value === undefined && !required)
        return "";
    if (typeof value !== "string")
        return null;
    const normalized = value.trim().replace(/\s+/g, " ");
    if ((!normalized && required) || normalized.length > 160)
        return null;
    return normalized;
}
function normalizeAdminMessage(value) {
    if (typeof value !== "string")
        return null;
    const normalized = value.trim().replace(/\s+/g, " ");
    return normalized && normalized.length <= 240 ? normalized : null;
}
function closeMemberSessions(sessions, memberId, code, reason) {
    for (const session of sessions)
        if (session.memberId === memberId)
            session.socket.close(code, reason);
}
const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".glb": "model/gltf-binary",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
};
const MAX_WEBSOCKET_PAYLOAD_BYTES = 64 * 1024;
const MAX_MESSAGES_PER_SECOND = 120;
function resolvePlayableResetPaths(dataDir) {
    const root = resolve(dataDir);
    const rootPrefix = root.endsWith("\\") || root.endsWith("/") ? root : `${root}${process.platform === "win32" ? "\\" : "/"}`;
    return PLAYABLE_RESET_FILES.map((file) => {
        const path = resolve(root, file);
        if (!path.startsWith(rootPrefix))
            throw new Error("playable reset path escapes data directory");
        return path;
    });
}
async function snapshotResetFiles(paths) {
    const snapshots = new Map();
    for (const path of paths) {
        try {
            snapshots.set(path, await readFile(path));
        }
        catch (error) {
            if (error.code === "ENOENT")
                snapshots.set(path, undefined);
            else
                throw error;
        }
    }
    return snapshots;
}
async function restoreResetFiles(snapshots) {
    for (const [path, content] of snapshots) {
        if (content === undefined)
            await rm(path, { force: true });
        else
            await writeFile(path, content);
    }
}
export async function startPlayableServer(options) {
    await mkdir(options.dataDir, { recursive: true });
    const now = options.now ?? Date.now;
    const savePath = join(options.dataDir, "playable-saves.json");
    const wardPath = join(options.dataDir, "playable-world-wards.json");
    const accountPath = join(options.dataDir, "playable-accounts.json");
    const roundPath = join(options.dataDir, "playable-round.json");
    const adminPath = join(options.dataDir, "playable-admin.json");
    const resetPaths = resolvePlayableResetPaths(options.dataDir);
    const saves = await loadSaves(savePath);
    const wardState = await loadWardState(wardPath);
    const accounts = await loadAccounts(accountPath);
    const adminStore = await loadAdminStore(adminPath, now());
    let round = await loadRound(roundPath, now());
    const simulation = new PlayableSimulation(0x0e7fa11, wardState);
    const sessions = new Set();
    const publicRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../public/playable");
    const adminRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../public/admin");
    const maxConnections = options.maxConnections ??
        Math.max(1, Number.parseInt(process.env.PLAYABLE_MAX_CONNECTIONS ?? "100", 10) || 100);
    let closed = false;
    let resetInProgress = false;
    let resetGeneration = 0;
    let adminMutationChain = Promise.resolve();
    let admin;
    const httpServer = createServer((request, response) => {
        void handleHttp(request, response, publicRoot, simulation, sessions, accounts, admin);
    });
    const sockets = new WebSocketServer({
        noServer: true,
        maxPayload: MAX_WEBSOCKET_PAYLOAD_BYTES,
    });
    httpServer.on("upgrade", (request, socket, head) => {
        const pathname = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`).pathname;
        if (pathname !== "/play") {
            socket.destroy();
            return;
        }
        if (!isAllowedWebSocketOrigin(request.headers.origin, request.headers.host)) {
            socket.destroy();
            return;
        }
        sockets.handleUpgrade(request, socket, head, (client) => sockets.emit("connection", client, request));
    });
    sockets.on("connection", (socket) => {
        if (sessions.size >= maxConnections) {
            send(socket, {
                type: "server_full",
                maxConnections,
                message: "Everfall is at capacity.",
            });
            socket.close(1013, "server full");
            return;
        }
        const session = {
            socket,
            playerId: null,
            memberId: null,
            lastEventId: 0,
            connectedAt: Date.now(),
            restartToken: null,
            restartTokenExpiresAt: 0,
            messageWindowStartedAt: Date.now(),
            messagesInWindow: 0,
        };
        sessions.add(session);
        send(socket, {
            type: "connected",
            protocol: 1,
            message: "Everfall Playable Edition",
        });
        socket.on("message", (raw) => {
            if (resetInProgress)
                return;
            if (!acceptMessage(session)) {
                socket.close(1008, "message rate exceeded");
                return;
            }
            try {
                const message = JSON.parse(String(raw));
                handleClientMessage(session, message, simulation, sessions, saves, savePath, accounts, accountPath, () => admin.store, round);
            }
            catch (error) {
                send(socket, {
                    type: "error",
                    message: error instanceof Error ? error.message : String(error),
                });
            }
        });
        socket.on("close", () => {
            sessions.delete(session);
            if (closed || resetInProgress)
                return;
            if (!session.playerId)
                return;
            const replacementOwnsPlayer = [...sessions].some((candidate) => candidate.playerId === session.playerId &&
                candidate.socket.readyState === WebSocket.OPEN);
            if (replacementOwnsPlayer)
                return;
            const saved = simulation.removePlayer(session.playerId);
            if (saved) {
                saves[session.playerId] = saved;
                void persistSaves(savePath, saves);
            }
        });
    });
    const beginFreshRound = (timestamp) => {
        simulation.resetWorldRound();
        simulation.setRoundFrozen(false);
        round = createActiveRound(round.roundId + 1, timestamp, round.history);
    };
    const resetRound = (timestamp) => {
        beginFreshRound(timestamp);
        if (!resetInProgress)
            void persistRound(roundPath, round);
        broadcast(sessions, { type: "round-reset", round: roundSnapshot(round, accounts, timestamp) });
    };
    const adminToken = normalizeAdminToken(options.adminToken ?? process.env.PLAYABLE_ADMIN_TOKEN);
    const adminPersister = createAdminPersister(adminPath, () => admin.store);
    admin = {
        enabled: options.host === "127.0.0.1" && Boolean(adminToken),
        token: adminToken,
        root: adminRoot,
        store: adminStore,
        persist: adminPersister.persist,
        flush: adminPersister.flush,
        persistAccounts: () => persistAccountsStrict(accountPath, accounts),
        stageRoundReset: async () => {
            const timestamp = now();
            const previousRound = structuredClone(round);
            const nextRound = createActiveRound(round.roundId + 1, timestamp, round.history);
            await persistRoundStrict(roundPath, nextRound);
            return { round: nextRound, previousRound, timestamp };
        },
        commitRoundReset: (staged) => {
            simulation.resetWorldRound();
            simulation.setRoundFrozen(false);
            round = staged.round;
            broadcast(sessions, { type: "round-reset", round: roundSnapshot(round, accounts, staged.timestamp) });
        },
        restoreRound: (previousRound) => persistRoundStrict(roundPath, previousRound),
        round: () => round,
        resetDatabase: async (reason, timestamp) => {
            if (resetInProgress)
                throw new Error("database reset already in progress");
            resetInProgress = true;
            resetGeneration += 1;
            const previousAdminState = admin.store.toJSON(timestamp);
            try {
                await Promise.all([saveChain, wardSaveChain, accountSaveChain, roundSaveChain, admin.flush()]);
                const snapshots = await snapshotResetFiles(resetPaths);
                try {
                    for (const path of resetPaths)
                        await rm(path, { force: true });
                    admin.store = new PlayableAdminStore();
                    admin.store.record({ action: "database-reset", at: timestamp, reason });
                    await admin.persist();
                }
                catch (error) {
                    admin.store = PlayableAdminStore.fromJSON(previousAdminState, timestamp);
                    await restoreResetFiles(snapshots);
                    throw error;
                }
                for (const memberId of Object.keys(saves))
                    delete saves[memberId];
                accounts.restoreFromJSON({ version: 1, accounts: {} });
                simulation.resetWorldRound();
                for (const playerId of simulation.players.keys())
                    simulation.discardPlayer(playerId);
                round = createActiveRound(1, timestamp);
                for (const session of sessions) {
                    session.playerId = null;
                    session.memberId = null;
                    session.socket.close(1012, "playable data reset");
                }
            }
            finally {
                resetInProgress = false;
            }
        },
        isResetInProgress: () => resetInProgress,
        resetGeneration: () => resetGeneration,
        runMutation: (operation) => {
            const run = adminMutationChain.then(operation, operation);
            adminMutationChain = run.then(() => undefined, () => undefined);
            return run;
        },
    };
    if (advanceRound(round, now()).reset)
        resetRound(now());
    const tickTimer = setInterval(() => {
        const timestamp = now();
        if (advanceRound(round, timestamp).reset) {
            resetRound(timestamp);
            return;
        }
        simulation.tickSimulation(timestamp, GAME_TICK_MS);
        const facts = simulation.drainRoundFacts();
        for (const fact of facts)
            recordRoundFact(round, fact);
        const finalOffering = facts.find((fact) => fact.type === "offering");
        if (simulation.wardState.worldPurified && finalOffering && beginSettlement(round, finalOffering.playerId, timestamp)) {
            archiveRound(round, (memberId) => accounts.profile(memberId), timestamp);
            simulation.setRoundFrozen(true);
            if (!resetInProgress)
                void persistRound(roundPath, round);
            broadcast(sessions, { type: "round-settling", round: roundSnapshot(round, accounts, timestamp) });
        }
    }, GAME_TICK_MS);
    const snapshotTimer = setInterval(() => {
        for (const session of sessions) {
            if (!session.playerId || session.socket.readyState !== WebSocket.OPEN)
                continue;
            const snapshot = simulation.snapshotFor(session.playerId, session.lastEventId);
            if (!snapshot)
                continue;
            const newest = snapshot.events.at(-1)?.id;
            if (newest !== undefined)
                session.lastEventId = newest;
            send(session.socket, {
                ...snapshot,
                ...(session.memberId
                    ? { member: accounts.authenticatedProfile(session.memberId), social: accounts.socialSnapshot(session.memberId, onlineMembers(sessions)) }
                    : {}),
                round: roundSnapshot(round, accounts, now()),
            });
        }
    }, 1000 / SNAPSHOT_RATE);
    const saveTimer = setInterval(() => {
        if (resetInProgress)
            return;
        for (const player of simulation.players.values())
            saves[player.id] = simulation.toSavedPlayer(player);
        void persistSaves(savePath, saves);
        void persistWardState(wardPath, simulation.wardState);
        void persistRound(roundPath, round);
    }, 10_000);
    await new Promise((resolveListen, rejectListen) => {
        httpServer.once("error", rejectListen);
        httpServer.listen(options.port, options.host, () => {
            httpServer.off("error", rejectListen);
            resolveListen();
        });
    });
    const address = httpServer.address();
    const boundPort = typeof address === "object" && address ? address.port : options.port;
    return {
        simulation,
        accounts,
        get round() { return round; },
        url: `http://${options.host === "0.0.0.0" ? "127.0.0.1" : options.host}:${boundPort}`,
        async close() {
            if (closed)
                return;
            closed = true;
            clearInterval(tickTimer);
            clearInterval(snapshotTimer);
            clearInterval(saveTimer);
            for (const player of simulation.players.values())
                saves[player.id] = simulation.toSavedPlayer(player);
            await persistSaves(savePath, saves);
            await persistWardState(wardPath, simulation.wardState);
            await persistAccounts(accountPath, accounts);
            await persistRound(roundPath, round);
            for (const session of sessions)
                session.socket.close(1001, "server shutdown");
            sockets.close();
            await new Promise((resolveClose) => httpServer.close(() => resolveClose()));
        },
    };
}
function handleClientMessage(session, message, simulation, sessions, saves, savePath, accounts, accountPath, adminStore, round) {
    if (message.type === "ping") {
        send(session.socket, { type: "pong", now: Date.now() });
        return;
    }
    if (message.type === "register" ||
        message.type === "login" ||
        message.type === "resume-session") {
        if (session.playerId)
            throw new Error("already_joined");
        const auth = message.type === "register"
            ? accounts.register(String(message.nickname ?? ""), String(message.accountId ?? ""), String(message.password ?? ""))
            : message.type === "login"
                ? accounts.login(String(message.accountId ?? ""), String(message.password ?? ""))
                : accounts.resume(String(message.token ?? ""));
        if (!auth.ok) {
            send(session.socket, { type: "auth-result", ok: false, error: auth.error });
            return;
        }
        if (adminStore().isBanned(auth.member.memberId)) {
            send(session.socket, { type: "auth-result", ok: false, error: "account_banned" });
            return;
        }
        for (const existing of sessions) {
            if (existing !== session && existing.memberId === auth.member.memberId)
                existing.socket.close(4001, "replaced by newer member session");
        }
        session.memberId = auth.member.memberId;
        if (auth.member.needsAccountIdClaim) {
            send(session.socket, { type: "authenticated", ok: true, member: auth.member, token: auth.token });
            return;
        }
        const classId = normalizeClass(saves[auth.member.memberId]?.classId ?? message.classId ?? "knight");
        const player = simulation.addPlayer(auth.member.memberId, auth.member.nickname, classId, saves[auth.member.memberId]);
        session.playerId = player.id;
        void persistAccounts(accountPath, accounts);
        send(session.socket, { type: "authenticated", ok: true, member: auth.member, token: auth.token });
        sendWelcome(session, player.id, Boolean(saves[player.id]), accounts, sessions);
        return;
    }
    if (message.type === "hello") {
        send(session.socket, { type: "auth-result", ok: false, error: "membership_required" });
        return;
    }
    if (message.type === "claim-account-id") {
        if (!session.memberId || session.playerId) {
            send(session.socket, { type: "auth-result", ok: false, error: "membership_required" });
            return;
        }
        const claim = accounts.claimAccountId(session.memberId, String(message.accountId ?? ""));
        if (!claim.ok) {
            send(session.socket, { type: "account-claim-result", ...claim });
            return;
        }
        const member = accounts.authenticatedProfile(session.memberId);
        if (!member)
            throw new Error("member_not_found");
        if (adminStore().isBanned(member.memberId)) {
            send(session.socket, { type: "auth-result", ok: false, error: "account_banned" });
            return;
        }
        const classId = normalizeClass(saves[session.memberId]?.classId ?? message.classId ?? "knight");
        const player = simulation.addPlayer(session.memberId, member.nickname, classId, saves[session.memberId]);
        session.playerId = player.id;
        void persistAccounts(accountPath, accounts);
        send(session.socket, { type: "account-claim-result", ok: true, member });
        sendWelcome(session, player.id, Boolean(saves[player.id]), accounts, sessions);
        return;
    }
    if (!session.playerId)
        throw new Error("membership_required");
    if (round.phase === "settling" &&
        ![
            "chat",
            "friend-search",
            "friend-request",
            "friend-nearby-request",
            "friend-accept",
            "friend-decline",
            "friend-remove",
            "friend-block",
            "friend-unblock",
            "private-chat",
        ].includes(message.type)) {
        send(session.socket, { type: "error", message: "round_settling" });
        return;
    }
    if (message.type === "friend-search") {
        if (!session.memberId)
            return;
        send(session.socket, { type: "friend-search-result", members: accounts.findMembers(String(message.nickname ?? "")) });
        return;
    }
    if (message.type === "friend-nearby-request") {
        if (!session.memberId || !session.playerId)
            return;
        const targetSession = [...sessions].find((candidate) => candidate.playerId === String(message.playerId ?? ""));
        const actor = simulation.players.get(session.playerId);
        const target = targetSession?.playerId
            ? simulation.players.get(targetSession.playerId)
            : undefined;
        if (!targetSession?.memberId ||
            !actor ||
            !target ||
            actor.zone !== target.zone ||
            Math.hypot(actor.x - target.x, actor.y - target.y) > 68) {
            send(session.socket, {
                type: "social-result",
                action: message.type,
                ok: false,
                error: "Move closer to an online adventurer to add them.",
            });
            return;
        }
        const result = accounts.sendRequest(session.memberId, targetSession.memberId);
        void persistAccounts(accountPath, accounts);
        send(session.socket, {
            type: "social-result",
            action: message.type,
            ...result,
        });
        syncSocial(sessions, accounts, [session.memberId, targetSession.memberId]);
        return;
    }
    if (message.type === "friend-request" ||
        message.type === "friend-accept" ||
        message.type === "friend-decline" ||
        message.type === "friend-remove" ||
        message.type === "friend-block" ||
        message.type === "friend-unblock") {
        if (!session.memberId)
            return;
        const target = String(message.memberId ?? "");
        const result = message.type === "friend-request" ? accounts.sendRequest(session.memberId, target) :
            message.type === "friend-accept" ? accounts.acceptRequest(session.memberId, target) :
                message.type === "friend-decline" ? accounts.declineRequest(session.memberId, target) :
                    message.type === "friend-remove" ? accounts.removeFriend(session.memberId, target) :
                        message.type === "friend-block" ? accounts.block(session.memberId, target) :
                            accounts.unblock(session.memberId, target);
        void persistAccounts(accountPath, accounts);
        send(session.socket, { type: "social-result", action: message.type, ...result });
        syncSocial(sessions, accounts, [session.memberId, target]);
        return;
    }
    if (message.type === "private-chat") {
        if (!session.memberId)
            return;
        if (adminStore().isMuted(session.memberId)) {
            send(session.socket, { type: "private-chat-result", ok: false, error: "muted" });
            return;
        }
        const target = String(message.memberId ?? "");
        const recipient = [...sessions].find((candidate) => candidate.memberId === target);
        const text = String(message.text ?? "").trim().slice(0, 160);
        if (!recipient || !text || !accounts.canPrivateChat(session.memberId, target)) {
            send(session.socket, { type: "private-chat-result", ok: false, error: recipient ? "unavailable" : "offline" });
            return;
        }
        const payload = { type: "private-chat", from: accounts.profile(session.memberId), to: accounts.profile(target), text, at: Date.now() };
        send(session.socket, payload);
        send(recipient.socket, payload);
        return;
    }
    if (message.type === "change-class") {
        const result = simulation.changeClass(session.playerId, normalizeClass(message.classId));
        const player = simulation.players.get(session.playerId);
        if (player) {
            saves[player.id] = simulation.toSavedPlayer(player);
            void persistSaves(savePath, saves);
        }
        send(session.socket, {
            type: "class-change-result",
            classId: player?.classId,
            ...result,
        });
        return;
    }
    if (message.type === "change-player-color") {
        const result = simulation.changePlayerColor(session.playerId, message.color);
        const player = simulation.players.get(session.playerId);
        if (result.ok && player) {
            saves[player.id] = simulation.toSavedPlayer(player);
            void persistSaves(savePath, saves);
        }
        send(session.socket, {
            type: "player-color-result",
            color: player?.color ?? null,
            ...result,
        });
        return;
    }
    if (message.type === "revive-player") {
        const result = simulation.revivePlayer(session.playerId);
        send(session.socket, { type: "revive-result", ...result });
        const player = simulation.players.get(session.playerId);
        if (result.ok && player) {
            saves[player.id] = simulation.toSavedPlayer(player);
            void persistSaves(savePath, saves);
        }
        return;
    }
    if (message.type === "request-character-restart") {
        const player = simulation.players.get(session.playerId);
        if (!player || player.lifeState !== "defeated") {
            send(session.socket, {
                type: "restart-token",
                ok: false,
                message: "Restart is only available while defeated.",
            });
            return;
        }
        session.restartToken = cryptoRandom();
        session.restartTokenExpiresAt = Date.now() + 30_000;
        send(session.socket, {
            type: "restart-token",
            ok: true,
            token: session.restartToken,
            expiresInMs: 30_000,
        });
        return;
    }
    if (message.type === "confirm-character-restart") {
        const valid = session.restartToken &&
            message.token === session.restartToken &&
            Date.now() <= session.restartTokenExpiresAt;
        if (!valid) {
            send(session.socket, {
                type: "restart-result",
                ok: false,
                message: "Restart confirmation expired.",
            });
            return;
        }
        const playerId = session.playerId;
        session.restartToken = null;
        session.restartTokenExpiresAt = 0;
        simulation.discardPlayer(playerId);
        delete saves[playerId];
        session.playerId = null;
        void persistSaves(savePath, saves);
        send(session.socket, {
            type: "restart-result",
            ok: true,
            message: "Character progress deleted.",
        });
        return;
    }
    if (message.type === "input") {
        const input = {};
        if (message.seq !== undefined)
            input.seq = message.seq;
        if (message.up !== undefined)
            input.up = message.up;
        if (message.down !== undefined)
            input.down = message.down;
        if (message.left !== undefined)
            input.left = message.left;
        if (message.right !== undefined)
            input.right = message.right;
        if (message.sprint !== undefined)
            input.sprint = message.sprint;
        if (message.aimX !== undefined)
            input.aimX = message.aimX;
        if (message.aimY !== undefined)
            input.aimY = message.aimY;
        simulation.setInput(session.playerId, input);
        return;
    }
    if (message.type === "attack") {
        simulation.basicAttack(session.playerId);
        return;
    }
    if (message.type === "skill") {
        simulation.useSkill(session.playerId);
        return;
    }
    if (message.type === "potion") {
        simulation.usePotion(session.playerId);
        return;
    }
    if (message.type === "interact") {
        const result = simulation.interact(session.playerId);
        send(session.socket, { type: "interaction", ...result });
        const player = simulation.players.get(session.playerId);
        if (player) {
            saves[player.id] = simulation.toSavedPlayer(player);
            void persistSaves(savePath, saves);
        }
        if (result.ok && result.altarId)
            void persistWardState(join(dirname(savePath), "playable-world-wards.json"), simulation.wardState);
        return;
    }
    if (message.type === "buy-item" ||
        message.type === "sell-item" ||
        message.type === "equip-item" ||
        message.type === "unequip-item" ||
        message.type === "use-item") {
        const result = message.type === "buy-item"
            ? simulation.buyItem(session.playerId, String(message.itemId ?? ""), Number(message.quantity ?? 1))
            : message.type === "sell-item"
                ? simulation.sellItem(session.playerId, String(message.instanceId ?? ""), Number(message.quantity ?? 1))
                : message.type === "equip-item"
                    ? simulation.equipItem(session.playerId, String(message.instanceId ?? ""))
                    : message.type === "unequip-item"
                        ? simulation.unequipItem(session.playerId, message.slot)
                        : simulation.useItem(session.playerId, String(message.instanceId ?? ""));
        send(session.socket, { type: "inventory-result", ...result });
        const player = simulation.players.get(session.playerId);
        if (player) {
            saves[player.id] = simulation.toSavedPlayer(player);
            void persistSaves(savePath, saves);
        }
        return;
    }
    if (message.type === "chat") {
        if (session.memberId && adminStore().isMuted(session.memberId)) {
            send(session.socket, { type: "error", message: "muted" });
            return;
        }
        const player = simulation.players.get(session.playerId);
        const text = String(message.text ?? "")
            .trim()
            .slice(0, 160);
        if (!player || !text)
            return;
        broadcast(sessions, {
            type: "chat",
            playerId: player.id,
            name: player.name,
            text,
            at: Date.now(),
        });
    }
}
function broadcast(sessions, message) {
    for (const session of sessions)
        send(session.socket, message);
}
function sendWelcome(session, playerId, saved, accounts, sessions) {
    const online = new Set([...sessions].flatMap((candidate) => candidate.memberId ? [candidate.memberId] : []));
    send(session.socket, {
        type: "welcome",
        playerId,
        world: { zones: ZONES, npcs: NPCS, obstacles: OBSTACLES, landmarks: LANDMARKS },
        catalog: ITEM_CATALOG,
        shopItems: ALL_SHOP_ITEMS,
        saved,
        ...(session.memberId
            ? {
                member: accounts.authenticatedProfile(session.memberId),
                social: accounts.socialSnapshot(session.memberId, online),
            }
            : {}),
    });
}
function syncSocial(sessions, accounts, memberIds) {
    const online = new Set([...sessions].flatMap((session) => (session.memberId ? [session.memberId] : [])));
    for (const session of sessions) {
        if (!session.memberId || !memberIds.includes(session.memberId))
            continue;
        send(session.socket, {
            type: "social-sync",
            social: accounts.socialSnapshot(session.memberId, online),
        });
    }
}
function onlineMembers(sessions) {
    return new Set([...sessions].flatMap((session) => (session.memberId ? [session.memberId] : [])));
}
function roundSnapshot(round, accounts, now) {
    return {
        roundId: round.roundId,
        phase: round.phase,
        remainingMs: roundRemainingMs(round, now),
        winner: round.winnerMemberId ? accounts.profile(round.winnerMemberId) : null,
        leaderboard: rankRound(round, (memberId) => accounts.profile(memberId)).slice(0, 10),
        history: round.history,
    };
}
async function handleHttp(request, response, publicRoot, simulation, sessions, accounts, admin) {
    try {
        const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
        if (url.pathname === "/health") {
            json(response, 200, {
                ok: true,
                service: "everfall-playable",
                players: simulation.players.size,
                monsters: simulation.monsters.size,
                connections: sessions.size,
                tick: simulation.tick,
            });
            return;
        }
        if (url.pathname === "/api/world") {
            json(response, 200, {
                zones: ZONES,
                npcs: NPCS,
                obstacles: OBSTACLES,
                landmarks: LANDMARKS,
            });
            return;
        }
        if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
            if (!admin.enabled)
                return json(response, 404, { ok: false, error: "not_found" });
            if (url.pathname.startsWith("/admin/api/")) {
                if (!hasAdminAuthorization(request, admin.token))
                    return json(response, 401, { ok: false, error: "unauthorized" });
                if (request.method !== "POST") {
                    await handleAdminApi(request, response, url, simulation, sessions, accounts, admin);
                    return;
                }
                const requestResetGeneration = admin.resetGeneration();
                if (admin.isResetInProgress())
                    return json(response, 409, { ok: false, error: "database_reset_in_progress" });
                await admin.runMutation(async () => {
                    if (admin.isResetInProgress() || requestResetGeneration !== admin.resetGeneration()) {
                        json(response, 409, { ok: false, error: "database_reset_in_progress" });
                        return;
                    }
                    await handleAdminApi(request, response, url, simulation, sessions, accounts, admin);
                });
                return;
            }
            const requested = url.pathname === "/admin" || url.pathname === "/admin/"
                ? "index.html"
                : url.pathname.slice("/admin/".length);
            await serveStatic(response, admin.root, requested);
            return;
        }
        const requested = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
        await serveStatic(response, publicRoot, requested);
    }
    catch (error) {
        const code = error.code;
        if (code === "ENOENT") {
            json(response, 404, { ok: false, error: "not_found" });
            return;
        }
        json(response, 500, {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
function send(socket, message) {
    if (socket.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify(message));
}
function isAllowedWebSocketOrigin(origin, host) {
    // Non-browser integration tests and local tools do not set Origin. Browsers
    // must originate from this server's own host, preventing cross-site WebSocket use.
    if (!origin)
        return true;
    if (!host)
        return false;
    try {
        const url = new URL(origin);
        return (url.protocol === "http:" || url.protocol === "https:") && url.host === host;
    }
    catch {
        return false;
    }
}
function acceptMessage(session, now = Date.now()) {
    if (now - session.messageWindowStartedAt >= 1_000) {
        session.messageWindowStartedAt = now;
        session.messagesInWindow = 0;
    }
    session.messagesInWindow += 1;
    return session.messagesInWindow <= MAX_MESSAGES_PER_SECOND;
}
function json(response, status, value) {
    response.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
    });
    response.end(JSON.stringify(value));
}
function sanitizeId(value) {
    const candidate = String(value ?? "")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 64);
    return candidate.length >= 8 ? candidate : `player_${cryptoRandom()}`;
}
function cryptoRandom() {
    return randomBytes(24).toString("base64url");
}
function normalizeClass(value) {
    return value === "ranger" || value === "mage" ? value : "knight";
}
async function loadSaves(path) {
    try {
        return JSON.parse(await readFile(path, "utf8"));
    }
    catch {
        return {};
    }
}
async function loadWardState(path) {
    try {
        return normalizeWardState(JSON.parse(await readFile(path, "utf8")));
    }
    catch {
        return createDefaultWardState();
    }
}
async function loadAccounts(path) {
    try {
        return AccountStore.fromJSON(JSON.parse(await readFile(path, "utf8")));
    }
    catch {
        return new AccountStore();
    }
}
async function loadAdminStore(path, now) {
    try {
        return PlayableAdminStore.fromJSON(JSON.parse(await readFile(path, "utf8")), now);
    }
    catch {
        return new PlayableAdminStore();
    }
}
async function loadRound(path, now) {
    try {
        return normalizeRoundState(JSON.parse(await readFile(path, "utf8")), now);
    }
    catch {
        return createActiveRound(1, now);
    }
}
let saveChain = Promise.resolve();
function persistSaves(path, saves) {
    saveChain = saveChain
        .then(async () => {
        await mkdir(dirname(path), { recursive: true });
        const temporary = `${path}.tmp`;
        await writeFile(temporary, JSON.stringify(saves, null, 2), "utf8");
        await rename(temporary, path);
    })
        .catch((error) => {
        console.error(`[Everfall] Failed to persist playable saves at ${path}:`, error);
    });
    return saveChain;
}
let wardSaveChain = Promise.resolve();
function persistWardState(path, state) {
    wardSaveChain = wardSaveChain
        .then(async () => {
        await mkdir(dirname(path), { recursive: true });
        const temporary = `${path}.tmp`;
        await writeFile(temporary, JSON.stringify(state, null, 2), "utf8");
        await rename(temporary, path);
    })
        .catch((error) => {
        console.error(`[Everfall] Failed to persist world wards at ${path}:`, error);
    });
    return wardSaveChain;
}
let accountSaveChain = Promise.resolve();
function persistAccounts(path, accounts) {
    accountSaveChain = accountSaveChain
        .then(async () => {
        await mkdir(dirname(path), { recursive: true });
        const temporary = `${path}.tmp`;
        await writeFile(temporary, JSON.stringify(accounts.toJSON(), null, 2), "utf8");
        await rename(temporary, path);
    })
        .catch((error) => {
        console.error(`[Everfall] Failed to persist accounts at ${path}:`, error);
    });
    return accountSaveChain;
}
async function persistAccountsStrict(path, accounts) {
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.admin.tmp`;
    await writeFile(temporary, JSON.stringify(accounts.toJSON(), null, 2), "utf8");
    await rename(temporary, path);
}
let roundSaveChain = Promise.resolve();
function persistRound(path, round) {
    roundSaveChain = roundSaveChain
        .then(async () => {
        await mkdir(dirname(path), { recursive: true });
        const temporary = `${path}.tmp`;
        await writeFile(temporary, JSON.stringify(round, null, 2), "utf8");
        await rename(temporary, path);
    })
        .catch((error) => {
        console.error(`[Everfall] Failed to persist world round at ${path}:`, error);
    });
    return roundSaveChain;
}
async function persistRoundStrict(path, round) {
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.admin.tmp`;
    await writeFile(temporary, JSON.stringify(round, null, 2), "utf8");
    await rename(temporary, path);
}
function createAdminPersister(path, store) {
    let chain = Promise.resolve();
    return {
        persist: () => {
            const write = chain.then(async () => {
                await mkdir(dirname(path), { recursive: true });
                const temporary = `${path}.tmp`;
                await writeFile(temporary, JSON.stringify(store().toJSON(), null, 2), "utf8");
                await rename(temporary, path);
            });
            chain = write.catch(() => undefined);
            return write;
        },
        flush: () => chain,
    };
}
//# sourceMappingURL=server.js.map