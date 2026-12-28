import {
    clamp,
    inRange,
    intersectionWith,
    isEqual,
    minBy,
    range,
} from 'es-toolkit';
import PF from 'pathfinding';
import { Random } from 'random-js';
import { P, match } from 'ts-pattern';

import {
    Environment,
    FloorProp,
    Prop,
    Rotation,
    TileCoordinate,
    WallProp,
} from './types';

export const GRID_SIZE = 8;
export const WALL_HEIGHT = 4; 

const ALL_TILES: TileCoordinate[] = range(GRID_SIZE).flatMap((x) =>
    range(GRID_SIZE).map((z) => ({ x, z }))
);

const finder = new PF.AStarFinder({
    allowDiagonal: false,
    dontCrossCorners: true,
});

export function toGridTile(pos: { x: number; z: number }): TileCoordinate {
    return {
        x: clamp(Math.round(pos.x), 0, GRID_SIZE - 1),
        z: clamp(Math.round(pos.z), 0, GRID_SIZE - 1),
    };
}

export function distance(a: TileCoordinate, b: TileCoordinate): number {
    return Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
}

export function getFootprint(
    tile: TileCoordinate,
    size: { w: number; d: number },
    rotation: Rotation
): TileCoordinate[] {
    const swapped = rotation === 90 || rotation === 270;
    const spanW = swapped ? size.d : size.w;
    const spanD = swapped ? size.w : size.d;

    return range(spanW).flatMap((dx) =>
        range(spanD).map((dz) => ({
            x: tile.x + dx,
            z: tile.z + dz,
        }))
    );
}

export function getFloorFootprint(prop: FloorProp): TileCoordinate[] {
    return getFootprint(prop.tile, prop.size, prop.rotation);
}

export function getWallCells(prop: WallProp): { u: number; v: number }[] {
    return range(prop.size.w).flatMap((du) =>
        range(prop.size.h).map((dv) => ({
            u: prop.offset + du,
            v: prop.elevation + dv,
        }))
    );
}

export function getInteractionTiles(prop: Prop): TileCoordinate[] {
    return match(prop)
        .with({ layer: 'wall' }, (wallProp) =>
            range(wallProp.size.w).map((du) => {
                const along = wallProp.offset + du;
                return match(wallProp.wall)
                    .with('back', () => ({ x: along, z: 0 }))
                    .with('left', () => ({ x: 0, z: along }))
                    .with('right', () => ({ x: GRID_SIZE - 1, z: along }))
                    .exhaustive();
            })
        )
        .with({ layer: P.union('floor', 'rug') }, (floorProp) =>
            getFloorFootprint(floorProp)
        )
        .exhaustive();
}

export function canPlaceProp(candidate: Prop, existingProps: Prop[]): boolean {
    const others = existingProps.filter((p) => p.id !== candidate.id);

    return match(candidate)
        .with({ layer: 'wall' }, (wall) => {
            if (wall.size.w <= 0 || wall.size.h <= 0) return false;
            const cells = getWallCells(wall);
            const insideWall = cells.every(
                (c) =>
                    inRange(c.u, 0, GRID_SIZE) && inRange(c.v, 0, WALL_HEIGHT)
            );
            if (!insideWall) return false;

            const occupied = others
                .filter(
                    (p): p is WallProp =>
                        p.layer === 'wall' && p.wall === wall.wall
                )
                .flatMap(getWallCells);

            return intersectionWith(cells, occupied, isEqual).length === 0;
        })
        .with({ layer: P.union('floor', 'rug') }, (floor) => {
            if (floor.size.w <= 0 || floor.size.d <= 0) return false;
            const tiles = getFloorFootprint(floor);
            const insideRoom = tiles.every(
                (t) =>
                    inRange(t.x, 0, GRID_SIZE) && inRange(t.z, 0, GRID_SIZE)
            );
            if (!insideRoom) return false;

            const occupied = others
                .filter((p): p is FloorProp => p.layer === floor.layer)
                .flatMap(getFloorFootprint);

            return intersectionWith(tiles, occupied, isEqual).length === 0;
        })
        .exhaustive();
}

export function buildGrid(props: Prop[]): PF.Grid {
    const grid = new PF.Grid(GRID_SIZE, GRID_SIZE);

    const blockedTiles = props
        .filter((p): p is FloorProp => p.layer !== 'wall' && !p.walkable)
        .flatMap(getFloorFootprint)
        .filter((t) => grid.isInside(t.x, t.z));

    for (const tile of blockedTiles) {
        grid.setWalkableAt(tile.x, tile.z, false);
    }

    return grid;
}

export function findPath(
    start: TileCoordinate,
    goal: TileCoordinate,
    grid: PF.Grid
): TileCoordinate[] {
    const insideBounds =
        grid.isInside(start.x, start.z) && grid.isInside(goal.x, goal.z);
    if (
        !insideBounds ||
        !grid.isWalkableAt(goal.x, goal.z) ||
        isEqual(start, goal)
    ) {
        return [];
    }

    const rawPath = finder.findPath(
        start.x,
        start.z,
        goal.x,
        goal.z,
        grid.clone()
    );

    return rawPath.slice(1).map(([x, z]) => ({ x, z }));
}

export function findNearestAdjacent(
    from: TileCoordinate,
    targets: TileCoordinate | TileCoordinate[],
    grid: PF.Grid
): TileCoordinate | null {
    const list = Array.isArray(targets) ? targets : [targets];

    const walkableTargets = list.filter(
        (t) => grid.isInside(t.x, t.z) && grid.isWalkableAt(t.x, t.z)
    );
    if (walkableTargets.length > 0) {
        return minBy(walkableTargets, (t) => distance(from, t)) ?? null;
    }

    const candidates = list
        .filter((t) => grid.isInside(t.x, t.z))
        .flatMap((t) =>
            grid.getNeighbors(
                grid.getNodeAt(t.x, t.z),
                PF.DiagonalMovement.Never
            )
        )
        .map((node) => ({ x: node.x, z: node.y }));

    return minBy(candidates, (tile) => distance(from, tile)) ?? null;
}

export function pickWalkableTile(
    grid: PF.Grid,
    rng: Random,
    filter?: (tile: TileCoordinate) => boolean
): TileCoordinate | null {
    const candidates = ALL_TILES.filter(
        (tile) => grid.isWalkableAt(tile.x, tile.z) && (!filter || filter(tile))
    );
    return candidates.length > 0 ? rng.pick(candidates) : null;
}

export function pickPropByTags(
    env: Environment,
    tags: string[],
    rng: Random
): Prop | null {
    const matches = env.placedProps.filter((p) =>
        p.tags.some((t) => tags.includes(t))
    );
    return matches.length ? rng.pick(matches) : null;
}