export const GAME_TICK_RATE = 20;
export const GAME_TICK_MS = 1000 / GAME_TICK_RATE;
export const SNAPSHOT_RATE = 10;
export const LEGACY_ZONE_AREA = 1600 * 960;
const NPC_CLEARANCE_RADIUS = 36;
const zone = (id, name, ground, levelBand, ambience, landmark) => ({
    id,
    name,
    width: 5120,
    height: 3040,
    spawnX: 420,
    spawnY: 1520,
    ground,
    levelBand,
    ambience,
    landmark,
    layoutVersion: 3,
    ritualX: 2850,
    ritualY: 1520,
    ritualRadius: 650,
});
export const ZONES = {
    meadow: zone("meadow", "Emerald Meadow", "meadow", [1, 8], "forest", "elder-grove"),
    ruins: zone("ruins", "Ashen Ruins", "ruins", [5, 12], "ruins", "fallen-fortress"),
    mist_harbor: zone("mist_harbor", "Mist Harbor", "coast", [7, 15], "harbor", "storm-lighthouse"),
    thornmire: zone("thornmire", "Thornmire", "swamp", [10, 18], "swamp", "drowned-shrine"),
    deeproot_mine: zone("deeproot_mine", "Deeproot Mine", "cave", [13, 22], "cave", "crystal-mine"),
    bloodmoon_wastes: zone("bloodmoon_wastes", "Bloodmoon Wastes", "wastes", [18, 28], "wastes", "buried-colossus"),
    frostspine_keep: zone("frostspine_keep", "Frostspine Keep", "snow", [22, 32], "blizzard", "frozen-citadel"),
    starfall_heights: zone("starfall_heights", "Starfall Heights", "arcane", [25, 36], "arcane", "star-observatory"),
    dragonbone_coast: zone("dragonbone_coast", "Dragonbone Coast", "dragoncoast", [30, 42], "stormcoast", "dragon-ribs"),
    evernight_court: zone("evernight_court", "Evernight Court", "evernight", [38, 50], "evernight", "moonless-throne"),
};
export const ALTARS = Object.keys(ZONES).flatMap((zoneId) => {
    const zoneDefinition = ZONES[zoneId];
    return Array.from({ length: 6 }, (_, rawVertex) => {
        const vertex = rawVertex;
        const angle = -Math.PI / 2 + (vertex * Math.PI) / 3;
        return {
            id: `${zoneId}-altar-${vertex + 1}`,
            zone: zoneId,
            vertex,
            x: zoneDefinition.ritualX + Math.cos(angle) * zoneDefinition.ritualRadius,
            y: zoneDefinition.ritualY + Math.sin(angle) * zoneDefinition.ritualRadius,
        };
    });
});
export const LANDMARKS = Object.fromEntries(Object.keys(ZONES).map((zoneId) => [
    zoneId,
    {
        id: `${zoneId}-landmark`,
        zone: zoneId,
        x: 675,
        y: 1345,
        rotation: 0,
        entranceX: 675,
        entranceY: 1510,
        loreX: 675,
        loreY: 1475,
        exclusionRadius: 390,
        collisions: [
            { x: 525, y: 1210, width: 105, height: 195 },
            { x: 720, y: 1210, width: 105, height: 195 },
            { x: 625, y: 1190, width: 100, height: 125 },
            { x: 625, y: 1310, width: 100, height: 90 },
        ],
    },
]));
export const CLASS_STATS = {
    knight: { maxHp: 150, maxMana: 60, speed: 210, attackDamage: 22, armor: 10 },
    ranger: { maxHp: 105, maxMana: 90, speed: 235, attackDamage: 16, armor: 4 },
    mage: { maxHp: 90, maxMana: 130, speed: 205, attackDamage: 18, armor: 2 },
};
export const MONSTER_STATS = {
    slime: { maxHp: 42, speed: 72, damage: 7, aggro: 160, range: 30, xp: 16 },
    wolf: { maxHp: 68, speed: 120, damage: 11, aggro: 220, range: 34, xp: 28 },
    golem: { maxHp: 150, speed: 58, damage: 18, aggro: 190, range: 38, xp: 55 },
    wraith: { maxHp: 105, speed: 95, damage: 15, aggro: 230, range: 42, xp: 46 },
};
const merchantSpecs = [
    ["meadow", "Borin Dawnforge", "blacksmith", "meadow_forge"],
    ["meadow", "Mira Greenbottle", "alchemist", "meadow_alchemy"],
    ["meadow", "Tomas Wayfarer", "provisioner", "general_goods"],
    ["ruins", "Ilyra Ashveil", "relic_dealer", "ruin_relics"],
    ["ruins", "Hadrik Stoneward", "armorer", "ruin_armor"],
    ["mist_harbor", "Nessa Tidebow", "bowyer", "harbor_bows"],
    ["mist_harbor", "Old Finn", "fisher", "harbor_market"],
    ["thornmire", "Vexa Mireblood", "poisoner", "mire_poison"],
    ["thornmire", "Rook Briar", "hunter", "hunter_camp"],
    ["deeproot_mine", "Dorrin Deepdelve", "miner", "mining_supply"],
    ["deeproot_mine", "Sera Facet", "jeweler", "deep_jewels"],
    ["bloodmoon_wastes", "Karn Redhand", "blacksmith", "heavy_weapons"],
    ["frostspine_keep", "Yrsa Runeplate", "armorer", "frost_armor"],
    ["starfall_heights", "Orin Starwise", "arcanist", "starfall_arcana"],
    ["dragonbone_coast", "Maela Drakescale", "relic_dealer", "dragon_materials"],
    [
        "evernight_court",
        "The Pale Curator",
        "reputation_vendor",
        "evernight_reputation",
    ],
];
export const MAINLINE_ZONE_PATH = [
    "meadow",
    "ruins",
    "mist_harbor",
    "thornmire",
    "deeproot_mine",
    "bloodmoon_wastes",
    "frostspine_keep",
    "starfall_heights",
    "dragonbone_coast",
    "evernight_court",
];
const MAINLINE_TRAVEL_KINDS = [
    "gate", "gate", "ship", "cave", "cave", "gate", "cave", "ship", "gate", "gate",
];
const MAINLINE_PORTAL_ANCHORS = {
    outbound: [980, 2040],
    return: [4620, 500],
};
export const NPCS = [];
for (const id of Object.keys(ZONES)) {
    NPCS.push({
        id: `${id}-shrine`,
        kind: "shrine",
        zone: id,
        x: 420,
        y: 1520,
        label: `${ZONES[id].name} Waystone`,
    });
    NPCS.push({
        id: `${id}-guard`,
        kind: "merchant",
        role: "guard",
        shopId: "general_goods",
        zone: id,
        x: 920,
        y: 1620,
        label: `${ZONES[id].name} Quartermaster`,
    });
}
merchantSpecs.forEach(([zoneId, label, role, shopId], index) => NPCS.push({
    id: `${zoneId}-merchant-${index}`,
    kind: "merchant",
    zone: zoneId,
    x: 850 + (index % 3) * 190,
    y: 1760 + (index % 2) * 150,
    label,
    role,
    shopId,
}));
MAINLINE_ZONE_PATH.forEach((from, index) => {
    const nextIndex = (index + 1) % MAINLINE_ZONE_PATH.length;
    const previousIndex = (index - 1 + MAINLINE_ZONE_PATH.length) % MAINLINE_ZONE_PATH.length;
    const links = [
        {
            direction: "outbound",
            to: MAINLINE_ZONE_PATH[nextIndex],
            travelKind: MAINLINE_TRAVEL_KINDS[index],
        },
        {
            direction: "return",
            to: MAINLINE_ZONE_PATH[previousIndex],
            travelKind: MAINLINE_TRAVEL_KINDS[previousIndex],
        },
    ];
    links.forEach(({ direction, to, travelKind }) => {
        const anchor = MAINLINE_PORTAL_ANCHORS[direction];
        NPCS.push({
            id: `${from}-${to}-${direction}`,
            kind: "portal",
            zone: from,
            x: anchor[0],
            y: anchor[1],
            label: `${travelKind === "ship" ? "Ship" : travelKind === "cave" ? "Cave" : "Gate"} to ${ZONES[to].name}`,
            targetZone: to,
            portalDirection: direction,
            travelKind,
        });
    });
});
export const OBSTACLES = [];
const authoredClusters = {
    meadow: [
        [1350, 570, "tree", 6, 150],
        [2450, 2260, "tree", 7, 135],
        [3670, 920, "rock", 5, 120],
        [4120, 2440, "tree", 5, 145],
    ],
    ruins: [
        [1260, 620, "ruin", 7, 130],
        [2420, 2280, "building", 5, 155],
        [3480, 950, "ruin", 8, 120],
        [4300, 2380, "rock", 5, 135],
    ],
    mist_harbor: [
        [1220, 560, "building", 5, 150],
        [2260, 2380, "water", 7, 140],
        [3440, 860, "rock", 6, 135],
        [4230, 2300, "building", 5, 145],
    ],
    thornmire: [
        [1300, 600, "water", 7, 135],
        [2380, 2320, "tree", 7, 130],
        [3500, 890, "water", 6, 145],
        [4260, 2380, "ruin", 5, 125],
    ],
    deeproot_mine: [
        [1250, 590, "rock", 7, 130],
        [2330, 2290, "crystal", 8, 120],
        [3490, 850, "rock", 7, 135],
        [4280, 2360, "crystal", 6, 125],
    ],
    bloodmoon_wastes: [
        [1260, 610, "rock", 6, 145],
        [2360, 2310, "ruin", 7, 130],
        [3520, 870, "rock", 8, 120],
        [4260, 2390, "ruin", 5, 150],
    ],
    frostspine_keep: [
        [1280, 580, "ice", 7, 130],
        [2390, 2320, "building", 6, 145],
        [3510, 860, "ice", 8, 120],
        [4250, 2350, "rock", 5, 135],
    ],
    starfall_heights: [
        [1240, 600, "crystal", 7, 135],
        [2370, 2290, "ruin", 6, 145],
        [3480, 880, "crystal", 8, 120],
        [4270, 2370, "rock", 5, 130],
    ],
    dragonbone_coast: [
        [1270, 570, "rock", 7, 140],
        [2350, 2330, "water", 7, 135],
        [3500, 850, "ruin", 7, 125],
        [4260, 2360, "rock", 6, 145],
    ],
    evernight_court: [
        [1260, 590, "ruin", 7, 135],
        [2380, 2300, "building", 6, 150],
        [3490, 870, "crystal", 7, 120],
        [4260, 2380, "ruin", 6, 135],
    ],
};
for (const [zoneId, clusters] of Object.entries(authoredClusters)) {
    clusters.forEach(([cx, cy, kind, count, spacing], clusterIndex) => {
        for (let i = 0; i < count; i += 1) {
            const angle = (i / count) * Math.PI * 2 + clusterIndex * 0.47;
            const radius = spacing * (0.55 + (i % 3) * 0.42);
            OBSTACLES.push({
                zone: zoneId,
                x: cx + Math.cos(angle) * radius,
                y: cy + Math.sin(angle) * radius,
                width: 72 + (i % 3) * 22,
                height: 72 + ((i + 1) % 3) * 24,
                kind,
            });
        }
    });
}
export function validateWorld() {
    const issues = [];
    const ids = Object.keys(ZONES);
    if (ids.length !== 10)
        issues.push(`expected 10 zones, found ${ids.length}`);
    for (const id of ids) {
        const z = ZONES[id];
        if (z.width * z.height < LEGACY_ZONE_AREA * 10)
            issues.push(`${id} is below ten-times legacy area`);
        if (!NPCS.some((npc) => npc.zone === id && npc.kind === "shrine"))
            issues.push(`${id} has no shrine`);
        const portals = NPCS.filter((npc) => npc.zone === id && npc.kind === "portal");
        if (portals.length < 2)
            issues.push(`${id} must have at least two travel links`);
        const altars = ALTARS.filter((altar) => altar.zone === id);
        if (altars.length !== 6)
            issues.push(`${id} must have six offering altars`);
        const radii = altars.map((altar) => Math.hypot(altar.x - z.ritualX, altar.y - z.ritualY));
        if (radii.length && Math.max(...radii) - Math.min(...radii) > 0.01)
            issues.push(`${id} altars do not form a regular hexagon`);
        if (altars.some((altar) => isBlocked(id, altar.x, altar.y, 42)))
            issues.push(`${id} has a blocked offering altar`);
        const landmark = LANDMARKS[id];
        if (!landmark?.collisions.length)
            issues.push(`${id} has no landmark collision`);
        if (landmark && isBlocked(id, landmark.entranceX, landmark.entranceY, 18))
            issues.push(`${id} landmark entrance is blocked`);
        if (landmark && isBlocked(id, landmark.loreX, landmark.loreY, 18))
            issues.push(`${id} landmark lore marker is blocked`);
    }
    for (const npc of NPCS)
        if (npc.targetZone && !ZONES[npc.targetZone])
            issues.push(`${npc.id} has invalid target`);
    for (const npc of NPCS)
        if (npc.kind !== "portal" &&
            isBlocked(npc.zone, npc.x, npc.y, NPC_CLEARANCE_RADIUS))
            issues.push(`${npc.id} is embedded in world geometry`);
    for (const npc of NPCS)
        if (npc.kind === "portal" && isBlocked(npc.zone, npc.x, npc.y, 68))
            issues.push(`${npc.id} portal is blocked`);
    for (let index = 0; index < MAINLINE_ZONE_PATH.length; index++) {
        const from = MAINLINE_ZONE_PATH[index];
        const next = MAINLINE_ZONE_PATH[(index + 1) % MAINLINE_ZONE_PATH.length];
        const previous = MAINLINE_ZONE_PATH[(index - 1 + MAINLINE_ZONE_PATH.length) % MAINLINE_ZONE_PATH.length];
        const portals = NPCS.filter((npc) => npc.kind === "portal" && npc.zone === from);
        if (portals.length < 2 || !portals.some((portal) => portal.targetZone === next))
            issues.push(`${from} does not lead directly to ${next}`);
        if (!portals.some((portal) => portal.targetZone === previous))
            issues.push(`${from} does not lead back to ${previous}`);
    }
    if (new Set(NPCS.map((npc) => npc.id)).size !== NPCS.length)
        issues.push("duplicate npc id");
    return issues;
}
const configurationIssues = validateWorld();
if (configurationIssues.length)
    throw new Error(`Invalid playable world: ${configurationIssues.join("; ")}`);
export function isBlocked(zoneId, x, y, radius) {
    const definition = ZONES[zoneId];
    if (x < radius ||
        y < radius ||
        x > definition.width - radius ||
        y > definition.height - radius)
        return true;
    const volumes = [
        ...OBSTACLES.filter((obstacle) => obstacle.zone === zoneId),
        ...LANDMARKS[zoneId].collisions.map((collision) => ({
            zone: zoneId,
            ...collision,
        })),
    ];
    return volumes.some((obstacle) => {
        const closestX = Math.max(obstacle.x, Math.min(x, obstacle.x + obstacle.width));
        const closestY = Math.max(obstacle.y, Math.min(y, obstacle.y + obstacle.height));
        const dx = x - closestX;
        const dy = y - closestY;
        return dx * dx + dy * dy < radius * radius;
    });
}
export function safeMove(zoneId, x, y, nextX, nextY, radius) {
    let resolvedX = x;
    let resolvedY = y;
    if (!isBlocked(zoneId, nextX, y, radius))
        resolvedX = nextX;
    if (!isBlocked(zoneId, resolvedX, nextY, radius))
        resolvedY = nextY;
    return { x: resolvedX, y: resolvedY };
}
//# sourceMappingURL=world.js.map