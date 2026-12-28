
import { maxBy } from 'es-toolkit/array/maxBy';
import { uniqBy } from 'es-toolkit/array/uniqBy';
import { Random } from 'random-js';
import {
    bolt,
    coldShoulder,
    nap,
    playToy,
    stareCamera,
    tapGlass,
    wander,
    warmUp,
} from './actions';
import { CreatureState, Environment, Quirk, Trigger } from './types';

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
    isActive: (_s, env) => env.hourOfDay >= 23 || env.hourOfDay < 4,
};

export const morningHours: Trigger = {
    id: 'morning_hours',
    label: 'Morning (06:00-09:59)',
    isActive: (_s, env) => env.hourOfDay >= 6 && env.hourOfDay < 10,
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
        id: 'bolt_on_charge',
        name: 'Chispazo de energía',
        description:
            'Se pone a correr de un lado a otro cuando conectas el cargador.',
        trigger: chargerConnected,
        action: bolt,
        strength: 0.85,
        chance: 0.75,
        cooldownSeconds: 240,
    },
    {
        id: 'warm_on_charge',
        name: 'Rincón tibio',
        description:
            'Se acerca a un lugar cálido o a la luz mientras el teléfono se carga.',
        trigger: chargerConnected,
        action: warmUp,
        strength: 0.8,
        chance: 0.85,
        cooldownSeconds: 180,
    },
    {
        id: 'nap_on_low_battery',
        name: 'Siesta de reserva',
        description:
            'Se acurruca a dormir cuando la batería baja del 20% sin estar cargando.',
        trigger: lowBattery,
        action: nap,
        strength: 0.85,
        chance: 0.9,
        cooldownSeconds: 180,
    },
    {
        id: 'bolt_on_shake',
        name: 'Salto inquieto',
        description:
            'Da carreras rápidas e inquietas cada vez que agitas el teléfono.',
        trigger: phoneShaking,
        action: bolt,
        strength: 0.9,
        chance: 0.8,
        cooldownSeconds: 90,
    },
    {
        id: 'wander_on_walk',
        name: 'Compañero de paseo',
        description:
            'Da vueltas por su cuarto siguiendo tu ritmo cuando sales a caminar.',
        trigger: ownerWalking,
        action: wander,
        strength: 0.75,
        chance: 0.75,
        cooldownSeconds: 60,
    },
    {
        id: 'stare_on_dark',
        name: 'Mirada en la penumbra',
        description:
            'Se queda mirándote fijamente hacia la cámara cuando hay poca luz.',
        trigger: lightsOut,
        action: stareCamera,
        strength: 0.8,
        chance: 0.75,
        cooldownSeconds: 180,
    },
    {
        id: 'bolt_on_late_night',
        name: 'Aventura de madrugada',
        description:
            'Se llena de energía y corre sin parar entre las 23:00 y las 03:59.',
        trigger: lateNight,
        action: bolt,
        strength: 0.85,
        chance: 0.8,
        cooldownSeconds: 180,
    },
    {
        id: 'stare_on_morning',
        name: 'Saludo matutino',
        description:
            'Busca tu mirada en la cámara durante las mañanas.',
        trigger: morningHours,
        action: stareCamera,
        strength: 0.75,
        chance: 0.7,
        cooldownSeconds: 240,
    },
    {
        id: 'tap_on_rain',
        name: 'Curioso de la lluvia',
        description:
            'Se acerca al cristal y da golpecitos suaves cuando está lloviendo.',
        trigger: rainyWeather,
        action: tapGlass,
        strength: 0.8,
        chance: 0.75,
        cooldownSeconds: 180,
    },
    {
        id: 'nap_on_storm',
        name: 'Siesta de tormenta',
        description:
            'Se refugia en una siesta tranquila mientras dura la tormenta.',
        trigger: stormyWeather,
        action: nap,
        strength: 0.9,
        chance: 0.9,
        cooldownSeconds: 120,
    },
    {
        id: 'warm_on_cold',
        name: 'Alma friolenta',
        description:
            'Cuando hace frío o nieva, busca la lámpara, su cama o un rincón abrigado.',
        trigger: coldWeather,
        action: warmUp,
        strength: 0.85,
        chance: 0.85,
        cooldownSeconds: 120,
    },
    {
        id: 'play_on_wind',
        name: 'Brisa juguetona',
        description:
            'Se anima a jugar más con sus juguetes cuando hace viento afuera.',
        trigger: windyWeather,
        action: playToy,
        strength: 0.8,
        chance: 0.8,
        cooldownSeconds: 120,
    },
    {
        id: 'tap_on_hungry',
        name: 'Aviso de apetito',
        description:
            'Da golpecitos en el cristal para recordarte que ya tiene hambre.',
        trigger: hungryPangs,
        action: tapGlass,
        strength: 0.85,
        chance: 0.85,
        cooldownSeconds: 90,
    },
    {
        id: 'ignore_on_messy',
        name: 'Delicado con el orden',
        description:
            'Se aleja y te da la espalda cuando hace falta limpieza.',
        trigger: messyRoom,
        action: coldShoulder,
        strength: 0.85,
        chance: 0.8,
        cooldownSeconds: 120,
    },
    {
        id: 'nap_on_box',
        name: 'Fan de las cajas',
        description:
            'Cuando le da sueño, prefiere descansar dentro de una caja antes que en su cama.',
        trigger: boxAvailable,
        action: nap,
        strength: 0.85,
        chance: 0.9,
        cooldownSeconds: 90,
        preferredPropTags: ['box'],
    },
    {
        id: 'stare_on_lonely',
        name: 'Mirada que extraña',
        description:
            'Se queda mirándote sin parpadear cuando le hace falta cariño.',
        trigger: lonelyState,
        action: stareCamera,
        strength: 0.75,
        chance: 0.7,
        cooldownSeconds: 120,
    },
];

export class QuirkSystem {
    constructor(private readonly rng: Random) {}

    static rollBirthQuirks(rng: Random, count = 2): Quirk[] {
        const shuffled = rng.shuffle([...QUIRK_POOL]);

        return uniqBy(shuffled, (q) => q.trigger.id)
            .slice(0, count)
            .map((base) => ({
                ...base,
                strength: 0.75 + rng.realZeroToOneExclusive() * 0.2, // 0.75..0.95
            }));
    }

    check(state: CreatureState, env: Environment): Quirk | null {
        const firing = state.quirks.filter((quirk) => {
            const quirkOnCooldown = (state.cooldowns.get(quirk) ?? 0) > 0;
            const actionOnCooldown =
                (state.cooldowns.get(quirk.action) ?? 0) > 0;
            if (quirkOnCooldown || actionOnCooldown) return false;
            if (!quirk.trigger.isActive(state, env)) return false;
            return this.rng.bool(quirk.chance ?? 1);
        });

        return maxBy(firing, (q) => q.strength) ?? null;
    }
}
