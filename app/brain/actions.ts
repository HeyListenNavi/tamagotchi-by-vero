import { scaleLinear, scalePow, scaleSqrt } from 'd3-scale';
import { clamp } from 'es-toolkit';
import { GRID_SIZE, pickPropByTags, pickWalkableTile } from './grid';
import { Action, CreatureState, Environment, Prop, TargetPick } from './types';

const NONE: TargetPick = { propInstanceId: null, tile: null };

const propPick = (prop: Prop | null): TargetPick =>
    prop ? { propInstanceId: prop.id, tile: null } : NONE;


const present = (): void => {};

const DAY_NIGHT_WEIGHT = 0.15;

function getDayNightMood(state: CreatureState, env: Environment): number {
    const isNight = env.hourOfDay >= 22 || env.hourOfDay < 5;
    const nightLover = state.genome.nocturnality;
    const timeMood = isNight ? nightLover * 2 - 1 : 1 - nightLover * 2;
    const darkMood = env.lightLevel < 0.25 ? (nightLover - 0.5) * 0.4 : 0;
    return clamp(timeMood + darkMood, -1, 1);
}

export const idle: Action = {
    id: 'idle',
    durationSeconds: 25,
    cooldownSeconds: 0,
    canBeReinforced: false,
    // range: [0.18, 0.30]
    score: (() => {
        const fromRestlessness = scaleLinear([0, 1], [0.3, 0.18]).clamp(true);

        return (s: CreatureState) => fromRestlessness(s.genome.restlessness);
    })(),
    onTick: (s, dt) => {
        s.drives.energy += 0.0025 * dt;
    },
    present,
};

export const wander: Action = {
    id: 'wander',
    pickTarget: (_s, _e, rng, grid) => ({
        propInstanceId: null,
        tile: pickWalkableTile(grid, rng),
    }),
    durationSeconds: 25,
    cooldownSeconds: 60, // 25s active + 35s break
    moveSpeed: 1.0,
    canBeReinforced: true,
    // range: [0, 1.38]
    score: (() => {
        const fromBoredom = scaleSqrt()
            .domain([0, 1])
            .range([0, 0.45])
            .clamp(true);
        const fromExploration = scaleLinear([0, 1], [0, 0.22]).clamp(true);
        const fromRestlessness = scaleLinear([0, 1], [0, 0.18]).clamp(true);
        const fromBoldness = scaleLinear([0, 1], [0, 0.08]).clamp(true);
        const fromWindyCuriosity = scaleLinear([0, 1], [0, 0.1]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            const boredom = fromBoredom(1 - s.drives.stimulation);
            const exploration = fromExploration(s.genome.exploration);
            const restlessness = fromRestlessness(s.genome.restlessness);
            const boldness = fromBoldness(s.genome.boldness);
            const ownerWalking = env.isWalking ? 0.2 : 0;
            const windyCuriosity =
                env.weather === 'windy'
                    ? fromWindyCuriosity(s.genome.curiosity)
                    : 0;
            const dayNight = getDayNightMood(s, env) * DAY_NIGHT_WEIGHT;

            return Math.max(
                0,
                boredom +
                    exploration +
                    restlessness +
                    boldness +
                    ownerWalking +
                    windyCuriosity +
                    dayNight
            );
        };
    })(),
    onTick: (s, dt) => {
        s.drives.energy -= 0.0018 * dt;
        s.drives.stimulation += 0.006 * dt;
    },
    present,
};

export const nap: Action = {
    id: 'nap',
    pickTarget: (s, env, rng, grid) => {
        if (env.weather === 'hot') {
            return { propInstanceId: null, tile: pickWalkableTile(grid, rng) };
        }
        if (
            (env.weather === 'storm' || env.weather === 'windy') &&
            s.genome.boldness < 0.45
        ) {
            const box = pickPropByTags(env, ['box'], rng);
            if (box) return propPick(box);
        }
        return propPick(
            pickPropByTags(env, ['bed', 'box', 'rug', 'perch'], rng)
        );
    },
    durationSeconds: 120,
    cooldownSeconds: 300, // 120s nap + 180s awake break
    moveSpeed: 0.75,
    canBeReinforced: true,
    // range: [0, 2.05]
    score: (() => {
        const fromFatigue = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 1.15])
            .clamp(true);
        const fromRestlessness = scaleLinear([0, 1], [0.12, 0]).clamp(true);
        const stormHideScale = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 0.45])
            .clamp(true);
        const coldCozyScale = scaleLinear([0, 1], [0, 0.15]).clamp(true);
        const messyPenaltyScale = scaleLinear([0, 1], [0, 0.2]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            const fatigue = fromFatigue(1 - s.drives.energy);
            const laziness = fromRestlessness(s.genome.restlessness);
            const stormHide =
                env.weather === 'storm'
                    ? stormHideScale(1 - s.genome.boldness)
                    : 0;

            const weatherCozy =
                env.weather === 'rain' || env.weather === 'foggy'
                    ? 0.12
                    : env.weather === 'cold' || env.weather === 'snow'
                      ? coldCozyScale(s.genome.warmthSeeking)
                      : 0;

            const lowBatteryDrowse =
                env.batteryLevel < 0.2 && !env.isCharging ? 0.18 : 0;
            const messyPenalty =
                s.drives.hygiene < 0.35 || env.cleanliness < 0.35
                    ? messyPenaltyScale(s.genome.pickiness)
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
        };
    })(),
    onTick: (s, dt) => {
        s.drives.energy += 0.0085 * dt;
        s.drives.comfort += 0.003 * dt;
        s.drives.warmth += 0.0055 * dt;
    },
    present,
};

export const inspectProp: Action = {
    id: 'inspect_prop',
    pickTarget: (_s, env, rng) =>
        env.placedProps.length ? propPick(rng.pick(env.placedProps)) : NONE,
    durationSeconds: 20,
    cooldownSeconds: 60, // 20s active + 40s break
    moveSpeed: 1.0,
    canBeReinforced: true,
    // gate: 0 if no props placed | range: [0, 1.10]
    score: (() => {
        const fromBoredom = scaleSqrt()
            .domain([0, 1])
            .range([0, 0.55])
            .clamp(true);
        const fromCuriosity = scaleLinear([0, 1], [0, 0.3]).clamp(true);
        const fromExploration = scaleLinear([0, 1], [0, 0.15]).clamp(true);
        const fromBoldness = scaleLinear([0, 1], [0, 0.1]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            if (env.placedProps.length === 0) return 0;

            return (
                fromBoredom(1 - s.drives.stimulation) +
                fromCuriosity(s.genome.curiosity) +
                fromExploration(s.genome.exploration) +
                fromBoldness(s.genome.boldness)
            );
        };
    })(),
    onTick: (s, dt) => {
        s.drives.stimulation += 0.012 * dt;
        s.drives.energy -= 0.0015 * dt;
    },
    present,
};

export const playToy: Action = {
    id: 'play_toy',
    pickTarget: (_s, env, rng, grid) => {
        const toy = pickPropByTags(env, ['toy', 'box'], rng);
        if (toy) return propPick(toy);
        return { propInstanceId: null, tile: pickWalkableTile(grid, rng) };
    },
    durationSeconds: 25,
    cooldownSeconds: 85, // 25s active + 60s break
    moveSpeed: 1.5,
    canBeReinforced: true,
    // gate: 0 if energy < 0.2 | range: [0, 1.05] (no toy: [0, 0.4725])
    score: (() => {
        const fromPlayNeed = scaleSqrt()
            .domain([0, 1])
            .range([0, 0.65])
            .clamp(true);
        const fromPlayGene = scaleLinear([0, 1], [0, 0.28]).clamp(true);
        const fromRestlessness = scaleLinear([0, 1], [0, 0.12]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            if (s.drives.energy < 0.2) return 0;

            const hasToy = env.placedProps.some((p) => p.tags.includes('toy'));
            const toyFactor = hasToy ? 1.0 : 0.45;

            return (
                (fromPlayNeed(1 - s.drives.playfulness) +
                    fromPlayGene(s.genome.playfulness) +
                    fromRestlessness(s.genome.restlessness)) *
                toyFactor
            );
        };
    })(),
    onTick: (s, dt) => {
        s.drives.playfulness += 0.016 * dt;
        s.drives.stimulation += 0.012 * dt;
        s.drives.energy -= 0.005 * dt;
    },
    present,
};

export const bolt: Action = {
    id: 'bolt',
    pickTarget: (_s, _e, rng, grid) => ({
        propInstanceId: null,
        tile: pickWalkableTile(grid, rng),
    }),
    durationSeconds: 15,
    cooldownSeconds: 150, // 15s sprint + 135s break
    moveSpeed: 2.3,
    canBeReinforced: true,
    // gate: 0 if energy < 0.3 | bias: -0.30 keeps sprints rare | range: [0, 1.01]
    score: (() => {
        const fromPlayNeed = scalePow()
            .exponent(3)
            .domain([0, 1])
            .range([0, 0.4])
            .clamp(true);
        const fromRestlessness = scaleLinear([0, 1], [0, 0.28]).clamp(true);
        const fromPlayGene = scaleLinear([0, 1], [0, 0.18]).clamp(true);
        const fromAggression = scaleLinear([0, 1], [0, 0.08]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            if (s.drives.energy < 0.3) return 0;

            const playNeed = fromPlayNeed(1 - s.drives.playfulness);
            const restlessness = fromRestlessness(s.genome.restlessness);
            const playGene = fromPlayGene(s.genome.playfulness);
            const aggression = fromAggression(s.genome.aggression);
            const windyBonus = env.weather === 'windy' ? 0.12 : 0;
            const walkingBonus = env.isWalking ? 0.1 : 0;
            const dayNight = getDayNightMood(s, env) * DAY_NIGHT_WEIGHT;

            return Math.max(
                0,
                playNeed +
                    restlessness +
                    playGene +
                    aggression +
                    windyBonus +
                    walkingBonus +
                    dayNight -
                    0.3
            );
        };
    })(),
    onTick: (s, dt) => {
        s.drives.playfulness += 0.03 * dt;
        s.drives.stimulation += 0.02 * dt;
        s.drives.energy -= 0.014 * dt;
    },
    present,
};

export const groom: Action = {
    id: 'groom',
    durationSeconds: 22,
    cooldownSeconds: 90, // 22s active + 68s break
    canBeReinforced: true,
    // multiplicative: dirtiness = 0 => score = 0 | range: [0, 1.10]
    score: (() => {
        const fromHygiene = scaleLinear(
            [0, 0.3, 0.7, 1],
            [1, 0.45, 0, 0]
        ).clamp(true);
        const fromCleanliness = scaleLinear(
            [0, 0.3, 0.65, 1],
            [0.7, 0.3, 0, 0]
        ).clamp(true);
        const pickinessScale = scaleLinear([0, 1], [0.45, 1.1]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            const dirtiness = Math.max(
                fromHygiene(s.drives.hygiene),
                fromCleanliness(env.cleanliness)
            );

            return dirtiness * pickinessScale(s.genome.pickiness);
        };
    })(),
    onTick: (s, dt) => {
        s.drives.hygiene += 0.017 * dt;
        s.drives.comfort += 0.005 * dt;
    },
    present,
};

export const warmUp: Action = {
    id: 'warm_up',
    pickTarget: (_s, env, rng) => {
        const prop = pickPropByTags(env, ['lamp', 'bed', 'box', 'rug'], rng);
        return prop
            ? propPick(prop)
            : { propInstanceId: null, tile: { x: 3, z: 3 } };
    },
    durationSeconds: 35,
    cooldownSeconds: 95, // 35s active + 60s break
    moveSpeed: 0.85,
    canBeReinforced: true,
    // gate: 0 if weather === 'hot' | range: [0, 1.58]
    score: (() => {
        const fromChill = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 1])
            .clamp(true);
        const warmthSeekingScale = scaleLinear([0, 1], [0.4, 1.1]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            if (env.weather === 'hot') return 0;

            const chill =
                fromChill(1 - s.drives.warmth) *
                warmthSeekingScale(s.genome.warmthSeeking);
            const coldBoost =
                env.weather === 'cold' || env.weather === 'snow' ? 0.3 : 0;
            const chargerBoost = env.isCharging ? 0.18 : 0;

            return chill + coldBoost + chargerBoost;
        };
    })(),
    onTick: (s, dt) => {
        s.drives.warmth += 0.014 * dt;
        s.drives.comfort += 0.006 * dt;
    },
    present,
};

export const eat: Action = {
    id: 'eat',
    pickTarget: (_s, env, rng) =>
        propPick(pickPropByTags(env, ['food', 'bowl'], rng)),
    durationSeconds: 25,
    cooldownSeconds: 115, // 25s active + 90s break
    moveSpeed: 1.0,
    canBeReinforced: true,
    // gate: 0 if no 'food' or 'bowl' prop | multiplicative | range: [0, 1.30]
    score: (() => {
        const fromHunger = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 1])
            .clamp(true);
        const appetiteScale = scaleLinear([0, 1], [0.65, 1.3]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            const hasFood = env.placedProps.some((p) =>
                p.tags.some((t) => t === 'food' || t === 'bowl')
            );
            if (!hasFood) return 0;

            return (
                fromHunger(1 - s.drives.hunger) *
                appetiteScale(s.genome.appetite)
            );
        };
    })(),
    onTick: (s, dt) => {
        s.drives.hunger += 0.022 * dt;
        s.drives.comfort += 0.004 * dt;
    },
    present,
};

export const tapGlass: Action = {
    id: 'tap_glass',
    pickTarget: (_s, _e, rng, grid) => ({
        propInstanceId: null,
        tile:
            pickWalkableTile(grid, rng, (t) => t.z === GRID_SIZE - 1) ??
            pickWalkableTile(grid, rng),
    }),
    durationSeconds: 15,
    cooldownSeconds: 90, // 15s active + 75s break
    moveSpeed: 1.2,
    canBeReinforced: true,
    // range: [0, 1.33]
    score: (() => {
        const fromLoneliness = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 1])
            .clamp(true);
        const attachmentScale = scaleLinear([0, 1], [0.35, 0.8]).clamp(true);
        const fromThrongBond = scaleLinear(
            [0, 0.4, 0.8, 1],
            [1, 0.5, 0, 0]
        ).clamp(true);
        const socialityScale = scaleLinear([0, 1], [0, 0.25]).clamp(true);
        const fromVocality = scaleLinear([0, 1], [0, 0.16]).clamp(true);
        const shynessPenaltyScale = scaleLinear([0, 1], [0.12, 0]).clamp(true);

        return (s: CreatureState, env: Environment) => {
            const loneliness =
                fromLoneliness(1 - s.drives.affection) *
                attachmentScale(s.genome.attachment);
            const flockNeed =
                fromThrongBond(s.drives.throngBond) *
                socialityScale(s.genome.sociality);
            const vocality = fromVocality(s.genome.vocality);
            const rainBoost =
                env.weather === 'rain' || env.weather === 'foggy' ? 0.12 : 0;
            const shynessPenalty = shynessPenaltyScale(s.genome.boldness);

            return Math.max(
                0,
                loneliness + flockNeed + vocality + rainBoost - shynessPenalty
            );
        };
    })(),
    onTick: (s, dt) => {
        s.drives.affection += 0.01 * dt;
        s.drives.stimulation += 0.006 * dt;
    },
    present,
};

export const stareCamera: Action = {
    id: 'stare_camera',
    durationSeconds: 18,
    cooldownSeconds: 120, // 18s active + 102s break
    canBeReinforced: true,
    // bias: -0.15 suppresses timid/loud pets to 0 | range: [0, 0.35]
    score: (() => {
        const fromBoldness = scaleLinear([0, 1], [0, 0.2]).clamp(true);
        const fromCuriosity = scaleLinear([0, 1], [0, 0.15]).clamp(true);
        const fromQuietness = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 0.15])
            .clamp(true);

        return (s: CreatureState) =>
            Math.max(
                0,
                fromBoldness(s.genome.boldness) +
                    fromCuriosity(s.genome.curiosity) +
                    fromQuietness(1 - s.genome.vocality) -
                    0.15
            );
    })(),
    onTick: (s, dt) => {
        s.drives.affection += 0.004 * dt;
    },
    present,
};

export const coldShoulder: Action = {
    id: 'cold_shoulder',
    pickTarget: (_s, _e, rng, grid) => ({
        propInstanceId: null,
        tile:
            pickWalkableTile(grid, rng, (t) => t.x <= 2 && t.z === 0) ??
            pickWalkableTile(grid, rng),
    }),
    durationSeconds: 30,
    cooldownSeconds: 150, // 30s active + 120s break
    moveSpeed: 0.9,
    canBeReinforced: false,
    // bias: -0.35 prevents calm pets from sulking | range: [0, 0.64]
    score: (() => {
        const fromStress = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 0.45])
            .clamp(true);
        const messyScale = scaleLinear([0, 0.4], [0.16, 0]).clamp(true);
        const fromAggression = scaleLinear([0, 1], [0, 0.2]).clamp(true);
        const fromAloofness = scalePow()
            .exponent(2)
            .domain([0, 1])
            .range([0, 0.18])
            .clamp(true);

        return (s: CreatureState, env: Environment) => {
            const dirtiness = Math.min(s.drives.hygiene, env.cleanliness);
            const stress = fromStress(1 - s.drives.comfort);
            const messy = messyScale(dirtiness) * s.genome.pickiness;
            const aggression = fromAggression(s.genome.aggression);
            const aloofness = fromAloofness(1 - s.genome.attachment);

            return Math.max(0, stress + messy + aggression + aloofness - 0.35);
        };
    })(),
    onTick: (s, dt) => {
        s.drives.comfort += 0.005 * dt;
    },
    present,
};

export const recoil: Action = {
    id: 'recoil',
    durationSeconds: 3,
    cooldownSeconds: 5,
    moveSpeed: 2.0,
    canBeReinforced: false,
    score: () => 0,
    onTick: (s, dt) => {
        s.drives.comfort -= 0.02 * dt;
    },
    present,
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