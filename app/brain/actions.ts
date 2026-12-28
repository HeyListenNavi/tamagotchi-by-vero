import { scaleLinear } from 'd3-scale';
import { clamp } from 'es-toolkit';
import type { Action, CreatureState, Environment } from './types';

const present = (): void => { };

function getDayNightMood(state: CreatureState, env: Environment): number {
    const isNight = env.hourOfDay >= 22 || env.hourOfDay < 5;
    const nightLover = state.genome.nocturnality;
    const timeMood = isNight ? nightLover * 2 - 1 : 1 - nightLover * 2;
    const darkMood = env.lightLevel < 0.25 ? (nightLover - 0.5) * 0.4 : 0;
    return clamp(timeMood + darkMood, -1, 1);
}

const DAY_NIGHT_WEIGHT = 0.15;

export const idle: Action = {
    id: 'idle',
    durationSeconds: 10,
    cooldownSeconds: 0,
    canBeReinforced: false,
    // range: [0.18, 0.30]
    score: (s) =>
        scaleLinear([0, 1], [0.30, 0.18]).clamp(true)(s.genome.restlessness),
    onTick: (s, dt) => {
        s.drives.energy += 0.002 * dt;
    },
    present: present,
};

export const wander: Action = {
    id: 'wander',
    durationSeconds: 8,
    moveSpeed: 1.0,
    cooldownSeconds: 0,
    canBeReinforced: true,
    // range: [0, 1.23]
    score: (s, env) => {
        const boredom = scaleLinear([0, 1], [0.45, 0]).clamp(true)(s.drives.stimulation);
        const exploration = scaleLinear([0, 1], [0, 0.22]).clamp(true)(s.genome.exploration);
        const restlessness = scaleLinear([0, 1], [0, 0.18]).clamp(true)(s.genome.restlessness);
        const boldness = scaleLinear([0, 1], [0, 0.08]).clamp(true)(s.genome.boldness);
        const ownerWalking = env.isWalking ? 0.20 : 0;
        const windyCuriosity =
            env.weather === 'windy'
                ? scaleLinear([0, 1], [0, 0.10]).clamp(true)(s.genome.curiosity)
                : 0;
        const dayNight = getDayNightMood(s, env) * DAY_NIGHT_WEIGHT;

        return (
            boredom +
            exploration +
            restlessness +
            boldness +
            ownerWalking +
            windyCuriosity +
            dayNight
        );
    },
    onTick: (s, dt) => {
        s.drives.energy -= 0.004 * dt;
        s.drives.stimulation += 0.008 * dt;
    },
    present: present,
};

export const nap: Action = {
    id: 'nap',
    durationSeconds: 25,
    moveSpeed: 0.75,
    cooldownSeconds: 0,
    canBeReinforced: true,
    // range: [0, 1.90]
    score: (s, env) => {
        const fatigue = scaleLinear([0, 1], [1.15, 0]).clamp(true)(s.drives.energy);
        const laziness = scaleLinear([0, 1], [0.12, 0]).clamp(true)(s.genome.restlessness);
        const stormHide =
            env.weather === 'storm'
                ? scaleLinear([0, 1], [0.45, 0]).clamp(true)(s.genome.boldness)
                : 0;

        const weatherCozy =
            env.weather === 'rain' || env.weather === 'foggy'
                ? 0.12
                : env.weather === 'cold' || env.weather === 'snow'
                    ? scaleLinear([0, 1], [0, 0.15]).clamp(true)(s.genome.warmthSeeking)
                    : 0;

        const lowBatteryDrowse = env.batteryLevel < 0.2 && !env.isCharging ? 0.18 : 0;
        const messyPenalty =
            s.drives.hygiene < 0.35 || env.cleanliness < 0.35
                ? scaleLinear([0, 1], [0, 0.20]).clamp(true)(s.genome.pickiness)
                : 0;
        const dayNight = getDayNightMood(s, env) * DAY_NIGHT_WEIGHT;

        return Math.max(
            0,
            fatigue +
            laziness +
            stormHide +
            weatherCozy +
            lowBatteryDrowse -
            messyPenalty -
            dayNight
        );
    },
    onTick: (s, dt) => {
        s.drives.energy += 0.025 * dt;
        s.drives.comfort += 0.015 * dt;
        s.drives.warmth += 0.008 * dt;
    },
    present: present,
};

export const inspectProp: Action = {
    id: 'inspect_prop',
    durationSeconds: 9,
    moveSpeed: 1.0,
    cooldownSeconds: 15,
    canBeReinforced: true,
    // gate: 0 if no props placed | range: [0, 1.10]
    score: (s, env) => {
        if (env.placedProps.length === 0) return 0;

        const boredom = scaleLinear([0, 1], [0.55, 0]).clamp(true)(s.drives.stimulation);
        const curiosity = scaleLinear([0, 1], [0, 0.30]).clamp(true)(s.genome.curiosity);
        const exploration = scaleLinear([0, 1], [0, 0.15]).clamp(true)(s.genome.exploration);
        const boldness = scaleLinear([0, 1], [0, 0.10]).clamp(true)(s.genome.boldness);

        return boredom + curiosity + exploration + boldness;
    },
    onTick: (s, dt) => {
        s.drives.stimulation += 0.024 * dt;
        s.drives.energy -= 0.003 * dt;
    },
    present: present,
};

export const playToy: Action = {
    id: 'play_toy',
    durationSeconds: 11,
    moveSpeed: 1.5,
    cooldownSeconds: 20,
    canBeReinforced: true,
    // gate: 0 if energy < 0.2 | range: [0, 1.05] (no toy: [0, 0.4725])
    score: (s, env) => {
        if (s.drives.energy < 0.2) return 0;

        const hasToy = env.placedProps.some((p) => p.tags.includes('toy'));
        const toyFactor = hasToy ? 1.0 : 0.45;
        const playDrive = scaleLinear([0, 1], [0.65, 0]).clamp(true)(s.drives.playfulness);
        const playGene = scaleLinear([0, 1], [0, 0.28]).clamp(true)(s.genome.playfulness);
        const restlessness = scaleLinear([0, 1], [0, 0.12]).clamp(true)(s.genome.restlessness);

        return (playDrive + playGene + restlessness) * toyFactor;
    },
    onTick: (s, dt) => {
        s.drives.playfulness += 0.032 * dt;
        s.drives.stimulation += 0.022 * dt;
        s.drives.energy -= 0.015 * dt;
    },
    present: present,
};

export const bolt: Action = {
    id: 'bolt',
    durationSeconds: 10,
    moveSpeed: 2.3,
    cooldownSeconds: 90,
    canBeReinforced: true,
    // gate: 0 if energy < 0.3 | bias: -0.30 keeps sprints rare | range: [0, 0.86]
    score: (s, env) => {
        if (s.drives.energy < 0.3) return 0;

        const playNeed = scaleLinear([0, 1], [0.40, 0]).clamp(true)(s.drives.playfulness);
        const restlessness = scaleLinear([0, 1], [0, 0.28]).clamp(true)(s.genome.restlessness);
        const playGene = scaleLinear([0, 1], [0, 0.18]).clamp(true)(s.genome.playfulness);
        const aggression = scaleLinear([0, 1], [0, 0.08]).clamp(true)(s.genome.aggression);
        const windyBonus = env.weather === 'windy' ? 0.12 : 0;
        const walkingBonus = env.isWalking ? 0.10 : 0;
        const dayNight = getDayNightMood(s, env) * DAY_NIGHT_WEIGHT;

        return Math.max(
            0,
            playNeed +
            restlessness +
            playGene +
            aggression +
            windyBonus +
            dayNight +
            walkingBonus -
            0.30
        );
    },
    onTick: (s, dt) => {
        s.drives.playfulness += 0.045 * dt;
        s.drives.stimulation += 0.03 * dt;
        s.drives.energy -= 0.03 * dt;
    },
    present: present,
};

export const groom: Action = {
    id: 'groom',
    durationSeconds: 10,
    cooldownSeconds: 30,
    canBeReinforced: true,
    // multiplicative: dirtiness = 0 => score = 0 | range: [0, 1.10]
    score: (s, env) => {
        const dirtiness = Math.max(
            scaleLinear([0, 1], [1, 0]).clamp(true)(s.drives.hygiene),
            scaleLinear([0, 1], [0.7, 0]).clamp(true)(env.cleanliness)
        );
        const pickinessMultiplier = scaleLinear([0, 1], [0.45, 1.10]).clamp(true)(s.genome.pickiness);

        return dirtiness * pickinessMultiplier;
    },
    onTick: (s, dt) => {
        s.drives.hygiene += 0.035 * dt;
        s.drives.comfort += 0.01 * dt;
    },
    present: present,
};

export const warmUp: Action = {
    id: 'warm_up',
    durationSeconds: 16,
    moveSpeed: 0.85,
    cooldownSeconds: 25,
    canBeReinforced: true,
    // gate: 0 if weather === 'hot' | range: [0, 1.58]
    score: (s, env) => {
        if (env.weather === 'hot') return 0;

        const chill =
            scaleLinear([0, 1], [1, 0]).clamp(true)(s.drives.warmth) *
            scaleLinear([0, 1], [0.40, 1.10]).clamp(true)(s.genome.warmthSeeking);
        const coldBoost =
            env.weather === 'cold' || env.weather === 'snow' ? 0.30 : 0;
        const chargerBoost = env.isCharging ? 0.18 : 0;

        return chill + coldBoost + chargerBoost;
    },
    onTick: (s, dt) => {
        s.drives.warmth += 0.03 * dt;
        s.drives.comfort += 0.012 * dt;
    },
    present: present,
};

export const eat: Action = {
    id: 'eat',
    durationSeconds: 12,
    moveSpeed: 1.0,
    cooldownSeconds: 30,
    canBeReinforced: true,
    // gate: 0 if no 'food' or 'bowl' prop | multiplicative | range: [0, 1.30]
    score: (s, env) => {
        const hasFood = env.placedProps.some((p) =>
            p.tags.some((t) => t === 'food' || t === 'bowl')
        );
        if (!hasFood) return 0;

        const hungerNeed = scaleLinear([0, 1], [1, 0]).clamp(true)(s.drives.hunger);
        const appetiteScale = scaleLinear([0, 1], [0.65, 1.30]).clamp(true)(s.genome.appetite);

        return hungerNeed * appetiteScale;
    },
    onTick: (s, dt) => {
        s.drives.hunger += 0.045 * dt;
        s.drives.comfort += 0.008 * dt;
    },
    present: present,
};

export const tapGlass: Action = {
    id: 'tap_glass',
    durationSeconds: 7,
    moveSpeed: 1.2,
    cooldownSeconds: 40,
    canBeReinforced: true,
    // range: [0, 1.33]
    score: (s, env) => {
        const loneliness =
            scaleLinear([0, 1], [1, 0]).clamp(true)(s.drives.affection) *
            scaleLinear([0, 1], [0.35, 0.80]).clamp(true)(s.genome.attachment);
        const flockNeed =
            scaleLinear([0, 1], [1, 0]).clamp(true)(s.drives.throngBond) *
            scaleLinear([0, 1], [0, 0.25]).clamp(true)(s.genome.sociality);
        const vocality = scaleLinear([0, 1], [0, 0.16]).clamp(true)(s.genome.vocality);
        const rainBoost =
            env.weather === 'rain' || env.weather === 'foggy' ? 0.12 : 0;
        const shynessPenalty = scaleLinear([0, 1], [0.12, 0]).clamp(true)(s.genome.boldness);

        return Math.max(
            0,
            loneliness + flockNeed + vocality + rainBoost - shynessPenalty
        );
    },
    onTick: (s, dt) => {
        s.drives.affection += 0.012 * dt;
        s.drives.stimulation += 0.008 * dt;
    },
    present: present,
};

export const stareCamera: Action = {
    id: 'stare_camera',
    durationSeconds: 8,
    cooldownSeconds: 45,
    canBeReinforced: true,
    // bias: -0.15 suppresses timid/loud pets to 0 | range: [0, 0.35]
    score: (s) => {
        const boldness = scaleLinear([0, 1], [0, 0.20]).clamp(true)(s.genome.boldness);
        const curiosity = scaleLinear([0, 1], [0, 0.15]).clamp(true)(s.genome.curiosity);
        const quietness = scaleLinear([0, 1], [0.15, 0]).clamp(true)(s.genome.vocality);

        return Math.max(0, boldness + curiosity + quietness - 0.15);
    },
    onTick: (s, dt) => {
        s.drives.affection += 0.005 * dt;
    },
    present: present,
};

export const coldShoulder: Action = {
    id: 'cold_shoulder',
    durationSeconds: 12,
    moveSpeed: 0.9,
    cooldownSeconds: 60,
    canBeReinforced: false,
    // bias: -0.35 prevents calm pets from sulking | range: [0, 0.64]
    score: (s, env) => {
        const dirtiness = Math.min(s.drives.hygiene, env.cleanliness);
        const stress = scaleLinear([0, 1], [0.45, 0]).clamp(true)(s.drives.comfort);
        // Hinge: 0 when cleanliness/hygiene >= 0.4, ramps up to 0.16 at 0
        const messy =
            scaleLinear([0, 0.4], [0.16, 0]).clamp(true)(dirtiness) * s.genome.pickiness;
        const aggression = scaleLinear([0, 1], [0, 0.20]).clamp(true)(s.genome.aggression);
        const aloofness = scaleLinear([0, 1], [0.18, 0]).clamp(true)(s.genome.attachment);

        return Math.max(0, stress + messy + aggression + aloofness - 0.35);
    },
    onTick: (s, dt) => {
        s.drives.comfort += 0.01 * dt;
    },
    present: present,
};

export const recoil: Action = {
    id: 'recoil',
    durationSeconds: 3,
    moveSpeed: 2.0,
    cooldownSeconds: 5,
    canBeReinforced: false,
    score: () => 0,
    onTick: (s, dt) => {
        s.drives.comfort -= 0.02 * dt;
    },
    present: present,
};

export const ALL_ACTIONS: Action[] = [
    idle,
    wander,
    nap,
    inspectProp,
    playToy,
    bolt,
    groom,
    warmUp,
    eat,
    tapGlass,
    stareCamera,
    coldShoulder,
    recoil,
];