import { randomUUID } from "node:crypto";
import { CLASS_STATS, ALTARS, GAME_TICK_MS, MONSTER_STATS, NPCS, LANDMARKS, isBlocked, safeMove, ZONES, } from "./world.js";
import { ALL_SHOP_ITEMS, derivedStats, EQUIPMENT_SLOTS, inventoryProjection, ITEM_CATALOG, makeItem, SHOP_INVENTORIES, starterWeapon, } from "./items.js";
import { createDefaultWardState, wardSnapshot } from "./ward-state.js";
const PLAYER_RADIUS = 18;
const MONSTER_RADIUS = 18;
const LOOT_PICKUP_RADIUS = 34;
const INTERACT_RADIUS = 68;
const MONSTER_RESPAWN_MS = 8_000;
const PLAYER_ATTACK_COOLDOWN_MS = {
    knight: 540,
    ranger: 680,
    mage: 680,
};
const POISON_DURATION_MS = 8_000;
const MAX_POISON_DURATION_MS = 24_000;
const POISON_TICK_MS = 2_000;
const POISON_IMMUNITY_MS = 4_000;
const MAX_POISON_STACKS = 3;
const TRAVEL_RATION_DURATION_MS = 15_000;
const MAX_TRAVEL_RATION_STACKS = 20;
const MAX_TRAVEL_RATION_DURATION_MS = TRAVEL_RATION_DURATION_MS * MAX_TRAVEL_RATION_STACKS;
const PLAYER_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
export function normalizePlayerColor(value) {
    if (typeof value !== "string")
        return null;
    const color = value.trim().toLowerCase();
    return PLAYER_COLOR_PATTERN.test(color) ? color : null;
}
export function crystalDropChance(elite, zone) {
    if (elite)
        return 0.45;
    const regionalBonus = Math.max(0, ZONES[zone].levelBand[0] - 1) * 0.002;
    return Math.min(0.2, 0.12 + regionalBonus);
}
class SeededRandom {
    state;
    constructor(seed) {
        this.state = seed >>> 0;
    }
    next() {
        let value = this.state;
        value ^= value << 13;
        value ^= value >>> 17;
        value ^= value << 5;
        this.state = value >>> 0;
        return this.state / 0xffffffff;
    }
    range(min, max) {
        return min + (max - min) * this.next();
    }
}
export class PlayableSimulation {
    players = new Map();
    monsters = new Map();
    projectiles = new Map();
    loot = new Map();
    random;
    tickNumber = 0;
    eventNumber = 0;
    events = [];
    roundFacts = [];
    roundFrozen = false;
    wardState;
    constructor(seed = 0x0e7fa11, wardState = createDefaultWardState()) {
        this.random = new SeededRandom(seed);
        this.wardState = wardState;
        this.seedWorld();
    }
    get tick() {
        return this.tickNumber;
    }
    drainRoundFacts() {
        return this.roundFacts.splice(0);
    }
    setRoundFrozen(frozen) {
        this.roundFrozen = frozen;
        if (frozen)
            for (const player of this.players.values())
                player.input = emptyInput();
    }
    resetWorldRound() {
        this.monsters.clear();
        this.projectiles.clear();
        this.loot.clear();
        this.events.length = 0;
        this.roundFacts.length = 0;
        this.wardState = createDefaultWardState();
        this.seedWorld();
        const spawn = ZONES.meadow;
        for (const player of this.players.values()) {
            player.zone = "meadow";
            player.x = spawn.spawnX;
            player.y = spawn.spawnY;
            player.spawnX = spawn.spawnX;
            player.spawnY = spawn.spawnY;
            player.vx = 0;
            player.vy = 0;
            player.knockbackX = 0;
            player.knockbackY = 0;
            player.attackCooldownUntil = 0;
            player.skillCooldownUntil = 0;
            player.invulnerableUntil = Date.now() + 1_000;
            player.deadUntil = 0;
            player.lifeState = "alive";
            player.input = emptyInput();
            player.inventory = player.inventory.filter((item) => item.itemId !== "crystal");
            this.recalculate(player);
            player.hp = player.maxHp;
            player.mana = player.maxMana;
            this.syncLegacy(player);
        }
    }
    addPlayer(id, rawName, classId, saved) {
        const stats = CLASS_STATS[classId];
        const name = rawName.trim().slice(0, 20) || "Wanderer";
        const zone = saved?.zone ?? "meadow";
        const zoneDefinition = ZONES[zone];
        const needsLayoutMigration = (saved?.version ?? 0) < zoneDefinition.layoutVersion ||
            !Number.isFinite(saved?.x) ||
            !Number.isFinite(saved?.y) ||
            isBlocked(zone, saved?.x ?? zoneDefinition.spawnX, saved?.y ?? zoneDefinition.spawnY, 24);
        const existing = this.players.get(id);
        if (existing)
            return existing;
        const legacyInventory = saved?.inventory?.filter((x) => ITEM_CATALOG[x.itemId]) ??
            [
                ...((saved?.potions ?? 2) > 0
                    ? [makeItem("potion", saved?.potions ?? 2)]
                    : []),
                ...((saved?.crystals ?? 0) > 0
                    ? [makeItem("crystal", saved?.crystals ?? 0)]
                    : []),
                makeItem(starterWeapon[classId]),
            ].flat();
        const classLoadouts = structuredClone(saved?.classLoadouts ?? {});
        if (!classLoadouts[classId])
            classLoadouts[classId] = {
                equipment: structuredClone(saved?.equipment ?? {}),
            };
        const player = {
            id,
            name,
            classId,
            ...(normalizePlayerColor(saved?.color)
                ? { color: normalizePlayerColor(saved?.color) }
                : {}),
            zone,
            x: needsLayoutMigration
                ? zoneDefinition.spawnX
                : (saved?.x ?? zoneDefinition.spawnX),
            y: needsLayoutMigration
                ? zoneDefinition.spawnY
                : (saved?.y ?? zoneDefinition.spawnY),
            spawnX: zoneDefinition.spawnX,
            spawnY: zoneDefinition.spawnY,
            vx: 0,
            vy: 0,
            knockbackX: 0,
            knockbackY: 0,
            facing: 0,
            hp: stats.maxHp + Math.max(0, (saved?.level ?? 1) - 1) * 12,
            maxHp: stats.maxHp + Math.max(0, (saved?.level ?? 1) - 1) * 12,
            mana: stats.maxMana + Math.max(0, (saved?.level ?? 1) - 1) * 5,
            maxMana: stats.maxMana + Math.max(0, (saved?.level ?? 1) - 1) * 5,
            level: saved?.level ?? 1,
            xp: saved?.xp ?? 0,
            xpToNext: saved?.xpToNext ?? 100,
            gold: saved?.gold ?? 15,
            potions: saved?.potions ?? 2,
            crystals: saved?.crystals ?? 0,
            inventory: structuredClone(legacyInventory),
            equipment: structuredClone(saved?.equipment ?? {}),
            classLoadouts,
            derived: { attack: 0, armor: 0, health: 0, mana: 0, speed: 0 },
            attackCooldownUntil: 0,
            skillCooldownUntil: 0,
            invulnerableUntil: Date.now() + 1_000,
            deadUntil: 0,
            poison: normalizePoison(saved?.poison),
            travelRationUntil: Math.max(0, Number(saved?.travelRationUntil) || 0),
            lifeState: saved?.lifeState === "defeated" ? "defeated" : "alive",
            lastSeenAt: Date.now(),
            input: emptyInput(),
            quest: saved?.quest ?? {
                slimeKills: 0,
                slimeQuestComplete: false,
                ruinsVisited: false,
                ruinsQuestComplete: false,
            },
            discoveredLore: (saved?.discoveredLore ?? []).filter((zoneId) => zoneId in ZONES),
        };
        this.recalculate(player);
        this.players.set(id, player);
        this.emit({
            type: "system",
            playerId: id,
            zone,
            text: `${name} entered ${zoneDefinition.name}.`,
        });
        return player;
    }
    removePlayer(id) {
        const player = this.players.get(id);
        if (!player)
            return null;
        this.players.delete(id);
        this.emit({
            type: "system",
            playerId: id,
            zone: player.zone,
            text: `${player.name} left the world.`,
        });
        return this.toSavedPlayer(player);
    }
    discardPlayer(id) {
        return this.players.delete(id);
    }
    toSavedPlayer(player) {
        return {
            version: 6,
            name: player.name,
            classId: player.classId,
            ...(player.color ? { color: player.color } : {}),
            level: player.level,
            xp: player.xp,
            xpToNext: player.xpToNext,
            gold: player.gold,
            potions: player.potions,
            crystals: player.crystals,
            inventory: structuredClone(player.inventory),
            equipment: structuredClone(player.equipment),
            classLoadouts: {
                ...structuredClone(player.classLoadouts),
                [player.classId]: { equipment: structuredClone(player.equipment) },
            },
            quest: structuredClone(player.quest),
            discoveredLore: [...player.discoveredLore],
            zone: player.zone,
            x: player.x,
            y: player.y,
            savedAt: Date.now(),
            poison: structuredClone(player.poison),
            travelRationUntil: player.travelRationUntil,
            lifeState: player.lifeState === "defeated" ? "defeated" : "alive",
        };
    }
    setInput(playerId, input) {
        const player = this.players.get(playerId);
        if (!player || this.roundFrozen || this.isDead(player))
            return;
        player.input = {
            up: Boolean(input.up),
            down: Boolean(input.down),
            left: Boolean(input.left),
            right: Boolean(input.right),
            sprint: Boolean(input.sprint),
            aimX: finite(input.aimX, player.x),
            aimY: finite(input.aimY, player.y),
            seq: Math.max(player.input.seq, Math.floor(finite(input.seq, player.input.seq))),
        };
        player.lastSeenAt = Date.now();
    }
    basicAttack(playerId, now = Date.now()) {
        const player = this.players.get(playerId);
        if (this.roundFrozen ||
            !player ||
            this.isDead(player, now) ||
            player.attackCooldownUntil > now)
            return false;
        const stats = CLASS_STATS[player.classId];
        const levelDamage = stats.attackDamage + (player.level - 1) * 3 + player.derived.attack;
        player.attackCooldownUntil = now + PLAYER_ATTACK_COOLDOWN_MS[player.classId];
        const direction = normalized(player.input.aimX - player.x, player.input.aimY - player.y, Math.cos(player.facing), Math.sin(player.facing));
        player.facing = Math.atan2(direction.y, direction.x);
        if (player.classId === "knight") {
            this.emit({
                type: "effect",
                playerId,
                zone: player.zone,
                x: player.x + direction.x * 26,
                y: player.y + direction.y * 26,
                effect: "slash",
            });
            this.damageMonstersInArc(player, direction, 58, Math.PI * 0.65, levelDamage, now);
            return true;
        }
        const kind = player.classId === "ranger" ? "arrow" : "orb";
        const speed = player.classId === "ranger" ? 520 : 390;
        const projectile = {
            id: randomUUID(),
            ownerId: playerId,
            zone: player.zone,
            x: player.x + direction.x * 24,
            y: player.y + direction.y * 24,
            vx: direction.x * speed,
            vy: direction.y * speed,
            radius: player.classId === "ranger" ? 7 : 11,
            damage: levelDamage,
            kind,
            expiresAt: now + 1_700,
            pierce: 0,
        };
        this.projectiles.set(projectile.id, projectile);
        this.emit({
            type: "effect",
            playerId,
            zone: player.zone,
            x: projectile.x,
            y: projectile.y,
            effect: kind,
        });
        return true;
    }
    useSkill(playerId, now = Date.now()) {
        const player = this.players.get(playerId);
        if (this.roundFrozen ||
            !player ||
            this.isDead(player, now) ||
            player.skillCooldownUntil > now)
            return false;
        const manaCost = player.classId === "knight" ? 18 : player.classId === "ranger" ? 22 : 30;
        if (player.mana < manaCost) {
            this.emit({ type: "system", playerId, text: "Not enough mana." });
            return false;
        }
        player.mana -= manaCost;
        player.skillCooldownUntil = now + PLAYER_ATTACK_COOLDOWN_MS[player.classId];
        if (player.classId === "knight") {
            this.emit({
                type: "effect",
                playerId,
                zone: player.zone,
                x: player.x,
                y: player.y,
                effect: "whirlwind",
            });
            this.damageMonstersInRadius(player, player.x, player.y, 95, 34 + player.level * 4, now);
            return true;
        }
        if (player.classId === "ranger") {
            const base = Math.atan2(player.input.aimY - player.y, player.input.aimX - player.x);
            for (const offset of [-0.18, 0, 0.18]) {
                const angle = base + offset;
                const projectile = {
                    id: randomUUID(),
                    ownerId: playerId,
                    zone: player.zone,
                    x: player.x + Math.cos(angle) * 24,
                    y: player.y + Math.sin(angle) * 24,
                    vx: Math.cos(angle) * 560,
                    vy: Math.sin(angle) * 560,
                    radius: 7,
                    damage: 20 + player.level * 3,
                    kind: "arrow",
                    expiresAt: now + 1_700,
                    pierce: 1,
                };
                this.projectiles.set(projectile.id, projectile);
            }
            this.emit({
                type: "effect",
                playerId,
                zone: player.zone,
                x: player.x,
                y: player.y,
                effect: "fan",
            });
            return true;
        }
        this.emit({
            type: "effect",
            playerId,
            zone: player.zone,
            x: player.x,
            y: player.y,
            effect: "nova",
        });
        this.damageMonstersInRadius(player, player.x, player.y, 145, 30 + player.level * 5, now);
        player.hp = Math.min(player.maxHp, player.hp + 12 + player.level * 2);
        this.emit({
            type: "heal",
            playerId,
            zone: player.zone,
            amount: 12 + player.level * 2,
            x: player.x,
            y: player.y,
            effect: "heal",
            sourceId: "nova",
        });
        return true;
    }
    usePotion(playerId, now = Date.now()) {
        const player = this.players.get(playerId);
        if (this.roundFrozen ||
            !player ||
            this.isDead(player, now) ||
            player.potions <= 0 ||
            player.hp >= player.maxHp)
            return false;
        const stack = player.inventory.find((x) => x.itemId === "potion");
        if (!stack)
            return false;
        stack.quantity -= 1;
        if (stack.quantity <= 0)
            player.inventory = player.inventory.filter((x) => x !== stack);
        this.syncLegacy(player);
        const amount = Math.min(player.maxHp - player.hp, 55 + player.level * 5);
        player.hp += amount;
        this.emit({
            type: "heal",
            playerId,
            zone: player.zone,
            amount,
            x: player.x,
            y: player.y,
            effect: "heal",
            sourceId: "potion",
        });
        return true;
    }
    interact(playerId, now = Date.now()) {
        const player = this.players.get(playerId);
        if (this.roundFrozen || !player || this.isDead(player, now))
            return { ok: false, message: "You cannot interact right now." };
        const landmark = LANDMARKS[player.zone];
        if (distance(player.x, player.y, landmark.loreX, landmark.loreY) <=
            INTERACT_RADIUS) {
            const discovered = !player.discoveredLore.includes(player.zone);
            const rewardXp = discovered
                ? 40 + ZONES[player.zone].levelBand[0] * 3
                : 0;
            if (discovered) {
                player.discoveredLore.push(player.zone);
                this.gainXp(player, rewardXp);
                this.emit({
                    type: "quest",
                    playerId,
                    zone: player.zone,
                    messageKey: "event.loreDiscovered",
                    params: { zone: player.zone, xp: rewardXp },
                    text: `Regional Memory discovered: ${ZONES[player.zone].name}. +${rewardXp} XP`,
                });
            }
            return {
                ok: true,
                message: discovered
                    ? `Regional Memory discovered. +${rewardXp} XP`
                    : "Regional Memory opened.",
                loreId: player.zone,
                discovered,
                rewardXp,
            };
        }
        const altar = ALTARS.filter((candidate) => candidate.zone === player.zone)
            .map((candidate) => ({
            altar: candidate,
            distance: distance(player.x, player.y, candidate.x, candidate.y),
        }))
            .filter((entry) => entry.distance <= INTERACT_RADIUS)
            .sort((a, b) => a.distance - b.distance)[0]?.altar;
        if (altar)
            return this.offerCrystal(playerId, altar.id, now);
        const nearby = NPCS.filter((npc) => npc.zone === player.zone)
            .map((npc) => ({
            npc,
            distance: distance(player.x, player.y, npc.x, npc.y),
        }))
            .filter((entry) => entry.distance <= INTERACT_RADIUS)
            .sort((a, b) => a.distance - b.distance)[0]?.npc;
        if (!nearby)
            return { ok: false, message: "Nothing nearby to interact with." };
        if (nearby.kind === "shrine") {
            const healed = player.maxHp - player.hp;
            player.hp = player.maxHp;
            player.mana = player.maxMana;
            player.spawnX = nearby.x;
            player.spawnY = nearby.y;
            player.invulnerableUntil = now + 1_200;
            this.emit({
                type: "heal",
                playerId,
                zone: player.zone,
                amount: healed,
                x: player.x,
                y: player.y,
                effect: "heal",
                sourceId: "shrine",
            });
            return {
                ok: true,
                message: `${nearby.label} restored you and became your respawn point.`,
            };
        }
        if (nearby.kind === "merchant") {
            return {
                ok: true,
                message: `${nearby.label}: Browse freely, adventurer.`,
                shopItems: SHOP_INVENTORIES[nearby.shopId ?? "general_goods"] ?? [],
            };
        }
        const targetZone = nearby.targetZone;
        if (!targetZone)
            return { ok: false, message: "The portal is dormant." };
        const target = ZONES[targetZone];
        player.zone = targetZone;
        player.x = target.spawnX;
        player.y = target.spawnY;
        player.spawnX = target.spawnX;
        player.spawnY = target.spawnY;
        player.invulnerableUntil = now + 1_500;
        if (targetZone === "ruins" && !player.quest.ruinsQuestComplete) {
            player.quest.ruinsVisited = true;
            player.quest.ruinsQuestComplete = true;
            player.gold += 30;
            this.emit({
                type: "quest",
                playerId,
                zone: targetZone,
                text: "Quest complete: Enter the Ashen Ruins. Reward: 30 gold.",
            });
        }
        this.emit({
            type: "system",
            playerId,
            zone: targetZone,
            text: `${player.name} traveled to ${target.name}.`,
        });
        return {
            ok: true,
            message: `Entered ${target.name}.`,
            changedZone: targetZone,
        };
    }
    tickSimulation(now = Date.now(), dtMs = GAME_TICK_MS) {
        if (this.roundFrozen)
            return;
        this.tickNumber += 1;
        const dt = Math.min(0.1, Math.max(0, dtMs / 1000));
        this.resolvePlayerOverlaps();
        for (const player of this.players.values()) {
            this.tickPlayer(player, now, dt);
            this.tickPoison(player, now);
        }
        this.resolvePlayerOverlaps();
        for (const monster of this.monsters.values())
            this.tickMonster(monster, now, dt);
        for (const projectile of [...this.projectiles.values()])
            this.tickProjectile(projectile, now, dt);
        this.tickLoot(now);
        this.events.splice(0, Math.max(0, this.events.length - 160));
    }
    snapshotFor(playerId, lastEventId = 0, now = Date.now()) {
        const self = this.players.get(playerId);
        if (!self)
            return null;
        const zone = self.zone;
        return {
            type: "snapshot",
            tick: this.tickNumber,
            now,
            selfId: playerId,
            zone,
            zoneName: ZONES[zone].name,
            wards: wardSnapshot(this.wardState),
            players: [...this.players.values()]
                .filter((player) => player.zone === zone)
                .map((player) => this.snapshotPlayer(player, now)),
            monsters: [...this.monsters.values()]
                .filter((monster) => monster.zone === zone)
                .map((monster) => ({
                ...monster,
                dead: monster.hp <= 0,
                respawnMs: Math.max(0, monster.respawnAt - now),
            })),
            projectiles: [...this.projectiles.values()]
                .filter((projectile) => projectile.zone === zone)
                .map((projectile) => ({ ...projectile })),
            loot: [...this.loot.values()]
                .filter((item) => item.zone === zone)
                .map((item) => ({ ...item })),
            events: this.events.filter((event) => event.id > lastEventId &&
                (event.zone === undefined || event.zone === zone) &&
                (event.playerId === undefined ||
                    event.playerId === playerId ||
                    event.x !== undefined)),
        };
    }
    offerCrystal(playerId, altarId, now = Date.now()) {
        const player = this.players.get(playerId);
        const altar = ALTARS.find((candidate) => candidate.id === altarId);
        if (this.roundFrozen)
            return { ok: false, message: "The world is settling into a new round." };
        if (!player || this.isDead(player, now))
            return {
                ok: false,
                message: "You cannot make an offering while defeated.",
            };
        if (!altar || altar.zone !== player.zone)
            return { ok: false, message: "That altar is beyond your reach." };
        if (distance(player.x, player.y, altar.x, altar.y) > INTERACT_RADIUS)
            return { ok: false, message: "Move closer to the offering altar." };
        const state = this.wardState.altars[altar.id];
        if (!state || state.activated)
            return { ok: false, message: "This altar is already awakened.", altarId };
        const crystal = player.inventory.find((item) => item.itemId === "crystal" && item.quantity > 0);
        if (!crystal)
            return { ok: false, message: "A Relic Crystal is required.", altarId };
        crystal.quantity -= 1;
        if (crystal.quantity <= 0)
            player.inventory = player.inventory.filter((item) => item !== crystal);
        this.syncLegacy(player);
        state.activated = true;
        this.roundFacts.push({ type: "offering", playerId, at: now });
        state.activatedBy = player.id;
        state.activatedAt = now;
        const altarCount = ALTARS.filter((candidate) => candidate.zone === altar.zone).filter((candidate) => this.wardState.altars[candidate.id]?.activated).length;
        this.emit({
            type: "altar-activated",
            playerId: player.id,
            zone: altar.zone,
            altarId: altar.id,
            zoneCount: altarCount,
            x: altar.x,
            y: altar.y,
            text: `${player.name} awakened an offering altar (${altarCount}/6).`,
        });
        let wardRestored = false;
        if (altarCount === 6 &&
            !this.wardState.restoredZones.includes(altar.zone)) {
            this.wardState.restoredZones.push(altar.zone);
            wardRestored = true;
            for (const witness of this.players.values())
                if (witness.zone === altar.zone && witness.lifeState === "alive")
                    witness.invulnerableUntil = Math.max(witness.invulnerableUntil, now + 6_200);
            this.emit({
                type: "ward-restored",
                playerId: player.id,
                zone: altar.zone,
                zoneCount: 6,
                restoredCount: this.wardState.restoredZones.length,
                x: ZONES[altar.zone].ritualX,
                y: ZONES[altar.zone].ritualY,
                text: `${ZONES[altar.zone].name} ward restored.`,
            });
        }
        if (this.wardState.restoredZones.length === Object.keys(ZONES).length &&
            !this.wardState.worldPurified) {
            this.wardState.worldPurified = true;
            this.wardState.purifiedAt = now;
            this.emit({
                type: "world-purified",
                restoredCount: this.wardState.restoredZones.length,
                text: "All ten wards blaze again. Everfall is restored.",
            });
        }
        return {
            ok: true,
            message: wardRestored
                ? `${ZONES[altar.zone].name} ward restored!`
                : `Offering accepted (${altarCount}/6).`,
            altarId,
            altarCount,
            wardRestored,
            worldPurified: this.wardState.worldPurified,
        };
    }
    collidablePlayers(player) {
        return [...this.players.values()].filter((candidate) => candidate !== player &&
            candidate.zone === player.zone &&
            candidate.lifeState === "alive" &&
            candidate.hp > 0);
    }
    sweepPlayerMotion(player, startX, startY, nextX, nextY) {
        const moveX = nextX - startX;
        const moveY = nextY - startY;
        const moveLengthSquared = moveX * moveX + moveY * moveY;
        if (moveLengthSquared <= 1e-12)
            return { x: startX, y: startY };
        const minimumDistance = PLAYER_RADIUS * 2;
        let allowed = 1;
        for (const other of this.collidablePlayers(player)) {
            const relativeX = startX - other.x;
            const relativeY = startY - other.y;
            const separationSquared = relativeX * relativeX + relativeY * relativeY;
            const clearance = separationSquared - minimumDistance * minimumDistance;
            const directionDot = relativeX * moveX + relativeY * moveY;
            if (clearance <= 1e-6) {
                if (directionDot >= 0)
                    continue;
                allowed = 0;
                continue;
            }
            const discriminant = directionDot * directionDot - moveLengthSquared * clearance;
            if (discriminant < 0)
                continue;
            const contact = (-directionDot - Math.sqrt(discriminant)) / moveLengthSquared;
            if (contact < 0 || contact > allowed)
                continue;
            allowed = Math.max(0, contact - 1e-5);
        }
        return {
            x: startX + moveX * allowed,
            y: startY + moveY * allowed,
        };
    }
    movePlayerWithCollisions(player, nextX, nextY) {
        const worldMovedX = safeMove(player.zone, player.x, player.y, nextX, player.y, PLAYER_RADIUS);
        const movedX = this.sweepPlayerMotion(player, player.x, player.y, worldMovedX.x, player.y);
        const worldMovedY = safeMove(player.zone, movedX.x, movedX.y, movedX.x, nextY, PLAYER_RADIUS);
        return this.sweepPlayerMotion(player, movedX.x, movedX.y, movedX.x, worldMovedY.y);
    }
    resolvePlayerOverlaps() {
        const minimumDistance = PLAYER_RADIUS * 2;
        for (let iteration = 0; iteration < 4; iteration += 1) {
            let resolvedAny = false;
            const players = [...this.players.values()].filter((player) => player.lifeState === "alive" && player.hp > 0);
            for (let firstIndex = 0; firstIndex < players.length; firstIndex += 1) {
                const first = players[firstIndex];
                for (let secondIndex = firstIndex + 1; secondIndex < players.length; secondIndex += 1) {
                    const second = players[secondIndex];
                    if (first.zone !== second.zone)
                        continue;
                    let dx = second.x - first.x;
                    let dy = second.y - first.y;
                    let separation = Math.hypot(dx, dy);
                    if (separation >= minimumDistance - 1e-6)
                        continue;
                    if (separation <= 1e-6) {
                        dx = first.id.localeCompare(second.id) <= 0 ? 1 : -1;
                        dy = 0;
                        separation = 1;
                    }
                    const normalX = dx / separation;
                    const normalY = dy / separation;
                    const correction = (minimumDistance - Math.min(separation, minimumDistance)) / 2 +
                        0.001;
                    const firstMoved = safeMove(first.zone, first.x, first.y, first.x - normalX * correction, first.y - normalY * correction, PLAYER_RADIUS);
                    const secondMoved = safeMove(second.zone, second.x, second.y, second.x + normalX * correction, second.y + normalY * correction, PLAYER_RADIUS);
                    first.x = firstMoved.x;
                    first.y = firstMoved.y;
                    second.x = secondMoved.x;
                    second.y = secondMoved.y;
                    resolvedAny = true;
                }
            }
            if (!resolvedAny)
                break;
        }
    }
    tickPlayer(player, now, dt) {
        if (this.isDead(player)) {
            player.vx = 0;
            player.vy = 0;
            player.input = emptyInput();
            return;
        }
        let dx = Number(player.input.right) - Number(player.input.left);
        let dy = Number(player.input.down) - Number(player.input.up);
        const magnitude = Math.hypot(dx, dy);
        if (magnitude > 0) {
            dx /= magnitude;
            dy /= magnitude;
            player.facing = Math.atan2(dy, dx);
        }
        const speed = (CLASS_STATS[player.classId].speed + player.derived.speed) *
            (player.input.sprint ? 1.65 : 1) *
            (player.travelRationUntil > now ? 2 : 1);
        player.vx = dx * speed;
        player.vy = dy * speed;
        const collisionMoved = this.movePlayerWithCollisions(player, player.x + (player.vx + player.knockbackX) * dt, player.y + (player.vy + player.knockbackY) * dt);
        player.x = collisionMoved.x;
        player.y = collisionMoved.y;
        this.decayKnockback(player, dt);
        player.mana = Math.min(player.maxMana, player.mana + 5.5 * dt);
        for (const item of [...this.loot.values()]) {
            if (item.zone !== player.zone ||
                distance(player.x, player.y, item.x, item.y) > LOOT_PICKUP_RADIUS)
                continue;
            this.pickupLoot(player, item);
        }
    }
    activePoisonStacks(player, now) {
        return player.poison.expiresAt > now ? player.poison.stacks : 0;
    }
    tickPoison(player, now) {
        if (this.isDead(player))
            return;
        if (player.poison.expiresAt <= now) {
            if (player.poison.stacks > 0)
                player.poison = {
                    stacks: 0,
                    expiresAt: 0,
                    nextTickAt: 0,
                    immuneUntil: player.poison.immuneUntil,
                };
            return;
        }
        while (player.poison.stacks > 0 && now >= player.poison.nextTickAt) {
            const amount = Math.max(2, Math.ceil(player.maxHp * 0.008) * player.poison.stacks);
            player.hp = Math.max(0, player.hp - amount);
            player.poison.nextTickAt += POISON_TICK_MS;
            this.emit({
                type: "damage",
                playerId: player.id,
                targetId: player.id,
                zone: player.zone,
                amount,
                x: player.x,
                y: player.y,
                sourceId: "poison",
                text: "Poison",
            });
            if (player.hp <= 0) {
                this.killPlayer(player, now, "poison");
                return;
            }
        }
    }
    applyPoison(player, now) {
        if (player.poison.immuneUntil > now || this.isDead(player))
            return;
        player.poison = {
            stacks: Math.min(MAX_POISON_STACKS, player.poison.stacks + 1),
            expiresAt: Math.min(now + MAX_POISON_DURATION_MS, Math.max(now, player.poison.expiresAt) + POISON_DURATION_MS),
            nextTickAt: player.poison.nextTickAt > now
                ? player.poison.nextTickAt
                : now + POISON_TICK_MS,
            immuneUntil: player.poison.immuneUntil,
        };
    }
    isPoisonousMonster(monster) {
        return monster.kind === "slime" || monster.kind === "wraith";
    }
    tickMonster(monster, now, dt) {
        if (monster.hp <= 0) {
            if (now < monster.respawnAt)
                return;
            monster.hp = monster.maxHp;
            monster.x = monster.spawnX;
            monster.y = monster.spawnY;
            monster.targetId = null;
            monster.knockbackX = 0;
            monster.knockbackY = 0;
            return;
        }
        if (Math.hypot(monster.knockbackX, monster.knockbackY) > 0.5) {
            const pushed = safeMove(monster.zone, monster.x, monster.y, monster.x + monster.knockbackX * dt, monster.y + monster.knockbackY * dt, MONSTER_RADIUS);
            monster.x = pushed.x;
            monster.y = pushed.y;
            this.decayKnockback(monster, dt);
        }
        const target = this.findMonsterTarget(monster, now);
        if (!target) {
            const homeDistance = distance(monster.x, monster.y, monster.spawnX, monster.spawnY);
            if (homeDistance > 4) {
                const direction = normalized(monster.spawnX - monster.x, monster.spawnY - monster.y, 0, 0);
                const moved = safeMove(monster.zone, monster.x, monster.y, monster.x + direction.x * monster.speed * 0.45 * dt, monster.y + direction.y * monster.speed * 0.45 * dt, MONSTER_RADIUS);
                monster.x = moved.x;
                monster.y = moved.y;
            }
            return;
        }
        monster.targetId = target.id;
        const targetDistance = distance(monster.x, monster.y, target.x, target.y);
        if (targetDistance > monster.attackRange) {
            const direction = normalized(target.x - monster.x, target.y - monster.y, 0, 0);
            const moved = safeMove(monster.zone, monster.x, monster.y, monster.x + direction.x * monster.speed * dt, monster.y + direction.y * monster.speed * dt, MONSTER_RADIUS);
            monster.x = moved.x;
            monster.y = moved.y;
            return;
        }
        if (monster.attackCooldownUntil <= now && target.invulnerableUntil <= now) {
            monster.attackCooldownUntil = now + (monster.elite ? 950 : 1_150);
            const mitigation = (target.classId === "knight"
                ? 0.72
                : target.classId === "ranger"
                    ? 0.88
                    : 1) *
                (100 / (100 + this.effectiveArmor(target) * 4));
            const amount = Math.max(1, Math.round(monster.damage * mitigation));
            target.hp = Math.max(0, target.hp - amount);
            this.applyKnockback(target, monster.x, monster.y, monster.elite ? 330 : 230);
            this.emit({
                type: "damage",
                playerId: target.id,
                targetId: target.id,
                zone: target.zone,
                amount,
                x: target.x,
                y: target.y,
                effect: "hit",
                sourceId: monster.id,
            });
            if (target.hp <= 0)
                this.killPlayer(target, now, monster.kind);
            else if (this.isPoisonousMonster(monster))
                this.applyPoison(target, now);
        }
    }
    tickProjectile(projectile, now, dt) {
        if (projectile.expiresAt <= now) {
            this.projectiles.delete(projectile.id);
            return;
        }
        const nextX = projectile.x + projectile.vx * dt;
        const nextY = projectile.y + projectile.vy * dt;
        const moved = safeMove(projectile.zone, projectile.x, projectile.y, nextX, nextY, projectile.radius);
        if (moved.x !== nextX || moved.y !== nextY) {
            this.projectiles.delete(projectile.id);
            return;
        }
        projectile.x = moved.x;
        projectile.y = moved.y;
        for (const monster of this.monsters.values()) {
            if (monster.zone !== projectile.zone || monster.hp <= 0)
                continue;
            if (distance(projectile.x, projectile.y, monster.x, monster.y) >
                projectile.radius + MONSTER_RADIUS)
                continue;
            const owner = this.players.get(projectile.ownerId);
            if (owner)
                this.damageMonster(owner, monster, projectile.damage, now);
            projectile.pierce -= 1;
            if (projectile.pierce < 0) {
                this.projectiles.delete(projectile.id);
                return;
            }
        }
    }
    tickLoot(now) {
        for (const item of this.loot.values()) {
            if (item.expiresAt <= now)
                this.loot.delete(item.id);
        }
    }
    findMonsterTarget(monster, now) {
        const current = monster.targetId
            ? this.players.get(monster.targetId)
            : undefined;
        if (current &&
            current.zone === monster.zone &&
            !this.isDead(current, now) &&
            distance(monster.x, monster.y, current.x, current.y) <=
                monster.aggroRange * 1.35)
            return current;
        let best = null;
        let bestDistance = monster.aggroRange;
        for (const player of this.players.values()) {
            if (player.zone !== monster.zone || this.isDead(player, now))
                continue;
            const candidateDistance = distance(monster.x, monster.y, player.x, player.y);
            if (candidateDistance < bestDistance) {
                best = player;
                bestDistance = candidateDistance;
            }
        }
        return best;
    }
    damageMonstersInArc(player, direction, range, arc, damage, now) {
        for (const monster of this.monsters.values()) {
            if (monster.zone !== player.zone || monster.hp <= 0)
                continue;
            const dx = monster.x - player.x;
            const dy = monster.y - player.y;
            const dist = Math.hypot(dx, dy);
            if (dist > range || dist === 0)
                continue;
            const dot = (dx / dist) * direction.x + (dy / dist) * direction.y;
            if (Math.acos(Math.max(-1, Math.min(1, dot))) <= arc / 2)
                this.damageMonster(player, monster, damage, now);
        }
    }
    damageMonstersInRadius(player, x, y, radius, damage, now) {
        for (const monster of this.monsters.values()) {
            if (monster.zone !== player.zone || monster.hp <= 0)
                continue;
            if (distance(x, y, monster.x, monster.y) <= radius)
                this.damageMonster(player, monster, damage, now);
        }
    }
    damageMonster(player, monster, amount, now) {
        if (monster.hp <= 0)
            return;
        const actual = Math.min(monster.hp, Math.max(1, Math.round(amount)));
        monster.hp -= actual;
        monster.targetId = player.id;
        this.applyKnockback(monster, player.x, player.y, player.classId === "knight"
            ? Math.min(430, 250 + actual * 3)
            : Math.min(330, 190 + actual * 2));
        this.emit({
            type: "damage",
            playerId: player.id,
            targetId: monster.id,
            zone: monster.zone,
            amount: actual,
            x: monster.x,
            y: monster.y,
            effect: "hit",
            sourceId: player.id,
        });
        if (monster.hp <= 0)
            this.killMonster(player, monster, now);
    }
    killMonster(player, monster, now) {
        monster.hp = 0;
        monster.knockbackX = 0;
        monster.knockbackY = 0;
        monster.targetId = null;
        this.roundFacts.push({ type: "kill", playerId: player.id, at: now });
        monster.respawnAt =
            now + MONSTER_RESPAWN_MS + Math.floor(this.random.range(0, 2_000));
        const stats = MONSTER_STATS[monster.kind];
        this.gainXp(player, stats.xp + (monster.elite ? 35 : 0));
        this.spawnLoot(monster, now);
        if (monster.kind === "slime" && !player.quest.slimeQuestComplete) {
            player.quest.slimeKills += 1;
            if (player.quest.slimeKills >= 5) {
                player.quest.slimeQuestComplete = true;
                player.gold += 50;
                this.addInventory(player, "potion", 2);
                this.syncLegacy(player);
                this.emit({
                    type: "quest",
                    playerId: player.id,
                    zone: player.zone,
                    text: "Quest complete: Slime Trouble. Reward: 50 gold and 2 potions.",
                });
            }
        }
    }
    spawnLoot(monster, now) {
        const goldAmount = monster.elite
            ? 18 + Math.floor(this.random.range(0, 12))
            : 3 + Math.floor(this.random.range(0, 7));
        this.addLoot(monster.zone, "gold", goldAmount, monster.x + this.random.range(-12, 12), monster.y + this.random.range(-12, 12), now);
        if (this.random.next() < (monster.elite ? 0.75 : 0.18))
            this.addLoot(monster.zone, "potion", 1, monster.x + 18, monster.y - 8, now);
        if (this.random.next() < crystalDropChance(monster.elite, monster.zone))
            this.addLoot(monster.zone, "crystal", 1, monster.x - 16, monster.y + 10, now);
    }
    addLoot(zone, kind, amount, x, y, now) {
        const item = {
            id: randomUUID(),
            zone,
            kind,
            amount,
            x,
            y,
            expiresAt: now + 30_000,
        };
        this.loot.set(item.id, item);
    }
    pickupLoot(player, item) {
        this.loot.delete(item.id);
        if (item.kind === "gold")
            player.gold += item.amount;
        if (item.kind === "potion")
            this.addInventory(player, "potion", item.amount);
        if (item.kind === "crystal")
            this.addInventory(player, "crystal", item.amount);
        this.syncLegacy(player);
        this.emit({
            type: "loot",
            playerId: player.id,
            zone: player.zone,
            amount: item.amount,
            text: `Picked up ${item.amount} ${item.kind}${item.amount === 1 ? "" : "s"}.`,
        });
    }
    gainXp(player, amount) {
        player.xp += amount;
        while (player.xp >= player.xpToNext) {
            player.xp -= player.xpToNext;
            player.level += 1;
            player.xpToNext = Math.round(player.xpToNext * 1.34);
            player.maxHp += 12;
            player.maxMana += 5;
            player.hp = player.maxHp;
            player.mana = player.maxMana;
            player.gold += 12;
            this.emit({
                type: "level-up",
                playerId: player.id,
                zone: player.zone,
                text: `Level ${player.level} reached!`,
                x: player.x,
                y: player.y,
                effect: "level",
            });
        }
    }
    killPlayer(player, now, source) {
        if (this.isDead(player))
            return;
        player.hp = 0;
        player.lifeState = "defeated";
        player.deadUntil = Number.MAX_SAFE_INTEGER;
        player.vx = 0;
        player.vy = 0;
        player.knockbackX = 0;
        player.knockbackY = 0;
        player.poison = { stacks: 0, expiresAt: 0, nextTickAt: 0, immuneUntil: 0 };
        player.travelRationUntil = 0;
        player.input = emptyInput();
        player.inventory = [];
        player.equipment = {};
        player.classLoadouts = {};
        this.syncLegacy(player);
        player.gold = 0;
        this.emit({
            type: "death",
            playerId: player.id,
            zone: player.zone,
            text: `${player.name} was defeated by a ${source}.`,
        });
    }
    isDead(player, _now = Date.now()) {
        return player.lifeState !== "alive";
    }
    revivePlayer(playerId, now = Date.now()) {
        const player = this.players.get(playerId);
        if (this.roundFrozen)
            return { ok: false, message: "The world is settling into a new round." };
        if (!player || player.lifeState !== "defeated")
            return { ok: false, message: "Revival is unavailable." };
        player.lifeState = "respawning";
        player.x = player.spawnX;
        player.y = player.spawnY;
        player.hp = player.maxHp;
        player.mana = player.maxMana;
        player.vx = 0;
        player.vy = 0;
        player.knockbackX = 0;
        player.knockbackY = 0;
        player.poison = { stacks: 0, expiresAt: 0, nextTickAt: 0, immuneUntil: 0 };
        player.travelRationUntil = 0;
        player.input = emptyInput();
        player.deadUntil = 0;
        player.invulnerableUntil = now + 2_000;
        player.lifeState = "alive";
        for (const [id, projectile] of this.projectiles)
            if (projectile.ownerId === player.id)
                this.projectiles.delete(id);
        this.emit({
            type: "system",
            playerId: player.id,
            zone: player.zone,
            text: "Your soul returned at the bound shrine.",
        });
        return { ok: true, message: "Revived at your bound shrine." };
    }
    snapshotPlayer(player, now) {
        const classStats = CLASS_STATS[player.classId];
        return {
            id: player.id,
            name: player.name,
            classId: player.classId,
            color: player.color ?? null,
            zone: player.zone,
            x: player.x,
            y: player.y,
            vx: player.vx,
            vy: player.vy,
            facing: player.facing,
            hp: player.hp,
            maxHp: player.maxHp,
            mana: player.mana,
            maxMana: player.maxMana,
            level: player.level,
            xp: player.xp,
            xpToNext: player.xpToNext,
            gold: player.gold,
            potions: player.potions,
            crystals: player.crystals,
            dead: this.isDead(player, now),
            lifeState: player.lifeState,
            poison: {
                stacks: this.activePoisonStacks(player, now),
                remainingMs: Math.max(0, player.poison.expiresAt - now),
                immuneMs: Math.max(0, player.poison.immuneUntil - now),
            },
            travelRationRemainingMs: Math.max(0, player.travelRationUntil - now),
            attackCooldownMs: Math.max(0, player.attackCooldownUntil - now),
            skillCooldownMs: Math.max(0, player.skillCooldownUntil - now),
            quest: structuredClone(player.quest),
            discoveredLore: [...player.discoveredLore],
            inventory: structuredClone(player.inventory),
            equipment: structuredClone(player.equipment),
            derived: structuredClone(player.derived),
            attributes: {
                attack: classStats.attackDamage +
                    (player.level - 1) * 3 +
                    player.derived.attack,
                armor: classStats.armor + player.derived.armor,
                speed: classStats.speed + player.derived.speed,
            },
        };
    }
    inventoryState(playerId) {
        const p = this.players.get(playerId);
        return p ? inventoryProjection(p, this.nearMerchant(p)?.items ?? []) : null;
    }
    buyItem(playerId, itemId, quantity = 1) {
        const p = this.players.get(playerId), d = ITEM_CATALOG[itemId], shop = p && this.nearMerchant(p);
        quantity = Math.max(1, Math.min(20, Math.floor(quantity)));
        if (this.roundFrozen)
            return this.result(false, "The world is settling into a new round.", p);
        if (p && this.isDead(p))
            return this.result(false, "You cannot trade while defeated.", p);
        if (!p || !d || !ALL_SHOP_ITEMS.includes(itemId))
            return this.result(false, "Item unavailable.", p);
        if (!shop)
            return this.result(false, "Move closer to a merchant.", p);
        if (!shop.items.includes(itemId))
            return this.result(false, "This merchant does not stock that item.", p);
        if (d.classId && d.classId !== p.classId)
            return this.result(false, "That item belongs to another calling.", p);
        if (p.gold < d.buyPrice * quantity)
            return this.result(false, "Not enough gold.", p);
        if (!this.addInventory(p, itemId, quantity))
            return this.result(false, "Your satchel is full.", p);
        p.gold -= d.buyPrice * quantity;
        this.syncLegacy(p);
        return this.result(true, `Purchased ${d.name}.`, p);
    }
    sellItem(playerId, instanceId, quantity = 1) {
        const p = this.players.get(playerId);
        if (this.roundFrozen)
            return this.result(false, "The world is settling into a new round.", p);
        if (!p)
            return this.result(false, "Player unavailable.", p);
        if (this.isDead(p))
            return this.result(false, "You cannot trade while defeated.", p);
        if (!this.nearMerchant(p))
            return this.result(false, "Move closer to a merchant.", p);
        const item = p.inventory.find((x) => x.id === instanceId), d = item && ITEM_CATALOG[item.itemId];
        if (!item || !d)
            return this.result(false, "Item not found.", p);
        if (Object.values(p.equipment).includes(item.id))
            return this.result(false, "Unequip that item first.", p);
        quantity = Math.max(1, Math.min(item.quantity, Math.floor(quantity)));
        item.quantity -= quantity;
        p.gold += d.sellPrice * quantity;
        if (item.quantity <= 0)
            p.inventory = p.inventory.filter((x) => x !== item);
        this.syncLegacy(p);
        return this.result(true, `Sold ${d.name}.`, p);
    }
    changeClass(playerId, classId, now = Date.now()) {
        const p = this.players.get(playerId);
        if (this.roundFrozen)
            return this.result(false, "The world is settling into a new round.", p);
        if (!p || this.isDead(p, now))
            return this.result(false, "You cannot change calling while defeated.", p);
        if (p.attackCooldownUntil > now || p.skillCooldownUntil > now)
            return this.result(false, "Leave combat before changing calling.", p);
        if (p.classId === classId)
            return this.result(true, "That calling is already equipped.", p);
        p.classLoadouts[p.classId] = { equipment: structuredClone(p.equipment) };
        p.classId = classId;
        p.equipment = compatibleEquipment(p, p.classLoadouts[classId]?.equipment ?? {});
        p.classLoadouts[classId] = { equipment: structuredClone(p.equipment) };
        this.recalculate(p);
        return this.result(true, `Changed calling to ${callingName(classId)}.`, p);
    }
    changePlayerColor(playerId, value) {
        const p = this.players.get(playerId);
        if (!p)
            return this.result(false, "Player unavailable.", p);
        if (value === null) {
            delete p.color;
            return this.result(true, "Model color restored.", p);
        }
        const color = normalizePlayerColor(value);
        if (!color)
            return this.result(false, "Choose a valid model color.", p);
        p.color = color;
        return this.result(true, "Model color updated.", p);
    }
    equipItem(playerId, instanceId) {
        const p = this.players.get(playerId), item = p?.inventory.find((x) => x.id === instanceId), d = item && ITEM_CATALOG[item.itemId];
        if (this.roundFrozen)
            return this.result(false, "The world is settling into a new round.", p);
        if (p && this.isDead(p))
            return this.result(false, "You cannot equip items while defeated.", p);
        if (!p || !item || !d?.slot)
            return this.result(false, "That item cannot be equipped.", p);
        if (d.classId && d.classId !== p.classId)
            return this.result(false, "Wrong calling for this item.", p);
        p.equipment[d.slot] = item.id;
        this.recalculate(p);
        return this.result(true, `Equipped ${d.name}.`, p);
    }
    unequipItem(playerId, slot) {
        const p = this.players.get(playerId);
        if (this.roundFrozen)
            return this.result(false, "The world is settling into a new round.", p);
        if (p && this.isDead(p))
            return this.result(false, "You cannot equip items while defeated.", p);
        if (!p || !EQUIPMENT_SLOTS.includes(slot))
            return this.result(false, "Invalid equipment slot.", p);
        delete p.equipment[slot];
        this.recalculate(p);
        return this.result(true, "Item unequipped.", p);
    }
    useItem(playerId, instanceId) {
        const p = this.players.get(playerId), item = p?.inventory.find((x) => x.id === instanceId);
        if (this.roundFrozen)
            return this.result(false, "The world is settling into a new round.", p);
        if (p && this.isDead(p))
            return this.result(false, "You cannot use items while defeated.", p);
        if (!p ||
            !item ||
            !["potion", "antidote", "travel_ration"].includes(item.itemId))
            return this.result(false, "That item cannot be used.", p);
        if (item.itemId === "potion")
            return this.result(this.usePotion(playerId), "Potion used.", p);
        if (item.itemId === "travel_ration") {
            const now = Date.now();
            if (Math.max(0, p.travelRationUntil - now) >
                MAX_TRAVEL_RATION_DURATION_MS - TRAVEL_RATION_DURATION_MS)
                return {
                    ...this.result(false, "Travel ration duration is already full.", p),
                    messageKey: "inventory.travelRationFull",
                };
            item.quantity -= 1;
            if (item.quantity <= 0)
                p.inventory = p.inventory.filter((candidate) => candidate !== item);
            p.travelRationUntil = Math.min(now + MAX_TRAVEL_RATION_DURATION_MS, Math.max(now, p.travelRationUntil) + TRAVEL_RATION_DURATION_MS);
            this.syncLegacy(p);
            return {
                ...this.result(true, "Travel ration used: movement speed doubled.", p),
                messageKey: "inventory.travelRationUsed",
            };
        }
        item.quantity -= 1;
        if (item.quantity <= 0)
            p.inventory = p.inventory.filter((candidate) => candidate !== item);
        p.poison = {
            stacks: 0,
            expiresAt: 0,
            nextTickAt: 0,
            immuneUntil: Date.now() + POISON_IMMUNITY_MS,
        };
        this.syncLegacy(p);
        return {
            ...this.result(true, "Antidote used: poison cleared and immunity granted.", p),
            messageKey: "inventory.antidoteUsed",
        };
    }
    result(ok, message, p) {
        return {
            ok,
            message,
            ...(p ? inventoryProjection(p, this.nearMerchant(p)?.items ?? []) : {}),
        };
    }
    nearMerchant(p) {
        const n = NPCS.filter((x) => x.kind === "merchant" && x.zone === p.zone).sort((a, b) => distance(p.x, p.y, a.x, a.y) - distance(p.x, p.y, b.x, b.y))[0];
        return n && distance(p.x, p.y, n.x, n.y) <= INTERACT_RADIUS
            ? { npc: n, items: SHOP_INVENTORIES[n.shopId ?? "general_goods"] ?? [] }
            : null;
    }
    addInventory(p, itemId, q) {
        const d = ITEM_CATALOG[itemId];
        if (!d)
            return false;
        if (d.stackLimit > 1) {
            const s = p.inventory.find((x) => x.itemId === itemId && x.quantity < d.stackLimit);
            if (s) {
                s.quantity = Math.min(d.stackLimit, s.quantity + q);
                return true;
            }
        }
        if (p.inventory.length >= 24)
            return false;
        p.inventory.push(makeItem(itemId, Math.min(q, d.stackLimit)));
        return true;
    }
    syncLegacy(p) {
        p.potions = p.inventory
            .filter((x) => x.itemId === "potion")
            .reduce((a, b) => a + b.quantity, 0);
        p.crystals = p.inventory
            .filter((x) => x.itemId === "crystal")
            .reduce((a, b) => a + b.quantity, 0);
    }
    recalculate(p) {
        p.derived = {
            attack: 0,
            armor: 0,
            health: 0,
            mana: 0,
            speed: 0,
            ...derivedStats(p),
        };
        const base = CLASS_STATS[p.classId];
        p.maxHp = base.maxHp + (p.level - 1) * 12 + p.derived.health;
        p.maxMana = base.maxMana + (p.level - 1) * 5 + p.derived.mana;
        p.hp = Math.min(p.hp, p.maxHp);
        p.mana = Math.min(p.mana, p.maxMana);
        this.syncLegacy(p);
    }
    effectiveArmor(player) {
        return CLASS_STATS[player.classId].armor + player.derived.armor;
    }
    emit(event) {
        this.eventNumber += 1;
        this.events.push({ ...event, id: this.eventNumber, createdAt: Date.now() });
    }
    applyKnockback(target, sourceX, sourceY, force) {
        const direction = normalized(target.x - sourceX, target.y - sourceY, 1, 0);
        target.knockbackX = direction.x * force;
        target.knockbackY = direction.y * force;
    }
    decayKnockback(target, dt) {
        const damping = Math.exp(-8 * dt);
        target.knockbackX *= damping;
        target.knockbackY *= damping;
        if (Math.hypot(target.knockbackX, target.knockbackY) < 0.5) {
            target.knockbackX = 0;
            target.knockbackY = 0;
        }
    }
    seedWorld() {
        const zoneIds = Object.keys(ZONES);
        const kinds = ["slime", "wolf", "golem", "wraith"];
        zoneIds.forEach((zoneId, zoneIndex) => {
            for (let index = 0; index < 18; index += 1) {
                const kind = kinds[(zoneIndex + index) % kinds.length];
                const x = 980 + ((index * 719 + zoneIndex * 263) % 3600);
                const y = 260 + ((index * 431 + zoneIndex * 197) % 2440);
                this.createMonster(`${zoneId}-${index}`, zoneId, kind, x, y, index === 17);
            }
        });
    }
    createMonster(id, zone, kind, x, y, elite) {
        const stats = MONSTER_STATS[kind];
        const multiplier = elite ? 1.75 : 1;
        this.monsters.set(id, {
            id,
            kind,
            zone,
            x,
            y,
            spawnX: x,
            spawnY: y,
            hp: Math.round(stats.maxHp * multiplier),
            maxHp: Math.round(stats.maxHp * multiplier),
            speed: stats.speed * (elite ? 0.9 : 1),
            damage: Math.round(stats.damage * (elite ? 1.45 : 1)),
            aggroRange: stats.aggro,
            attackRange: stats.range,
            targetId: null,
            attackCooldownUntil: 0,
            respawnAt: 0,
            elite,
            knockbackX: 0,
            knockbackY: 0,
        });
    }
}
function normalizePoison(saved) {
    const now = Date.now();
    const expiresAt = Number(saved?.expiresAt) || 0;
    const active = expiresAt > now && Number(saved?.stacks) > 0;
    return {
        stacks: active
            ? Math.min(MAX_POISON_STACKS, Math.max(1, Math.floor(Number(saved?.stacks))))
            : 0,
        expiresAt: active ? expiresAt : 0,
        nextTickAt: active
            ? Math.max(now + 100, Number(saved?.nextTickAt) || now + POISON_TICK_MS)
            : 0,
        immuneUntil: Math.max(0, Number(saved?.immuneUntil) || 0),
    };
}
function emptyInput() {
    return {
        up: false,
        down: false,
        left: false,
        right: false,
        sprint: false,
        aimX: 0,
        aimY: 0,
        seq: 0,
    };
}
function compatibleEquipment(player, requested) {
    const equipment = {};
    for (const slot of EQUIPMENT_SLOTS) {
        const requestedId = requested[slot];
        const item = requestedId
            ? player.inventory.find((candidate) => candidate.id === requestedId)
            : undefined;
        const definition = item && ITEM_CATALOG[item.itemId];
        if (item && definition?.slot === slot && (!definition.classId || definition.classId === player.classId)) {
            equipment[slot] = item.id;
            continue;
        }
        const fallback = player.inventory.find((candidate) => {
            const candidateDefinition = ITEM_CATALOG[candidate.itemId];
            return (candidateDefinition?.slot === slot &&
                (!candidateDefinition.classId || candidateDefinition.classId === player.classId));
        });
        if (fallback)
            equipment[slot] = fallback.id;
    }
    return equipment;
}
function callingName(classId) {
    return classId === "knight" ? "Vanguard" : classId === "ranger" ? "Wayfinder" : "Arcanist";
}
function normalized(x, y, fallbackX, fallbackY) {
    const magnitude = Math.hypot(x, y);
    if (magnitude < 0.0001) {
        const fallbackMagnitude = Math.hypot(fallbackX, fallbackY);
        return fallbackMagnitude < 0.0001
            ? { x: 1, y: 0 }
            : { x: fallbackX / fallbackMagnitude, y: fallbackY / fallbackMagnitude };
    }
    return { x: x / magnitude, y: y / magnitude };
}
function distance(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
}
function finite(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}
//# sourceMappingURL=simulation.js.map