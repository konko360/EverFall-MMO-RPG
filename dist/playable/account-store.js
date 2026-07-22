import { createHash, randomBytes, scryptSync, timingSafeEqual, } from "node:crypto";
const TOKEN_LIFETIME_MS = 24 * 3_600_000;
const MEMBER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export class AccountStore {
    accounts;
    accountIds;
    constructor(accounts = {}) {
        this.accounts = accounts;
        this.accountIds = {};
        for (const account of Object.values(this.accounts)) {
            const accountId = normalizeAccountId(account.accountId ?? "");
            if (!accountId || this.accountIds[accountId]) {
                delete account.accountId;
                continue;
            }
            account.accountId = accountId;
            this.accountIds[accountId] = account.memberId;
        }
    }
    register(nickname, accountId, password, now = Date.now()) {
        const safeName = normalizeNickname(nickname);
        const safeAccountId = normalizeAccountId(accountId);
        if (!safeName || !safeAccountId || password.length < 12)
            return { ok: false, error: "invalid_registration" };
        if (this.accountIds[safeAccountId])
            return { ok: false, error: "account_id_taken" };
        const memberId = this.newMemberId();
        const passwordSalt = randomBytes(16).toString("hex");
        this.accounts[memberId] = {
            memberId,
            nickname: safeName,
            accountId: safeAccountId,
            passwordSalt,
            passwordHash: passwordDigest(password, passwordSalt),
            tokens: [],
            friends: [],
            incoming: [],
            outgoing: [],
            blocked: [],
        };
        this.accountIds[safeAccountId] = memberId;
        return this.issue(this.accounts[memberId], now);
    }
    login(accountId, password, now = Date.now()) {
        const memberId = this.accountIds[normalizeAccountId(accountId) ?? ""];
        const account = memberId ? this.accounts[memberId] : undefined;
        if (!account || !validPassword(account, password))
            return { ok: false, error: "invalid_credentials" };
        return this.issue(account, now);
    }
    claimAccountId(memberId, accountId) {
        const account = this.accounts[memberId];
        if (!account)
            return { ok: false, error: "not_found" };
        if (account.accountId)
            return { ok: false, error: "not_claimable" };
        const normalized = normalizeAccountId(accountId);
        if (!normalized)
            return { ok: false, error: "invalid_account_id" };
        if (this.accountIds[normalized])
            return { ok: false, error: "account_id_taken" };
        account.accountId = normalized;
        this.accountIds[normalized] = memberId;
        return { ok: true };
    }
    resume(token, now = Date.now()) {
        const hash = tokenDigest(token);
        for (const account of Object.values(this.accounts)) {
            account.tokens = account.tokens.filter((entry) => entry.expiresAt > now);
            if (!account.tokens.some((entry) => entry.hash === hash))
                continue;
            return { ok: true, member: authenticatedProfile(account), token };
        }
        return { ok: false, error: "invalid_token" };
    }
    profile(memberId) {
        const account = this.accounts[memberId];
        return account ? profile(account) : undefined;
    }
    get totalAccounts() {
        return Object.keys(this.accounts).length;
    }
    authenticatedProfile(memberId) {
        const account = this.accounts[memberId];
        return account ? authenticatedProfile(account) : undefined;
    }
    findMembers(nickname) {
        const needle = normalizeNickname(nickname).toLocaleLowerCase();
        if (!needle)
            return [];
        return Object.values(this.accounts)
            .filter((account) => account.nickname.toLocaleLowerCase().includes(needle))
            .map(profile)
            .sort((a, b) => a.nickname.localeCompare(b.nickname) || a.memberId.localeCompare(b.memberId));
    }
    adminFind(query) {
        const nicknameNeedle = normalizeNickname(query).toLocaleLowerCase();
        const accountIdNeedle = normalizeAccountId(query);
        const memberIdNeedle = String(query).trim().toLocaleUpperCase();
        if (!nicknameNeedle && !accountIdNeedle && !memberIdNeedle)
            return [];
        return Object.values(this.accounts)
            .filter((account) => account.nickname.toLocaleLowerCase().includes(nicknameNeedle) ||
            account.memberId.includes(memberIdNeedle) ||
            account.accountId === accountIdNeedle)
            .map(adminSummary)
            .sort((a, b) => a.nickname.localeCompare(b.nickname) || a.memberId.localeCompare(b.memberId))
            .slice(0, 100);
    }
    revokeTokens(memberId) {
        const account = this.accounts[memberId];
        if (!account)
            return false;
        account.tokens = [];
        return true;
    }
    restoreFromJSON(value) {
        const restored = AccountStore.fromJSON(value);
        for (const memberId of Object.keys(this.accounts))
            delete this.accounts[memberId];
        for (const accountId of Object.keys(this.accountIds))
            delete this.accountIds[accountId];
        Object.assign(this.accounts, restored.accounts);
        Object.assign(this.accountIds, restored.accountIds);
    }
    sendRequest(senderId, recipientId) {
        const pair = this.pair(senderId, recipientId);
        if (!pair.ok)
            return pair;
        const { actor, target } = pair;
        if (this.isBlocked(actor.memberId, target.memberId))
            return { ok: false, error: "blocked" };
        if (!actor.outgoing.includes(target.memberId) && !actor.friends.includes(target.memberId))
            actor.outgoing.push(target.memberId);
        if (!target.incoming.includes(actor.memberId) && !target.friends.includes(actor.memberId))
            target.incoming.push(actor.memberId);
        return { ok: true };
    }
    acceptRequest(recipientId, senderId) {
        const pair = this.pair(recipientId, senderId);
        if (!pair.ok)
            return pair;
        const { actor: recipient, target: sender } = pair;
        if (!recipient.incoming.includes(sender.memberId))
            return { ok: false, error: "not_pending" };
        remove(recipient.incoming, sender.memberId);
        remove(sender.outgoing, recipient.memberId);
        add(recipient.friends, sender.memberId);
        add(sender.friends, recipient.memberId);
        return { ok: true };
    }
    declineRequest(recipientId, senderId) {
        const pair = this.pair(recipientId, senderId);
        if (!pair.ok)
            return pair;
        const { actor: recipient, target: sender } = pair;
        if (!recipient.incoming.includes(sender.memberId))
            return { ok: false, error: "not_pending" };
        remove(recipient.incoming, sender.memberId);
        remove(sender.outgoing, recipient.memberId);
        return { ok: true };
    }
    removeFriend(memberId, friendId) {
        const pair = this.pair(memberId, friendId);
        if (!pair.ok)
            return pair;
        const { actor, target } = pair;
        if (!actor.friends.includes(target.memberId))
            return { ok: false, error: "not_friends" };
        remove(actor.friends, target.memberId);
        remove(target.friends, actor.memberId);
        return { ok: true };
    }
    block(memberId, targetId) {
        const pair = this.pair(memberId, targetId);
        if (!pair.ok)
            return pair;
        const { actor, target } = pair;
        remove(actor.friends, target.memberId);
        remove(target.friends, actor.memberId);
        remove(actor.incoming, target.memberId);
        remove(actor.outgoing, target.memberId);
        remove(target.incoming, actor.memberId);
        remove(target.outgoing, actor.memberId);
        add(actor.blocked, target.memberId);
        return { ok: true };
    }
    unblock(memberId, targetId) {
        const pair = this.pair(memberId, targetId);
        if (!pair.ok)
            return pair;
        remove(pair.actor.blocked, pair.target.memberId);
        return { ok: true };
    }
    canPrivateChat(senderId, recipientId) {
        const sender = this.accounts[senderId];
        const recipient = this.accounts[recipientId];
        return Boolean(sender &&
            recipient &&
            sender.friends.includes(recipientId) &&
            recipient.friends.includes(senderId) &&
            !sender.blocked.includes(recipientId) &&
            !recipient.blocked.includes(senderId));
    }
    socialSnapshot(memberId, online) {
        const account = this.accounts[memberId];
        if (!account)
            return { friends: [], incoming: [], outgoing: [], blocked: [] };
        return {
            friends: account.friends.flatMap((id) => {
                const entry = this.profile(id);
                return entry ? [{ ...entry, online: online.has(id) }] : [];
            }),
            incoming: account.incoming.flatMap((id) => {
                const entry = this.profile(id);
                return entry ? [entry] : [];
            }),
            outgoing: account.outgoing.flatMap((id) => {
                const entry = this.profile(id);
                return entry ? [entry] : [];
            }),
            blocked: account.blocked.flatMap((id) => {
                const entry = this.profile(id);
                return entry ? [entry] : [];
            }),
        };
    }
    toJSON() {
        return { version: 1, accounts: structuredClone(this.accounts) };
    }
    static fromJSON(value) {
        if (!value || typeof value !== "object")
            return new AccountStore();
        const candidate = value;
        if (candidate.version !== 1 || !candidate.accounts || typeof candidate.accounts !== "object")
            return new AccountStore();
        const accounts = {};
        for (const [memberId, record] of Object.entries(candidate.accounts)) {
            if (!validAccount(memberId, record))
                continue;
            accounts[memberId] = structuredClone(record);
        }
        return new AccountStore(accounts);
    }
    issue(account, now) {
        const token = randomBytes(32).toString("base64url");
        account.tokens = account.tokens.filter((entry) => entry.expiresAt > now);
        account.tokens.push({ hash: tokenDigest(token), expiresAt: now + TOKEN_LIFETIME_MS });
        return { ok: true, member: authenticatedProfile(account), token };
    }
    pair(actorId, targetId) {
        const actor = this.accounts[actorId];
        const target = this.accounts[targetId];
        if (!actor || !target)
            return { ok: false, error: "not_found" };
        if (actor.memberId === target.memberId)
            return { ok: false, error: "self" };
        return { ok: true, actor, target };
    }
    isBlocked(firstId, secondId) {
        return Boolean(this.accounts[firstId]?.blocked.includes(secondId) ||
            this.accounts[secondId]?.blocked.includes(firstId));
    }
    newMemberId() {
        let memberId = "";
        do {
            memberId = `EF-${Array.from({ length: 4 }, () => MEMBER_ALPHABET[randomBytes(1)[0] % MEMBER_ALPHABET.length]).join("")}`;
        } while (this.accounts[memberId]);
        return memberId;
    }
}
function profile(account) {
    return { memberId: account.memberId, nickname: account.nickname, memberBadge: true };
}
function authenticatedProfile(account) {
    return {
        ...profile(account),
        ...(account.accountId ? { accountId: account.accountId } : {}),
        needsAccountIdClaim: !account.accountId,
    };
}
function adminSummary(account) {
    return {
        memberId: account.memberId,
        nickname: account.nickname,
        ...(account.accountId ? { accountId: account.accountId } : {}),
    };
}
function normalizeNickname(value) {
    return String(value).trim().replace(/\s+/g, " ").slice(0, 20);
}
function normalizeAccountId(value) {
    const normalized = String(value).trim().toLocaleLowerCase();
    return /^[a-z0-9][a-z0-9_-]{2,23}$/.test(normalized) ? normalized : null;
}
function passwordDigest(password, salt) {
    return scryptSync(password, salt, 64).toString("hex");
}
function validPassword(account, password) {
    const expected = Buffer.from(account.passwordHash, "hex");
    const actual = Buffer.from(passwordDigest(password, account.passwordSalt), "hex");
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function tokenDigest(token) {
    return createHash("sha256").update(token).digest("hex");
}
function add(values, value) {
    if (!values.includes(value))
        values.push(value);
}
function remove(values, value) {
    const index = values.indexOf(value);
    if (index >= 0)
        values.splice(index, 1);
}
function validAccount(memberId, record) {
    if (!record || typeof record !== "object")
        return false;
    const account = record;
    return (account.memberId === memberId &&
        typeof account.nickname === "string" &&
        (account.accountId === undefined || normalizeAccountId(account.accountId) === account.accountId) &&
        typeof account.passwordSalt === "string" &&
        typeof account.passwordHash === "string" &&
        Array.isArray(account.tokens) &&
        Array.isArray(account.friends) &&
        Array.isArray(account.incoming) &&
        Array.isArray(account.outgoing) &&
        Array.isArray(account.blocked));
}
//# sourceMappingURL=account-store.js.map