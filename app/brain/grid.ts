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

export class Grid {
    private constructor(private readonly nav: PF.Grid) {}

    /** Builds a walkability grid where non-walkable floor props block tiles. */
    static fromProps(props: Prop[]): Grid {
        const nav = new PF.Grid(GRID_SIZE, GRID_SIZE);

        const blockedTiles = props
            .filter((p): p is FloorProp => p.layer !== 'wall' && !p.walkable)
            .flatMap(Grid.getFloorFootprint)
            .filter((t) => nav.isInside(t.x, t.z));

        for (const tile of blockedTiles) {
            nav.setWalkableAt(tile.x, tile.z, false);
        }

        return new Grid(nav);
    }

    // ---- Pure helpers (no grid state) ----

    static toTile(pos: { x: number; z: number }): TileCoordinate {
        return {
            x: clamp(Math.round(pos.x), 0, GRID_SIZE - 1),
            z: clamp(Math.round(pos.z), 0, GRID_SIZE - 1),
        };
    }

    static distance(a: TileCoordinate, b: TileCoordinate): number {
        return Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
    }

    static getFootprint(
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

    static getFloorFootprint(prop: FloorProp): TileCoordinate[] {
        return Grid.getFootprint(prop.tile, prop.size, prop.rotation);
    }

    static getWallCells(prop: WallProp): { u: number; v: number }[] {
        return range(prop.size.w).flatMap((du) =>
            range(prop.size.h).map((dv) => ({
                u: prop.offset + du,
                v: prop.elevation + dv,
            }))
        );
    }

    static getInteractionTiles(prop: Prop): TileCoordinate[] {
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
                Grid.getFloorFootprint(floorProp)
            )
            .exhaustive();
    }

    static canPlaceProp(candidate: Prop, existingProps: Prop[]): boolean {
        const others = existingProps.filter((p) => p.id !== candidate.id);

        return match(candidate)
            .with({ layer: 'wall' }, (wall) => {
                if (wall.size.w <= 0 || wall.size.h <= 0) return false;
                const cells = Grid.getWallCells(wall);
                const insideWall = cells.every(
                    (c) =>
                        inRange(c.u, 0, GRID_SIZE) &&
                        inRange(c.v, 0, WALL_HEIGHT)
                );
                if (!insideWall) return false;

                const occupied = others
                    .filter(
                        (p): p is WallProp =>
                            p.layer === 'wall' && p.wall === wall.wall
                    )
                    .flatMap(Grid.getWallCells);

                return intersectionWith(cells, occupied, isEqual).length === 0;
            })
            .with({ layer: P.union('floor', 'rug') }, (floor) => {
                if (floor.size.w <= 0 || floor.size.d <= 0) return false;
                const tiles = Grid.getFloorFootprint(floor);
                const insideRoom = tiles.every(
                    (t) =>
                        inRange(t.x, 0, GRID_SIZE) && inRange(t.z, 0, GRID_SIZE)
                );
                if (!insideRoom) return false;

                const occupied = others
                    .filter((p): p is FloorProp => p.layer === floor.layer)
                    .flatMap(Grid.getFloorFootprint);

                return intersectionWith(tiles, occupied, isEqual).length === 0;
            })
            .exhaustive();
    }

    static pickPropByTags(
        env: Environment,
        tags: string[],
        rng: Random
    ): Prop | null {
        const matches = env.placedProps.filter((p) =>
            p.tags.some((t) => tags.includes(t))
        );
        return matches.length ? rng.pick(matches) : null;
    }

    // ---- Queries on this grid ----

    findPath(start: TileCoordinate, goal: TileCoordinate): TileCoordinate[] {
        const nav = this.nav;
        const insideBounds =
            nav.isInside(start.x, start.z) && nav.isInside(goal.x, goal.z);
        if (
            !insideBounds ||
            !nav.isWalkableAt(goal.x, goal.z) ||
            isEqual(start, goal)
        ) {
            return [];
        }

        const rawPath = finder.findPath(
            start.x,
            start.z,
            goal.x,
            goal.z,
            nav.clone()
        );

        return rawPath.slice(1).map(([x, z]) => ({ x, z }));
    }

    findNearestAdjacent(
        from: TileCoordinate,
        targets: TileCoordinate | TileCoordinate[]
    ): TileCoordinate | null {
        const nav = this.nav;
        const list = Array.isArray(targets) ? targets : [targets];

        const walkableTargets = list.filter(
            (t) => nav.isInside(t.x, t.z) && nav.isWalkableAt(t.x, t.z)
        );
        if (walkableTargets.length > 0) {
            return (
                minBy(walkableTargets, (t) => Grid.distance(from, t)) ?? null
            );
        }

        const candidates = list
            .filter((t) => nav.isInside(t.x, t.z))
            .flatMap((t) =>
                nav.getNeighbors(
                    nav.getNodeAt(t.x, t.z),
                    PF.DiagonalMovement.Never
                )
            )
            .map((node) => ({ x: node.x, z: node.y }));

        return minBy(candidates, (tile) => Grid.distance(from, tile)) ?? null;
    }

    pickWalkableTile(
        rng: Random,
        filter?: (tile: TileCoordinate) => boolean
    ): TileCoordinate | null {
        const candidates = ALL_TILES.filter(
            (tile) =>
                this.nav.isWalkableAt(tile.x, tile.z) &&
                (!filter || filter(tile))
        );
        return candidates.length > 0 ? rng.pick(candidates) : null;
    }
}
