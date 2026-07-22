export const SETTLEMENT_MS = 15_000;
export const ROUND_HISTORY_LIMIT = 20;
export function createActiveRound(roundId = 1, now = Date.now(), history = []) {
    return {
        version: 1,
        roundId,
        phase: "active",
        startedAt: now,
        stats: {},
        history: history.slice(0, ROUND_HISTORY_LIMIT),
    };
}
export function archiveRound(round, profileFor, settledAt) {
    if (round.history.some((entry) => entry.roundId === round.roundId))
        return;
    const leaderboard = rankRound(round, profileFor).slice(0, 10);
    const winnerProfile = round.winnerMemberId ? profileFor(round.winnerMemberId) : undefined;
    const winner = round.winnerMemberId
        ? leaderboard.find((row) => row.memberId === round.winnerMemberId) ??
            (winnerProfile
                ? { ...winnerProfile, memberBadge: true, offerings: 0, kills: 0, score: 0 }
                : null)
        : null;
    round.history.unshift({ roundId: round.roundId, settledAt, winner, leaderboard });
    round.history.splice(ROUND_HISTORY_LIMIT);
}
export function rankRound(round, profileFor) {
    const rows = [];
    for (const [memberId, stat] of Object.entries(round.stats)) {
        const profile = profileFor(memberId);
        if (!profile)
            continue;
        rows.push({
            ...profile,
            memberBadge: true,
            offerings: stat.offerings,
            kills: stat.kills,
            score: stat.offerings * stat.kills,
            scoreReachedAt: stat.scoreReachedAt,
        });
    }
    rows.sort((a, b) => b.score - a.score ||
        b.offerings - a.offerings ||
        b.kills - a.kills ||
        a.scoreReachedAt - b.scoreReachedAt ||
        a.memberId.localeCompare(b.memberId));
    return rows.map(({ scoreReachedAt: _scoreReachedAt, ...row }) => row);
}
export function beginSettlement(round, winnerMemberId, now) {
    if (round.phase !== "active")
        return false;
    round.phase = "settling";
    round.settlingStartedAt = now;
    round.winnerMemberId = winnerMemberId;
    return true;
}
export function roundRemainingMs(round, now) {
    if (round.phase !== "settling" || round.settlingStartedAt === undefined)
        return 0;
    return Math.max(0, SETTLEMENT_MS - (now - round.settlingStartedAt));
}
export function advanceRound(round, now) {
    if (round.phase !== "settling" || roundRemainingMs(round, now) > 0)
        return { reset: false };
    return { reset: true, nextRoundId: round.roundId + 1 };
}
export function recordRoundFact(round, fact) {
    if (round.phase !== "active")
        return;
    const current = round.stats[fact.playerId] ?? {
        offerings: 0,
        kills: 0,
        scoreReachedAt: fact.at,
    };
    const before = current.offerings * current.kills;
    if (fact.type === "offering")
        current.offerings += 1;
    else
        current.kills += 1;
    if (current.offerings * current.kills !== before)
        current.scoreReachedAt = fact.at;
    round.stats[fact.playerId] = current;
}
export function normalizeRoundState(value, now = Date.now()) {
    if (!value || typeof value !== "object")
        return createActiveRound(1, now);
    const candidate = value;
    if (!Number.isInteger(candidate.roundId) || !candidate.stats || typeof candidate.stats !== "object")
        return createActiveRound(1, now);
    const stats = {};
    for (const [memberId, value] of Object.entries(candidate.stats)) {
        const stat = normalizeRoundMemberStat(value);
        if (stat)
            stats[memberId] = stat;
    }
    const settling = candidate.phase === "settling" && Number.isFinite(candidate.settlingStartedAt) && typeof candidate.winnerMemberId === "string";
    return {
        version: 1,
        roundId: Number(candidate.roundId),
        phase: settling ? "settling" : "active",
        startedAt: Number.isFinite(candidate.startedAt) ? Number(candidate.startedAt) : now,
        ...(settling ? { settlingStartedAt: Number(candidate.settlingStartedAt), winnerMemberId: candidate.winnerMemberId } : {}),
        stats,
        history: normalizeRoundHistory(candidate.history),
    };
}
function normalizeRoundHistory(value) {
    if (!Array.isArray(value))
        return [];
    const history = [];
    for (const entry of value) {
        if (!entry || typeof entry !== "object")
            continue;
        const candidate = entry;
        if (!Number.isInteger(candidate.roundId) || !Number.isFinite(candidate.settledAt))
            continue;
        const leaderboard = Array.isArray(candidate.leaderboard)
            ? candidate.leaderboard.map(normalizeLeaderboardRow).filter((row) => Boolean(row)).slice(0, 10)
            : [];
        history.push({
            roundId: Number(candidate.roundId),
            settledAt: Number(candidate.settledAt),
            winner: normalizeLeaderboardRow(candidate.winner),
            leaderboard,
        });
        if (history.length === ROUND_HISTORY_LIMIT)
            break;
    }
    return history;
}
function normalizeLeaderboardRow(value) {
    if (!value || typeof value !== "object")
        return null;
    const row = value;
    if (typeof row.memberId !== "string" ||
        typeof row.nickname !== "string" ||
        !Number.isFinite(row.offerings) ||
        !Number.isFinite(row.kills) ||
        !Number.isFinite(row.score))
        return null;
    return {
        memberId: row.memberId,
        nickname: row.nickname,
        memberBadge: true,
        offerings: Math.max(0, Math.floor(row.offerings)),
        kills: Math.max(0, Math.floor(row.kills)),
        score: Math.max(0, Math.floor(row.score)),
    };
}
export function normalizeRoundMemberStat(value) {
    if (!value || typeof value !== "object")
        return null;
    const stat = value;
    if (!Number.isFinite(stat.offerings) ||
        !Number.isFinite(stat.kills) ||
        !Number.isFinite(stat.scoreReachedAt))
        return null;
    return {
        offerings: Math.max(0, Math.floor(stat.offerings)),
        kills: Math.max(0, Math.floor(stat.kills)),
        scoreReachedAt: Number(stat.scoreReachedAt),
    };
}
//# sourceMappingURL=round-state.js.map