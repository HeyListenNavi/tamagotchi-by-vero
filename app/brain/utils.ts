import { MersenneTwister19937, Random } from 'random-js';

export function createRng(seed: number): Random {
    return new Random(MersenneTwister19937.seed(seed));
}

export function createRuntimeRng(): Random {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
    return createRng(seed);
}