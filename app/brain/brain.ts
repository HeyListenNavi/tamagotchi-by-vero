import { clamp, maxBy } from 'es-toolkit';

import { ALL_ACTIONS, idle, recoil } from './actions';
import type { Action, CreatureState, Environment } from './types';
import { Random } from 'random-js';

const FOCUS_WEIGHT = 0.2;
const RANDOM_NOISE_WEIGHT = 0.08;

export interface ActionDecision {
    action: Action;
    score: number;
    reason: string;
}

// score + habit + focus + random noise weight
export function pickAction(
    state: CreatureState,
    env: Environment,
    rng: Random 
): ActionDecision {
    const candidates: { action: Action; score: number }[] = [];
    const stillRunning = state.actionTimer < state.currentAction.durationSeconds;

    for (const action of ALL_ACTIONS) {
        if (action === recoil) continue;

        const isOnCooldown = (state.cooldowns.get(action) ?? 0) > 0;
        const isInProgress = action === state.currentAction && stillRunning;

        if (isOnCooldown && !isInProgress) {
            continue;
        }

        let score = action.score(state, env);
        const habitBonus = state.habitBonuses[action.id] ?? 0;

        score += clamp(habitBonus, -0.25, 0.35);

        if (isInProgress) {
            score += FOCUS_WEIGHT;
        }

        score += (rng.realZeroToOneExclusive() - 0.5) * RANDOM_NOISE_WEIGHT;

        candidates.push({ action, score });
    }

    const winner = maxBy(candidates, (c) => c.score) ?? { action: idle, score: 0 };

    return {
        action: winner.action,
        score: winner.score,
        reason: `Highest score (${winner.score.toFixed(2)})`,
    };
}
