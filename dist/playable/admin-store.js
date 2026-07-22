const MIN_MUTE_MS = 60_000;
const MAX_MUTE_MS = 30 * 24 * 3_600_000;
const MAX_REASON_LENGTH = 160;
const MAX_ANNOUNCEMENT_LENGTH = 240;
const MAX_AUDIT_ROWS = 500;
export class PlayableAdminStore {
    mutes;
    bans;
    announcements;
    audit;
    constructor(state = {}) {
        this.mutes = state.mutes ? structuredClone(state.mutes) : {};
        this.bans = state.bans ? structuredClone(state.bans) : {};
        this.announcements = state.announcements ? structuredClone(state.announcements) : [];
        this.audit = state.audit ? structuredClone(state.audit) : [];
    }
    mute(memberId, durationMs, reason, now = Date.now()) {
        if (!validMemberId(memberId))
            return { ok: false, error: "invalid_member_id" };
        if (!validTimestamp(now) || !Number.isFinite(durationMs) || durationMs < MIN_MUTE_MS || durationMs > MAX_MUTE_MS)
            return { ok: false, error: "invalid_duration" };
        const safeReason = normalizeReason(reason, MAX_REASON_LENGTH);
        if (!safeReason)
            return { ok: false, error: "invalid_reason" };
        this.mutes[memberId] = { expiresAt: now + durationMs, reason: safeReason };
        return { ok: true };
    }
    unmute(memberId) {
        if (!validMemberId(memberId))
            return { ok: false, error: "invalid_member_id" };
        delete this.mutes[memberId];
        return { ok: true };
    }
    ban(memberId, reason, now = Date.now()) {
        if (!validMemberId(memberId))
            return { ok: false, error: "invalid_member_id" };
        if (!validTimestamp(now))
            return { ok: false, error: "invalid_reason" };
        const safeReason = normalizeReason(reason, MAX_REASON_LENGTH);
        if (!safeReason)
            return { ok: false, error: "invalid_reason" };
        this.bans[memberId] = { at: now, reason: safeReason };
        return { ok: true };
    }
    unban(memberId) {
        if (!validMemberId(memberId))
            return { ok: false, error: "invalid_member_id" };
        delete this.bans[memberId];
        return { ok: true };
    }
    isMuted(memberId, now = Date.now()) {
        const mute = this.mutes[memberId];
        if (!mute)
            return false;
        if (!validTimestamp(now) || mute.expiresAt <= now) {
            delete this.mutes[memberId];
            return false;
        }
        return true;
    }
    isBanned(memberId) {
        return validMemberId(memberId) && Boolean(this.bans[memberId]);
    }
    record(record) {
        const normalized = normalizeAuditRecord(record);
        if (!normalized)
            return false;
        this.audit.unshift(normalized);
        this.audit.splice(MAX_AUDIT_ROWS);
        if (normalized.action === "announce" && normalized.reason) {
            this.announcements.unshift({ at: normalized.at, message: normalized.reason });
            this.announcements.splice(MAX_AUDIT_ROWS);
        }
        return true;
    }
    toJSON(now = Date.now()) {
        this.removeExpiredMutes(now);
        return {
            version: 1,
            mutes: structuredClone(this.mutes),
            bans: structuredClone(this.bans),
            announcements: structuredClone(this.announcements),
            audit: structuredClone(this.audit),
        };
    }
    static fromJSON(value, now = Date.now()) {
        if (!value || typeof value !== "object")
            return new PlayableAdminStore();
        const candidate = value;
        if (candidate.version !== 1)
            return new PlayableAdminStore();
        const store = new PlayableAdminStore();
        if (candidate.mutes && typeof candidate.mutes === "object") {
            for (const [memberId, mute] of Object.entries(candidate.mutes)) {
                if (!validMemberId(memberId) || !validMute(mute) || mute.expiresAt <= now)
                    continue;
                store.mutes[memberId] = structuredClone(mute);
            }
        }
        if (candidate.bans && typeof candidate.bans === "object") {
            for (const [memberId, ban] of Object.entries(candidate.bans)) {
                if (!validMemberId(memberId) || !validBan(ban))
                    continue;
                store.bans[memberId] = structuredClone(ban);
            }
        }
        if (Array.isArray(candidate.announcements)) {
            for (const announcement of candidate.announcements) {
                if (!validAnnouncement(announcement))
                    continue;
                store.announcements.push(structuredClone(announcement));
                if (store.announcements.length === MAX_AUDIT_ROWS)
                    break;
            }
        }
        if (Array.isArray(candidate.audit)) {
            const audit = [];
            for (const record of candidate.audit) {
                const normalized = normalizeAuditRecord(record);
                if (!normalized)
                    continue;
                audit.push(normalized);
            }
            store.audit.push(...audit
                .sort((first, second) => second.at - first.at)
                .slice(0, MAX_AUDIT_ROWS));
        }
        return store;
    }
    removeExpiredMutes(now) {
        if (!validTimestamp(now))
            return;
        for (const [memberId, mute] of Object.entries(this.mutes)) {
            if (mute.expiresAt <= now)
                delete this.mutes[memberId];
        }
    }
}
function validMemberId(value) {
    return /^EF-[A-Z0-9]+$/.test(value);
}
function validTimestamp(value) {
    return Number.isFinite(value) && value >= 0;
}
function normalizeReason(value, maximumLength) {
    const normalized = String(value).trim().replace(/\s+/g, " ");
    return normalized && normalized.length <= maximumLength ? normalized : null;
}
function validMute(value) {
    if (!value || typeof value !== "object")
        return false;
    const mute = value;
    return validTimestamp(mute.expiresAt ?? Number.NaN) && Boolean(normalizeReason(mute.reason ?? "", MAX_REASON_LENGTH));
}
function validBan(value) {
    if (!value || typeof value !== "object")
        return false;
    const ban = value;
    return validTimestamp(ban.at ?? Number.NaN) && Boolean(normalizeReason(ban.reason ?? "", MAX_REASON_LENGTH));
}
function validAnnouncement(value) {
    if (!value || typeof value !== "object")
        return false;
    const announcement = value;
    return (validTimestamp(announcement.at ?? Number.NaN) &&
        Boolean(normalizeReason(announcement.message ?? "", MAX_ANNOUNCEMENT_LENGTH)));
}
function normalizeAuditRecord(value) {
    if (!value || typeof value !== "object")
        return null;
    const record = value;
    if (!validAction(record.action) || !validTimestamp(record.at ?? Number.NaN))
        return null;
    const at = record.at;
    if (at === undefined)
        return null;
    if (record.target !== undefined && !validMemberId(record.target))
        return null;
    const maximumLength = record.action === "announce" ? MAX_ANNOUNCEMENT_LENGTH : MAX_REASON_LENGTH;
    const reason = record.reason === undefined ? undefined : normalizeReason(record.reason, maximumLength);
    if (reason === null)
        return null;
    if (record.action === "announce" && !reason)
        return null;
    return {
        action: record.action,
        at,
        ...(record.target === undefined ? {} : { target: record.target }),
        ...(reason === undefined ? {} : { reason }),
    };
}
function validAction(value) {
    return typeof value === "string" && [
        "kick",
        "mute",
        "unmute",
        "ban",
        "unban",
        "announce",
        "round-reset",
        "database-reset",
    ].includes(value);
}
//# sourceMappingURL=admin-store.js.map