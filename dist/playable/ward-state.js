import { ALTARS, ZONES } from "./world.js";
export function createDefaultWardState() {
    return {
        version: 1,
        altars: Object.fromEntries(ALTARS.map((altar) => [
            altar.id,
            { ...altar, activated: false },
        ])),
        restoredZones: [],
        worldPurified: false,
    };
}
export function normalizeWardState(value) {
    const fallback = createDefaultWardState();
    if (!value || typeof value !== "object")
        return fallback;
    const candidate = value;
    if (candidate.version !== 1 ||
        !candidate.altars ||
        typeof candidate.altars !== "object")
        return fallback;
    for (const definition of ALTARS) {
        const saved = candidate.altars[definition.id];
        if (!saved ||
            saved.zone !== definition.zone ||
            saved.vertex !== definition.vertex)
            continue;
        fallback.altars[definition.id] = {
            ...definition,
            activated: saved.activated === true,
            ...(typeof saved.activatedBy === "string"
                ? { activatedBy: saved.activatedBy }
                : {}),
            ...(Number.isFinite(saved.activatedAt)
                ? { activatedAt: saved.activatedAt }
                : {}),
        };
    }
    fallback.restoredZones = Object.keys(ZONES).filter((zone) => ALTARS.filter((altar) => altar.zone === zone).every((altar) => fallback.altars[altar.id].activated));
    fallback.worldPurified =
        fallback.restoredZones.length === Object.keys(ZONES).length;
    if (fallback.worldPurified && Number.isFinite(candidate.purifiedAt))
        fallback.purifiedAt = Number(candidate.purifiedAt);
    return fallback;
}
export function wardSnapshot(state) {
    return {
        altars: Object.values(state.altars).map(({ id, zone, x, y, vertex, activated }) => ({
            id,
            zone,
            x,
            y,
            vertex,
            activated,
        })),
        restoredZones: [...state.restoredZones],
        worldPurified: state.worldPurified,
    };
}
//# sourceMappingURL=ward-state.js.map