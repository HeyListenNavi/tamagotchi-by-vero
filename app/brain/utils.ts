import { MersenneTwister19937, Random } from 'random-js';

export function createRng(seed: number): Random {
    return new Random(MersenneTwister19937.seed(seed));
}