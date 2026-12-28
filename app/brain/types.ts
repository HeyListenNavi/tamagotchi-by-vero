import type { Grid } from './grid';
import { Random } from 'random-js';

export interface TileCoordinate {
    x: number;
    z: number;
}

export interface PositionCoordinate {
    x: number;
    z: number;
}

export interface TargetPick {
    propInstanceId?: string | null;
    tile?: TileCoordinate | null;
}

export interface Action {
    id: string;
    durationSeconds: number;
    moveSpeed?: number;
    cooldownSeconds?: number;
    canBeReinforced?: boolean;

    score: (state: CreatureState, environment: Environment) => number;

    onTick?: (state: CreatureState, deltaTime: number, environment: Environment) => void;
    pickTarget?: (
        state: CreatureState,
        environment: Environment,
        rng: Random,
        grid: Grid
    ) => TargetPick;

    present: (state: CreatureState, environment: Environment) => void;
}

export interface Trigger {
    id: string;
    label: string;
    isActive: (state: CreatureState, environment: Environment) => boolean;
}

export type Rotation = 0 | 90 | 180 | 270;
export type WallId = 'back' | 'left' | 'right';

interface BaseProp {
    id: string;
    label: string;
    tags: string[];
    effects?: Partial<Drives>;
}

export interface FloorProp extends BaseProp {
    layer: 'floor' | 'rug';
    tile: TileCoordinate;
    size: { w: number; d: number };
    rotation: Rotation;
    walkable: boolean;
    climbable: boolean;
}

export interface WallProp extends BaseProp {
    layer: 'wall';
    wall: WallId;
    offset: number;
    elevation: number;
    size: { w: number; h: number };
}

export type Prop = FloorProp | WallProp;


export type Weather = 'clear' | 'rain' | 'storm' | 'cold' | 'hot' | 'snow' | 'windy' | 'foggy';

export interface Environment {
    isCharging: boolean;
    hourOfDay: number;
    cleanliness: number;
    lightLevel: number;
    placedProps: Prop[];
    weather: Weather;
    batteryLevel: number;
    isShaking: boolean;
    isWalking: boolean;
}

export interface Drives {
    energy: number;         // 1 = rested, 0 = exhausted
    comfort: number;        // 1 = safe, 0 = stressed 
    stimulation: number;    // 1 = entertained, 0 = bored 
    affection: number;      // 1 = content, 0 = lonely 
    playfulness: number;    // 1 = played out, 0 = restless
    warmth: number;         // 1 = cozy, 0 = overheated
    hunger: number;         // 1 = full, 0 = hungry 
    hygiene: number;        // 1 = clean, 0 = messy
    throngBond: number;     // 1 = connected, 0 = isolated
}

export interface Genome {
    boldness: number;       // 0 = timid, 1 = fearless
    restlessness: number;   // 0 = lazy, 1 = energetic
    curiosity: number;      // 0 = habit, 1 = obsessed
    attachment: number;     // 0 = aloof , 1 = friendly
    nocturnality: number;   // 0 = daytime, 1 = nocturnal
    pickiness: number;      // 0 = chaos, 1 = clean
    warmthSeeking: number;  // 0 = cold, 1 = warm
    sociality: number;      // 0 = lonely, 1 = social
    appetite: number;       // 0 = indifferent, 1 = eater
    vocality: number;       // 0 = quiet, 1 = vocal
    aggression: number;     // 0 = peaceful, 1 = aggressive
    playfulness: number;    // 0 = serious, 1 = playful
    exploration: number;    // 0 = cautious, 1 = adventurous
}

export interface Quirk {
    id: string;
    name: string;
    description?: string;
    trigger: Trigger;
    action: Action;
    strength: number;
    chance?: number;
    cooldownSeconds?: number;
    learnedFrom?: string;
    preferredPropTags?: string[];
}

export interface CreatureState {
    id: string;
    name: string;
    lastUpdatedAt: number;
    position: PositionCoordinate;
    facingRadians: number;
    path: TileCoordinate[];

    drives: Drives;
    genome: Genome;
    quirks: Quirk[];
    habitBonuses: Record<string, number>;

    currentAction: Action;
    targetProp: Prop | null;
    actionTimer: number;
    cooldowns: Map<Action | Quirk, number>;
}

export interface Event {
    elapsedSeconds: number;
    action: Action;
    reason: string;
}