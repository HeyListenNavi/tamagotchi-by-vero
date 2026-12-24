import { scaleLinear } from 'd3-scale';
import type { Action, Quirk, Trigger } from './types';

const present = (): void => { };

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

        return (
            boredom +
            exploration +
            restlessness +
            boldness +
            ownerWalking +
            windyCuriosity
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

        return Math.max(
            0,
            fatigue +
            laziness +
            stormHide +
            weatherCozy +
            lowBatteryDrowse -
            messyPenalty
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

export const zoomies: Action = {
    id: 'zoomies',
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

        return Math.max(
            0,
            playNeed +
            restlessness +
            playGene +
            aggression +
            windyBonus +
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
    zoomies,
    groom,
    warmUp,
    eat,
    tapGlass,
    stareCamera,
    coldShoulder,
    recoil,
];

export const chargerConnected: Trigger = {
    id: 'charger_connected',
    label: 'Phone plugged into charger',
    isActive: (_s, env) => env.isCharging,
};

export const lowBattery: Trigger = {
    id: 'low_battery',
    label: 'Battery below 20% and unplugged',
    isActive: (_s, env) => env.batteryLevel < 0.2 && !env.isCharging,
};

export const phoneShaking: Trigger = {
    id: 'phone_shaking',
    label: 'Phone is being shaken',
    isActive: (_s, env) => env.isShaking,
};

export const ownerWalking: Trigger = {
    id: 'owner_walking',
    label: 'Owner is walking',
    isActive: (_s, env) => env.isWalking,
};

export const lightsOut: Trigger = {
    id: 'lights_out',
    label: 'Ambient light is very dim',
    isActive: (_s, env) => env.lightLevel < 0.2,
};

export const lateNight: Trigger = {
    id: 'late_night',
    label: 'Late night (23:00-03:59)',
    isActive: (_s, env) => env.hourOfDay >= 23 || env.hourOfDay <= 3,
};

export const morningHours: Trigger = {
    id: 'morning_hours',
    label: 'Morning (06:00-09:59)',
    isActive: (_s, env) => env.hourOfDay >= 6 && env.hourOfDay <= 9,
};

export const rainyWeather: Trigger = {
    id: 'rainy_weather',
    label: 'Raining outside',
    isActive: (_s, env) => env.weather === 'rain',
};

export const stormyWeather: Trigger = {
    id: 'stormy_weather',
    label: 'Storm outside',
    isActive: (_s, env) => env.weather === 'storm',
};

export const coldWeather: Trigger = {
    id: 'cold_weather',
    label: 'Cold or snowy weather',
    isActive: (_s, env) => env.weather === 'cold' || env.weather === 'snow',
};

export const windyWeather: Trigger = {
    id: 'windy_weather',
    label: 'Windy weather',
    isActive: (_s, env) => env.weather === 'windy',
};

export const hungryPangs: Trigger = {
    id: 'hungry_pangs',
    label: 'Hunger below 0.35',
    isActive: (s) => s.drives.hunger < 0.35,
};

export const messyRoom: Trigger = {
    id: 'messy_room',
    label: 'Pet hygiene or room cleanliness below 0.35',
    isActive: (s, env) => s.drives.hygiene < 0.35 || env.cleanliness < 0.35,
};

export const boxAvailable: Trigger = {
    id: 'box_available',
    label: 'Box in room and getting sleepy',
    isActive: (s, env) =>
        s.drives.energy < 0.6 &&
        env.placedProps.some((p) => p.tags.includes('box')),
};

export const lonelyState: Trigger = {
    id: 'lonely_state',
    label: 'Affection below 0.40',
    isActive: (s) => s.drives.affection < 0.4,
};

export const ALL_TRIGGERS: Trigger[] = [
    chargerConnected,
    lowBattery,
    phoneShaking,
    ownerWalking,
    lightsOut,
    lateNight,
    morningHours,
    rainyWeather,
    stormyWeather,
    coldWeather,
    windyWeather,
    hungryPangs,
    messyRoom,
    boxAvailable,
    lonelyState,
];

export const QUIRK_POOL: Quirk[] = [
    {
        id: 'charge_agitation',
        name: 'Charge Agitation',
        description: 'Exhibits sudden bursts of high-speed movement when connected to power.',
        trigger: chargerConnected,
        action: zoomies,
        strength: 0.85,
        chance: 0.75,
        cooldownSeconds: 240,
    },
    {
        id: 'charge_proximity',
        name: 'Charge Proximity',
        description: 'Moves toward a warm surface or light source while charging.',
        trigger: chargerConnected,
        action: warmUp,
        strength: 0.8,
        chance: 0.85,
        cooldownSeconds: 180,
    },
    {
        id: 'low_reserve_dormancy',
        name: 'Low-Reserve Dormancy',
        description: 'Retreats to rest when battery drops below 20% while unplugged.',
        trigger: lowBattery,
        action: nap,
        strength: 0.85,
        chance: 0.9,
        cooldownSeconds: 180,
    },
    {
        id: 'motion_reactivity',
        name: 'Motion Reactivity',
        description: 'Reacts with rapid, erratic movement when the device is shaken.',
        trigger: phoneShaking,
        action: zoomies,
        strength: 0.9,
        chance: 0.8,
        cooldownSeconds: 90,
    },
    {
        id: 'kinetic_mirroring',
        name: 'Kinetic Mirroring',
        description: 'Paces across the room in response to owner movement.',
        trigger: ownerWalking,
        action: wander,
        strength: 0.75,
        chance: 0.75,
        cooldownSeconds: 60,
    },
    {
        id: 'darkness_vigil',
        name: 'Darkness Vigil',
        description: 'Holds a steady gaze on the camera when ambient light drops low.',
        trigger: lightsOut,
        action: stareCamera,
        strength: 0.8,
        chance: 0.75,
        cooldownSeconds: 180,
    },
    {
        id: 'nocturnal_restlessness',
        name: 'Nocturnal Restlessness',
        description: 'Undergoes sudden surges of activity between 23:00 and 03:59.',
        trigger: lateNight,
        action: zoomies,
        strength: 0.85,
        chance: 0.8,
        cooldownSeconds: 180,
    },
    {
        id: 'morning_observation',
        name: 'Morning Observation',
        description: 'Orients directly toward the camera during morning hours.',
        trigger: morningHours,
        action: stareCamera,
        strength: 0.75,
        chance: 0.7,
        cooldownSeconds: 240,
    },
    {
        id: 'rain_approach',
        name: 'Rain Approach',
        description: 'Moves to the front glass boundary during rainfall.',
        trigger: rainyWeather,
        action: tapGlass,
        strength: 0.8,
        chance: 0.75,
        cooldownSeconds: 180,
    },
    {
        id: 'storm_withdrawal',
        name: 'Storm Withdrawal',
        description: 'Remains asleep for the duration of storm conditions.',
        trigger: stormyWeather,
        action: nap,
        strength: 0.9,
        chance: 0.9,
        cooldownSeconds: 120,
    },
    {
        id: 'thermal_seeking',
        name: 'Thermal Seeking',
        description: 'Prioritizes lamps, bedding, or sheltered spots during cold or snowy weather.',
        trigger: coldWeather,
        action: warmUp,
        strength: 0.85,
        chance: 0.85,
        cooldownSeconds: 120,
    },
    {
        id: 'wind_sensitivity',
        name: 'Wind Sensitivity',
        description: 'Shows increased engagement with toys during windy weather.',
        trigger: windyWeather,
        action: playToy,
        strength: 0.8,
        chance: 0.8,
        cooldownSeconds: 120,
    },
    {
        id: 'hunger_signaling',
        name: 'Hunger Signaling',
        description: 'Taps the glass repeatedly when hunger drops low.',
        trigger: hungryPangs,
        action: tapGlass,
        strength: 0.85,
        chance: 0.85,
        cooldownSeconds: 90,
    },
    {
        id: 'sanitation_aversion',
        name: 'Sanitation Aversion',
        description: 'Withdraws and avoids interaction when hygiene or room cleanliness is low.',
        trigger: messyRoom,
        action: coldShoulder,
        strength: 0.85,
        chance: 0.8,
        cooldownSeconds: 120,
    },
    {
        id: 'enclosure_preference',
        name: 'Enclosure Preference',
        description: 'Favors resting inside enclosed boxes over standard bedding.',
        trigger: boxAvailable,
        action: nap,
        strength: 0.85,
        chance: 0.9,
        cooldownSeconds: 90,
    },
    {
        id: 'isolation_fixation',
        name: 'Isolation Fixation',
        description: 'Maintains unblinking eye contact when affection drops low.',
        trigger: lonelyState,
        action: stareCamera,
        strength: 0.75,
        chance: 0.7,
        cooldownSeconds: 120,
    },
];
