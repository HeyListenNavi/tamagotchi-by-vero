import { clamp } from 'es-toolkit';
import type PF from 'pathfinding';
import type { Random } from 'random-js';

import {
    bolt,
    coldShoulder,
    eat,
    idle,
    inspectProp,
    nap,
    playToy,
    recoil,
    tapGlass,
    wander,
    warmUp,
} from './actions';
import type { ActionDecision } from './brain';
import { pickAction } from './brain';
import {
    GRID_SIZE,
    buildGrid,
    distance,
    findNearestAdjacent,
    findPath,
    getInteractionTiles,
    pickWalkableTile,
    toGridTile,
} from './grid';
import { checkQuirks, rollBirthQuirks } from './quirks';
import type {
    Action,
    CreatureState,
    Drives,
    Environment,
    Genome,
    Prop,
    Quirk,
    Event as SimEvent,
    TileCoordinate,
} from './types';

export {
    GRID_SIZE,
    WALL_HEIGHT,
    buildGrid,
    canPlaceProp,
    findNearestAdjacent,
    findPath,
    getFloorFootprint,
    getFootprint,
    getInteractionTiles,
    getWallCells
} from './grid';
export { createRng } from './utils';

const BASE_TILES_PER_SEC = 1.4;
const MAX_OFFLINE_STEP_SECONDS = 5;
const MAX_OFFLINE_SECONDS = 60 * 60 * 48;
const MIN_HABIT_BONUS_SCORE = -0.25;
const MAX_HABIT_BONUS_SCORE = 0.35;

export class PetEngine {
    constructor(
        public readonly state: CreatureState,
        private readonly rng: Random
    ) { }

    static create(
        id: string,
        name: string,
        rng: Random,
        overrides?: Partial<
            Pick<CreatureState, 'genome' | 'drives' | 'quirks' | 'position'>
        >,
        nowMs = 0
    ): PetEngine {
        return new PetEngine(
            createCreature(id, name, rng, overrides, nowMs),
            rng
        );
    }

    tick(
        env: Environment,
        deltaTime: number,
        elapsedSeconds = 0
    ): SimEvent[] {
        if (deltaTime <= 0) return [];

        const events: SimEvent[] = [];

        this.tickCooldowns(deltaTime);
        this.state.actionTimer += deltaTime;
        this.state.lastUpdatedAt += deltaTime * 1000;

        this.applyPassiveDecay(env, deltaTime);
        this.advanceMovement(deltaTime);
        this.state.currentAction.onTick?.(this.state, deltaTime, env);
        this.applyPropEffects(deltaTime);
        this.clampDrives();

        if (this.state.actionTimer >= this.state.currentAction.durationSeconds) {
            const quirk = checkQuirks(this.state, env, this.rng);
            if (quirk) {
                events.push(this.applyQuirk(env, quirk, elapsedSeconds));
            } else {
                const decision = pickAction(this.state, env, this.rng);
                const event = this.applyAction(env, decision, elapsedSeconds);
                if (event) events.push(event);
            }
        }

        return events;
    }

    catchUp(
        nowMs: number,
        env: Environment,
        startElapsedSeconds = 0
    ): SimEvent[] {
        const rawElapsedSec = (nowMs - this.state.lastUpdatedAt) / 1000;
        const totalSec = clamp(rawElapsedSec, 0, MAX_OFFLINE_SECONDS);
        if (totalSec <= 0) return [];

        const events: SimEvent[] = [];
        const startHour = env.hourOfDay;
        let steppedSec = 0;

        while (steppedSec < totalSec) {
            const remainingInAction =
                this.state.currentAction.durationSeconds -
                this.state.actionTimer;
            const chunk =
                remainingInAction > 0
                    ? Math.min(MAX_OFFLINE_STEP_SECONDS, remainingInAction + 1e-6)
                    : MAX_OFFLINE_STEP_SECONDS;
            const dt = Math.min(chunk, totalSec - steppedSec);

            const wrappedHour =
                (((startHour + steppedSec / 3600) % 24) + 24) % 24;
            const chunkEnv: Environment = { ...env, hourOfDay: wrappedHour };

            steppedSec += dt;
            events.push(
                ...this.tick(chunkEnv, dt, startElapsedSeconds + steppedSec)
            );
        }

        this.state.lastUpdatedAt = Math.max(this.state.lastUpdatedAt, nowMs);
        return events;
    }

    reevaluateAction(
        env: Environment,
        elapsedSeconds = 0
    ): SimEvent | null {
        const isRecoveringFromRecoil =
            this.state.currentAction === recoil &&
            this.state.actionTimer < recoil.durationSeconds;
        if (isRecoveringFromRecoil) return null;

        const quirk = checkQuirks(this.state, env, this.rng);
        if (quirk) {
            return this.applyQuirk(env, quirk, elapsedSeconds);
        }

        const decision = pickAction(this.state, env, this.rng);
        if (decision.action === this.state.currentAction) {
            return null;
        }

        return this.applyAction(env, decision, elapsedSeconds);
    }

    handleTap(
        env: Environment,
        intensity: 'soft' | 'rapid',
        elapsedSeconds = 0
    ): SimEvent[] {
        const events: SimEvent[] = [];

        if (intensity === 'soft') {
            this.state.drives.affection += 0.08;
            this.state.drives.comfort += 0.05;
            this.clampDrives();

            const habitEvent = this.reinforceAction(
                this.state.currentAction,
                0.05,
                elapsedSeconds
            );
            events.push(
                habitEvent ?? {
                    elapsedSeconds,
                    action: this.state.currentAction,
                    reason: 'Soft tap boosted affection and comfort',
                }
            );
            return events;
        }

        this.state.drives.comfort -= 0.15;
        this.clampDrives();

        this.state.currentAction = recoil;
        this.state.actionTimer = 0;
        this.state.targetProp = null;
        this.setCooldown(recoil, recoil.cooldownSeconds ?? 5);

        const grid = buildGrid(env.placedProps);
        const start = toGridTile(this.state.position);
        const fleeTile = pickWalkableTile(
            grid,
            this.rng,
            (t) => distance(start, t) >= 2
        );
        this.state.path = fleeTile ? findPath(start, fleeTile, grid) : [];

        events.push({
            elapsedSeconds,
            action: recoil,
            reason: 'Rapid tap interrupted into recoil',
        });
        return events;
    }

    reinforceAction(
        action: Action,
        delta: number,
        elapsedSeconds = 0
    ): SimEvent | null {
        if (!action.canBeReinforced) return null;

        const current = this.state.habitBonuses[action.id] ?? 0;
        const updated = clamp(current + delta, MIN_HABIT_BONUS_SCORE, MAX_HABIT_BONUS_SCORE);
        if (updated === current) return null;

        this.state.habitBonuses[action.id] = updated;
        return {
            elapsedSeconds,
            action,
            reason: `Habit "${action.id}" shifted to ${updated.toFixed(2)}`,
        };
    }

    private tickCooldowns(dt: number): void {
        for (const [key, remaining] of this.state.cooldowns) {
            const next = remaining - dt;
            if (next <= 0) {
                this.state.cooldowns.delete(key);
            } else {
                this.state.cooldowns.set(key, next);
            }
        }
    }

    private applyPassiveDecay(env: Environment, dt: number): void {
        const { drives, genome } = this.state;

        drives.energy -= 0.0022 * dt;
        drives.comfort -= 0.0012 * dt;
        drives.stimulation -= 0.003 * dt;
        drives.affection -= 0.0018 * dt;
        drives.playfulness -= 0.0028 * dt;
        drives.hunger -= 0.002 * (0.7 + genome.appetite * 0.6) * dt;
        drives.hygiene -= (env.cleanliness < 0.5 ? 0.0028 : 0.0015) * dt;
        drives.throngBond -= 0.0008 * (0.7 + genome.sociality * 0.6) * dt;

        if (env.weather === 'cold' || env.weather === 'snow') {
            drives.warmth -= 0.005 * dt;
        } else if (env.weather === 'hot') {
            drives.warmth -= 0.004 * dt;
        } else {
            drives.warmth -= 0.001 * dt;
        }
    }

    private advanceMovement(deltaTime: number): void {
        if (this.state.path.length === 0) return;

        const speed =
            BASE_TILES_PER_SEC * (this.state.currentAction.moveSpeed ?? 1);
        let remainingStep = speed * deltaTime;

        while (remainingStep > 0 && this.state.path.length > 0) {
            const waypoint = this.state.path[0];
            const dx = waypoint.x - this.state.position.x;
            const dz = waypoint.z - this.state.position.z;
            const dist = Math.hypot(dx, dz);

            if (dist < 1e-5) {
                this.state.position = { x: waypoint.x, z: waypoint.z };
                this.state.path.shift();
                continue;
            }

            this.state.facingRadians = Math.atan2(dx, dz);

            if (dist <= remainingStep) {
                this.state.position = { x: waypoint.x, z: waypoint.z };
                this.state.path.shift();
                remainingStep -= dist;
            } else {
                const ratio = remainingStep / dist;
                this.state.position = {
                    x: this.state.position.x + dx * ratio,
                    z: this.state.position.z + dz * ratio,
                };
                remainingStep = 0;
            }
        }
    }

    private applyPropEffects(dt: number): void {
        const effects = this.state.targetProp?.effects;
        if (!effects || this.state.path.length > 0) return;

        for (const [key, rate] of Object.entries(effects) as [
            keyof Drives,
            number | undefined,
        ][]) {
            if (rate === undefined) continue;
            this.state.drives[key] += rate * dt;
        }
    }

    private clampDrives(): void {
        const { drives } = this.state;
        drives.energy = clamp(drives.energy, 0, 1);
        drives.comfort = clamp(drives.comfort, 0, 1);
        drives.stimulation = clamp(drives.stimulation, 0, 1);
        drives.affection = clamp(drives.affection, 0, 1);
        drives.playfulness = clamp(drives.playfulness, 0, 1);
        drives.warmth = clamp(drives.warmth, 0, 1);
        drives.hunger = clamp(drives.hunger, 0, 1);
        drives.hygiene = clamp(drives.hygiene, 0, 1);
        drives.throngBond = clamp(drives.throngBond, 0, 1);
    }

    private applyQuirk(
        env: Environment,
        quirk: Quirk,
        elapsedSeconds: number
    ): SimEvent {
        this.state.currentAction = quirk.action;
        this.state.actionTimer = 0;

        this.setCooldown(quirk.action, quirk.action.cooldownSeconds);
        this.setCooldown(quirk, quirk.cooldownSeconds);

        this.assignTarget(env, quirk.action, quirk.preferredPropTags);

        return {
            elapsedSeconds,
            action: quirk.action,
            reason: `Quirk "${quirk.name}" fired (${quirk.trigger.label})`,
        };
    }

    private applyAction(
        env: Environment,
        decision: ActionDecision,
        elapsedSeconds: number
    ): SimEvent | null {
        const actionChanged = decision.action !== this.state.currentAction;

        this.state.currentAction = decision.action;
        this.state.actionTimer = 0;

        this.setCooldown(decision.action, decision.action.cooldownSeconds);

        this.assignTarget(env, decision.action);

        if (actionChanged) {
            return {
                elapsedSeconds,
                action: decision.action,
                reason: decision.reason,
            };
        }

        return null;
    }

    private setCooldown(key: Action | Quirk, seconds?: number): void {
        if (seconds && seconds > 0) {
            this.state.cooldowns.set(key, seconds);
        }
    }

    private assignTarget(
        env: Environment,
        action: Action,
        preferredPropTags?: string[]
    ): void {
        const grid = buildGrid(env.placedProps);
        const start = toGridTile(this.state.position);
        const { prop, tiles } = this.resolveActionTarget(
            action,
            env,
            grid,
            preferredPropTags
        );

        if (tiles.length === 0) {
            this.state.targetProp = null;
            this.state.path = [];
            return;
        }

        const reachable = findNearestAdjacent(start, tiles, grid);
        if (!reachable) {
            this.state.targetProp = null;
            this.state.path = [];
            return;
        }

        this.state.targetProp = prop;
        this.state.path = findPath(start, reachable, grid);
    }

    private resolveActionTarget(
        action: Action,
        env: Environment,
        grid: PF.Grid,
        preferredPropTags?: string[]
    ): { prop: Prop | null; tiles: TileCoordinate[] } {
        if (preferredPropTags && preferredPropTags.length > 0) {
            const preferred = this.pickPropByTags(env, preferredPropTags);
            if (preferred) {
                return {
                    prop: preferred,
                    tiles: getInteractionTiles(preferred),
                };
            }
        }

        if (action.pickTarget) {
            const picked = action.pickTarget(this.state, env, this.rng);
            const prop = picked.propInstanceId
                ? (env.placedProps.find(
                    (p) => p.id === picked.propInstanceId
                ) ?? null)
                : null;
            if (picked.tile) return { prop, tiles: [picked.tile] };
            return { prop, tiles: prop ? getInteractionTiles(prop) : [] };
        }

        switch (action) {
            case wander:
            case bolt: {
                const tile = pickWalkableTile(grid, this.rng);
                return { prop: null, tiles: tile ? [tile] : [] };
            }

            case nap: {
                if (env.weather === 'hot') {
                    const tile = pickWalkableTile(grid, this.rng);
                    return { prop: null, tiles: tile ? [tile] : [] };
                }
                if (
                    (env.weather === 'storm' || env.weather === 'windy') &&
                    this.state.genome.boldness < 0.45
                ) {
                    const box = this.pickPropByTags(env, ['box']);
                    if (box) {
                        return { prop: box, tiles: getInteractionTiles(box) };
                    }
                }
                const cozy = this.pickPropByTags(env, [
                    'bed',
                    'box',
                    'rug',
                    'perch',
                ]);
                return cozy
                    ? { prop: cozy, tiles: getInteractionTiles(cozy) }
                    : { prop: null, tiles: [] };
            }

            case inspectProp: {
                if (env.placedProps.length === 0) {
                    return { prop: null, tiles: [] };
                }
                const prop = this.rng.pick(env.placedProps);
                return { prop, tiles: getInteractionTiles(prop) };
            }

            case playToy: {
                const toy = this.pickPropByTags(env, ['toy', 'box']);
                if (toy) return { prop: toy, tiles: getInteractionTiles(toy) };
                const tile = pickWalkableTile(grid, this.rng);
                return { prop: null, tiles: tile ? [tile] : [] };
            }

            case warmUp: {
                const warmProp = this.pickPropByTags(env, [
                    'lamp',
                    'bed',
                    'box',
                    'rug',
                ]);
                if (warmProp) {
                    return {
                        prop: warmProp,
                        tiles: getInteractionTiles(warmProp),
                    };
                }
                return { prop: null, tiles: [{ x: 3, z: 3 }] };
            }

            case eat: {
                const food = this.pickPropByTags(env, ['food', 'bowl']);
                return food
                    ? { prop: food, tiles: getInteractionTiles(food) }
                    : { prop: null, tiles: [] };
            }

            case tapGlass: {
                const frontTile =
                    pickWalkableTile(
                        grid,
                        this.rng,
                        (t) => t.z === GRID_SIZE - 1
                    ) ?? pickWalkableTile(grid, this.rng);
                return { prop: null, tiles: frontTile ? [frontTile] : [] };
            }

            case coldShoulder: {
                const cornerTile =
                    pickWalkableTile(
                        grid,
                        this.rng,
                        (t) => t.x <= 2 && t.z === 0
                    ) ?? pickWalkableTile(grid, this.rng);
                return { prop: null, tiles: cornerTile ? [cornerTile] : [] };
            }

            default:
                return { prop: null, tiles: [] };
        }
    }

    private pickPropByTags(env: Environment, tags: string[]): Prop | null {
        const matches = env.placedProps.filter((p) =>
            p.tags.some((t) => tags.includes(t))
        );
        if (matches.length === 0) return null;
        return this.rng.pick(matches);
    }
}

export function createCreature(
    id: string,
    name: string,
    rng: Random,
    overrides?: Partial<
        Pick<CreatureState, 'genome' | 'drives' | 'quirks' | 'position'>
    >,
    nowMs = 0
): CreatureState {
    return {
        id,
        name,
        lastUpdatedAt: nowMs,
        position: overrides?.position ?? { x: 3, z: 3 },
        facingRadians: 0,
        path: [],
        drives: overrides?.drives ?? createDefaultDrives(),
        genome: overrides?.genome ?? rollGenome(rng),
        quirks: overrides?.quirks ?? rollBirthQuirks(rng, 2),
        habitBonuses: {},
        currentAction: idle,
        targetProp: null,
        actionTimer: 0,
        cooldowns: new Map(),
    };
}

export function createDefaultDrives(): Drives {
    return {
        energy: 0.85,
        comfort: 0.8,
        stimulation: 0.7,
        affection: 0.75,
        playfulness: 0.7,
        warmth: 0.8,
        hunger: 0.8,
        hygiene: 0.9,
        throngBond: 0.65,
    };
}

export function rollGenome(rng: Random): Genome {
    return {
        boldness: rng.realZeroToOneExclusive(),
        restlessness: rng.realZeroToOneExclusive(),
        curiosity: rng.realZeroToOneExclusive(),
        attachment: rng.realZeroToOneExclusive(),
        nocturnality: rng.realZeroToOneExclusive(),
        pickiness: rng.realZeroToOneExclusive(),
        warmthSeeking: rng.realZeroToOneExclusive(),
        sociality: rng.realZeroToOneExclusive(),
        appetite: rng.realZeroToOneExclusive(),
        vocality: rng.realZeroToOneExclusive(),
        aggression: rng.realZeroToOneExclusive(),
        playfulness: rng.realZeroToOneExclusive(),
        exploration: rng.realZeroToOneExclusive(),
    };
}

export function createDefaultEnvironment(
    overrides?: Partial<Environment>
): Environment {
    return {
        isCharging: false,
        hourOfDay: 14,
        cleanliness: 0.9,
        lightLevel: 0.8,
        placedProps: [],
        weather: 'clear',
        batteryLevel: 0.8,
        isShaking: false,
        isWalking: false,
        ...overrides,
    };
}