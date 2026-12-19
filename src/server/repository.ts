/**
 * Spot persistence for Dhoop.
 *
 * Two implementations share one `SpotRepository` interface:
 *  - `InMemorySpotRepository`: tests and out-of-the-box local development.
 *  - `DynamoDBSpotRepository`: production (Lambda) backed by the single
 *    `DhoopSpots` table (partition key `spotId`, items mirror `Spot` exactly).
 *
 * Route code owns the 50-spot cap; both repositories sort by createdAt
 * ascending and defensively slice to LIMITS.MAX_SPOTS when listing.
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import { LIMITS } from "../shared/constants";
import type { Spot } from "../shared/types";

export interface SpotRepository {
  /** All spots sorted by createdAt ascending (ties by spotId), at most LIMITS.MAX_SPOTS. */
  listSpots(): Promise<Spot[]>;
  getSpot(spotId: string): Promise<Spot | null>;
  createSpot(spot: Spot): Promise<Spot>;
  /** Persist a full replacement Spot (caller has already verified existence and preserved spotId/createdAt). */
  updateSpot(spot: Spot): Promise<Spot>;
  /** Returns true when a spot was removed, false when it did not exist. */
  deleteSpot(spotId: string): Promise<boolean>;
  /**
   * Reconcile the table to at most `maxSpots` entries in list order after a
   * create, removing any excess (normally at most the just-created spot).
   * Returns the kept spotIds. The POST route uses this so concurrent creates
   * at the cap cannot leave an over-cap table or return 201 for a spot that
   * was immediately evicted. Default implementations should be O(n) scans.
   */
  enforceSpotCap(maxSpots: number): Promise<string[]>;
}

/** Deterministic list order shared by every repository: createdAt asc, then spotId asc. */
export function compareSpotsByCreatedAt(a: Spot, b: Spot): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.spotId !== b.spotId) return a.spotId < b.spotId ? -1 : 1;
  return 0;
}

/** Sort a copy by createdAt ascending (ties by spotId) and cap at LIMITS.MAX_SPOTS. */
export function sortAndCapSpots(spots: readonly Spot[]): Spot[] {
  return spots.slice().sort(compareSpotsByCreatedAt).slice(0, LIMITS.MAX_SPOTS);
}

/** Deep-ish copy of a Spot so callers can never mutate stored state through a returned reference. */
function cloneSpot(spot: Spot): Spot {
  const copy: Spot = {
    spotId: spot.spotId,
    name: spot.name,
    latitude: spot.latitude,
    longitude: spot.longitude,
    timezone: spot.timezone,
    facingAzimuthDeg: spot.facingAzimuthDeg,
    obstructionDistanceM: spot.obstructionDistanceM,
    obstructionHeightM: spot.obstructionHeightM,
    createdAt: spot.createdAt,
    updatedAt: spot.updatedAt,
  };
  if (spot.cityLabel !== undefined) copy.cityLabel = spot.cityLabel;
  return copy;
}

/** In-memory repository for unit tests and local dev (no network, no AWS credentials). */
export class InMemorySpotRepository implements SpotRepository {
  private readonly spots = new Map<string, Spot>();

  constructor(initial: readonly Spot[] = []) {
    for (const spot of initial) {
      this.spots.set(spot.spotId, cloneSpot(spot));
    }
  }

  async listSpots(): Promise<Spot[]> {
    return sortAndCapSpots([...this.spots.values()].map(cloneSpot));
  }

  async getSpot(spotId: string): Promise<Spot | null> {
    const found = this.spots.get(spotId);
    return found ? cloneSpot(found) : null;
  }

  async createSpot(spot: Spot): Promise<Spot> {
    const stored = cloneSpot(spot);
    this.spots.set(stored.spotId, stored);
    return cloneSpot(stored);
  }

  async updateSpot(spot: Spot): Promise<Spot> {
    const stored = cloneSpot(spot);
    this.spots.set(stored.spotId, stored);
    return cloneSpot(stored);
  }

  async deleteSpot(spotId: string): Promise<boolean> {
    return this.spots.delete(spotId);
  }

  async enforceSpotCap(maxSpots: number): Promise<string[]> {
    const limit = Math.max(0, Math.floor(maxSpots));
    const ordered = [...this.spots.values()].sort(compareSpotsByCreatedAt);
    const kept = ordered.slice(0, limit);
    const keptIds = new Set(kept.map((spot) => spot.spotId));
    for (const spotId of [...this.spots.keys()]) {
      if (!keptIds.has(spotId)) this.spots.delete(spotId);
    }
    return kept.map((spot) => spot.spotId);
  }
}

export interface DynamoDBSpotRepositoryOptions {
  /** Defaults to process.env.TABLE_NAME. */
  tableName?: string;
  /** Injected DocumentClient (tests); by default one is built from a default DynamoDBClient. */
  client?: DynamoDBDocumentClient;
}

/**
 * DynamoDB DocumentClient repository. Items are written as a clean `Spot`
 * (no undefined attributes) so the table mirrors the shared contract exactly.
 */
export class DynamoDBSpotRepository implements SpotRepository {
  private readonly tableName: string;
  private readonly client: DynamoDBDocumentClient;

  constructor(options: DynamoDBSpotRepositoryOptions = {}) {
    const tableName = options.tableName ?? process.env.TABLE_NAME;
    if (!tableName) {
      throw new Error("TABLE_NAME environment variable is required for DynamoDBSpotRepository.");
    }
    this.tableName = tableName;
    this.client =
      options.client ??
      DynamoDBDocumentClient.from(new DynamoDBClient({}), {
        // Defensive: `cityLabel` is usually omitted, but never let an undefined attribute reach DynamoDB.
        marshallOptions: { removeUndefinedValues: true },
      });
  }

  /** Read every item with strongly consistent, fully paginated scans. */
  private async scanAllSpots(): Promise<Spot[]> {
    const spots: Spot[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(
        new ScanCommand({
          TableName: this.tableName,
          // Strongly consistent so a create/delete is reflected by the very next list call.
          ConsistentRead: true,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      for (const item of page.Items ?? []) {
        spots.push(cloneSpot(item as Spot));
      }
      exclusiveStartKey = page.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (exclusiveStartKey);
    return spots;
  }

  async listSpots(): Promise<Spot[]> {
    const spots = await this.scanAllSpots();
    return sortAndCapSpots(spots);
  }

  async getSpot(spotId: string): Promise<Spot | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { spotId },
        ConsistentRead: true,
      }),
    );
    return result.Item ? cloneSpot(result.Item as Spot) : null;
  }

  async createSpot(spot: Spot): Promise<Spot> {
    const item = cloneSpot(spot);
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: item }));
    return item;
  }

  async updateSpot(spot: Spot): Promise<Spot> {
    // Whole-item PutItem after the route's existence check. Allowed fields were
    // merged by the route; spotId/createdAt are copied from the stored item there.
    const item = cloneSpot(spot);
    await this.client.send(new PutCommand({ TableName: this.tableName, Item: item }));
    return item;
  }

  async deleteSpot(spotId: string): Promise<boolean> {
    const result = await this.client.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: { spotId },
        ReturnValues: "ALL_OLD",
      }),
    );
    return Boolean(result.Attributes);
  }

  async enforceSpotCap(maxSpots: number): Promise<string[]> {
    const limit = Math.max(0, Math.floor(maxSpots));
    const ordered = (await this.scanAllSpots()).sort(compareSpotsByCreatedAt);
    const kept = ordered.slice(0, limit);
    for (const extra of ordered.slice(limit)) {
      await this.client.send(
        new DeleteCommand({ TableName: this.tableName, Key: { spotId: extra.spotId } }),
      );
    }
    return kept.map((spot) => spot.spotId);
  }
}
