/**
 * Thin DynamoDB access helpers shared by every area Lambda.
 */

import {
  BatchGetCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type QueryCommandInput,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { TABLE_NAME } from "../names.js";
import { getDocClient } from "./client.js";
import { fieldUpdate, type FieldUpdateOptions } from "./field-update.js";
import { TABLE_PK, TABLE_SK } from "./keys.js";

/** Opaque cursor: base64url of the DynamoDB `LastEvaluatedKey`. */
export const encodeCursor = (
  key: Record<string, unknown> | undefined,
): string | undefined =>
  key === undefined
    ? undefined
    : Buffer.from(JSON.stringify(key), "utf8").toString("base64url");

/**
 * Decodes a page cursor produced by {@link encodeCursor}.
 *
 * @param cursor - An opaque cursor string, or `undefined` for the first page.
 * @returns The DynamoDB exclusive start key, or `undefined` when missing or invalid.
 */
export const decodeCursor = (
  cursor?: string,
): Record<string, unknown> | undefined => {
  if (cursor === undefined || cursor.length === 0) return undefined;
  try {
    return JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

/** Read options shared by single-item and prefix reads. */
export type ReadOptions = {
  /** Strongly consistent read, for a read that must see a write just made. */
  consistent?: boolean;
};

/**
 * Loads one item by primary key.
 *
 * @param pk - The partition key value.
 * @param sk - The sort key value.
 * @param options - Optional strongly consistent read.
 * @returns The item, or `undefined` when it does not exist.
 */
export const getItem = async <T extends Record<string, unknown>>(
  pk: string,
  sk: string,
  options: ReadOptions = {},
): Promise<T | undefined> => {
  const result = await getDocClient().send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { [TABLE_PK]: pk, [TABLE_SK]: sk },
      ...(options.consistent === true ? { ConsistentRead: true } : {}),
    }),
  );
  return result.Item as T | undefined;
};

/** Keys per `BatchGetItem` call, the DynamoDB maximum. */
const BATCH_GET_LIMIT = 100;

/** Rounds of retrying unprocessed keys before giving up. */
const BATCH_GET_ROUNDS = 5;

/**
 * Loads many items by primary key, 100 keys per call.
 *
 * Keys DynamoDB leaves unprocessed (throttling, response size) are retried with
 * a short backoff. Missing items are simply absent from the result, in no
 * particular order.
 *
 * @param keys - Partition and sort key of each item.
 * @returns The items that exist.
 * @throws `batch_get_unprocessed` when keys remain unprocessed after every round.
 */
export const batchGetItems = async <T extends Record<string, unknown>>(
  keys: readonly { pk: string; sk: string }[],
): Promise<T[]> => {
  const items: T[] = [];
  for (let start = 0; start < keys.length; start += BATCH_GET_LIMIT) {
    let pending: Record<string, unknown>[] = keys
      .slice(start, start + BATCH_GET_LIMIT)
      .map(({ pk, sk }) => ({ [TABLE_PK]: pk, [TABLE_SK]: sk }));
    for (let round = 0; pending.length > 0; round += 1) {
      if (round === BATCH_GET_ROUNDS) throw new Error("batch_get_unprocessed");
      if (round > 0) await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** round));
      const result = await getDocClient().send(
        new BatchGetCommand({ RequestItems: { [TABLE_NAME]: { Keys: pending } } }),
      );
      items.push(...((result.Responses?.[TABLE_NAME] ?? []) as T[]));
      pending = (result.UnprocessedKeys?.[TABLE_NAME]?.Keys ?? []) as Record<string, unknown>[];
    }
  }
  return items;
};

/**
 * Puts one item into the product table.
 *
 * @param item - The full item, including `PK` and `SK`.
 * @param options - Optional condition expression and attribute maps.
 */
export const putItem = async (
  item: Record<string, unknown>,
  options: {
    conditionExpression?: string;
    expressionAttributeNames?: Record<string, string>;
    expressionAttributeValues?: Record<string, unknown>;
  } = {},
): Promise<void> => {
  await getDocClient().send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
      ...(options.conditionExpression !== undefined
        ? { ConditionExpression: options.conditionExpression }
        : {}),
      ...(options.expressionAttributeNames !== undefined
        ? { ExpressionAttributeNames: options.expressionAttributeNames }
        : {}),
      ...(options.expressionAttributeValues !== undefined
        ? { ExpressionAttributeValues: options.expressionAttributeValues }
        : {}),
    }),
  );
};

/**
 * Changes only the given attributes of an existing item.
 *
 * @param pk - The partition key value.
 * @param sk - The sort key value.
 * @param fields - Attributes to change. `undefined` removes one.
 * @param options - Version check or bump, and a list append; see {@link FieldUpdateOptions}.
 * @returns The whole item as stored after the update.
 * @throws `ConditionalCheckFailedException` when the item does not exist or a
 *   version or append condition fails.
 */
export const updateFields = async <T extends Record<string, unknown>>(
  pk: string,
  sk: string,
  fields: Record<string, unknown>,
  options: FieldUpdateOptions = {},
): Promise<T> => {
  const result = await getDocClient().send(
    new UpdateCommand({
      ...fieldUpdate(pk, sk, fields, options),
      ReturnValues: "ALL_NEW",
    }),
  );
  return result.Attributes as T;
};

/**
 * Deletes one item by primary key.
 *
 * @param pk - The partition key value.
 * @param sk - The sort key value.
 */
export const deleteItem = async (pk: string, sk: string): Promise<void> => {
  await getDocClient().send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { [TABLE_PK]: pk, [TABLE_SK]: sk },
    }),
  );
};

/**
 * Adds one to a counter row unless it has reached the limit.
 *
 * @param pk - The partition key value.
 * @param sk - The sort key value.
 * @param limit - The count the row may not go past.
 * @param ttl - Unix seconds when the row expires.
 * @returns The new count.
 * @throws `ConditionalCheckFailedException` when the count is already at the limit.
 */
export const incrementCounter = async (
  pk: string,
  sk: string,
  limit: number,
  ttl: number,
): Promise<number> => {
  const result = await getDocClient().send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { [TABLE_PK]: pk, [TABLE_SK]: sk },
      UpdateExpression: "SET #ttl = :ttl ADD #count :one",
      ConditionExpression: "attribute_not_exists(#count) OR #count < :limit",
      ExpressionAttributeNames: { "#count": "count", "#ttl": "ttl" },
      ExpressionAttributeValues: { ":one": 1, ":limit": limit, ":ttl": ttl },
      ReturnValues: "UPDATED_NEW",
    }),
  );
  return Number(result.Attributes?.count ?? 0);
};

/**
 * Runs a `TransactWriteItems` call against the product table.
 *
 * @param items - Transact write items (caller supplies the full Transact items).
 */
export const transactWrite = async (
  items: NonNullable<TransactWriteCommandInput["TransactItems"]>,
): Promise<void> => {
  await getDocClient().send(
    new TransactWriteCommand({
      TransactItems: items,
    }),
  );
};

/** Safety bound so a single call cannot page through an unbounded partition. */
const MAX_QUERY_ALL_PAGES = 50;

/**
 * Pages a query until the partition is exhausted or the page cap is hit.
 *
 * Prefer {@link queryPage} for user-facing lists that can grow without bound.
 *
 * @param input - A query input without `TableName` (filled from config).
 * @returns Every item collected across pages.
 */
export const queryAll = async <T extends Record<string, unknown>>(
  input: Omit<QueryCommandInput, "TableName"> & { TableName?: string },
): Promise<T[]> => {
  const client = getDocClient();
  const items: T[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;
  let pages = 0;

  do {
    const result = await client.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        ...input,
        ExclusiveStartKey: exclusiveStartKey,
      }),
    );
    items.push(...((result.Items ?? []) as T[]));
    exclusiveStartKey = result.LastEvaluatedKey as
      Record<string, unknown> | undefined;
    pages += 1;
  } while (exclusiveStartKey !== undefined && pages < MAX_QUERY_ALL_PAGES);

  return items;
};

/**
 * Runs a single-page query for lists that need a cursor.
 *
 * @param input - A query input without `TableName` (filled from config).
 * @param options - Page size and optional opaque cursor.
 * @returns The page items and the next cursor when more rows remain.
 */
export const queryPage = async <T extends Record<string, unknown>>(
  input: Omit<
    QueryCommandInput,
    "TableName" | "Limit" | "ExclusiveStartKey"
  > & {
    TableName?: string;
  },
  options: { limit: number; cursor?: string },
): Promise<{ items: T[]; cursor?: string }> => {
  const result = await getDocClient().send(
    new QueryCommand({
      TableName: TABLE_NAME,
      ...input,
      Limit: options.limit,
      ExclusiveStartKey: decodeCursor(options.cursor),
    }),
  );

  return {
    items: (result.Items ?? []) as T[],
    cursor: encodeCursor(
      result.LastEvaluatedKey as Record<string, unknown> | undefined,
    ),
  };
};

/**
 * Queries every item under a partition key.
 *
 * @param pk - The partition key value.
 * @returns Every item in that partition (up to the page cap).
 */
export const queryPartition = async <T extends Record<string, unknown>>(
  pk: string,
): Promise<T[]> =>
  queryAll<T>({
    KeyConditionExpression: "#pk = :pk",
    ExpressionAttributeNames: { "#pk": TABLE_PK },
    ExpressionAttributeValues: { ":pk": pk },
  });

/**
 * Queries items under a partition whose sort key begins with a prefix.
 *
 * @param pk - The partition key value.
 * @param skPrefix - The sort-key prefix.
 * @param options - Optional strongly consistent read.
 * @returns Matching items (up to the page cap).
 */
export const queryBySkPrefix = async <T extends Record<string, unknown>>(
  pk: string,
  skPrefix: string,
  options: ReadOptions = {},
): Promise<T[]> =>
  queryAll<T>({
    KeyConditionExpression: "#pk = :pk AND begins_with(#sk, :skPrefix)",
    ExpressionAttributeNames: { "#pk": TABLE_PK, "#sk": TABLE_SK },
    ExpressionAttributeValues: { ":pk": pk, ":skPrefix": skPrefix },
    ...(options.consistent === true ? { ConsistentRead: true } : {}),
  });

/**
 * Queries items under a partition whose sort key falls in an inclusive range.
 *
 * Used for RSVP month loads where the occurrence instant is embedded in `SK`.
 *
 * @param pk - The partition key value.
 * @param lo - The inclusive low sort key.
 * @param hi - The inclusive high sort key.
 * @returns Matching items (up to the page cap).
 */
export const queryBySkBetween = async <T extends Record<string, unknown>>(
  pk: string,
  lo: string,
  hi: string,
): Promise<T[]> =>
  queryAll<T>({
    KeyConditionExpression: "#pk = :pk AND #sk BETWEEN :lo AND :hi",
    ExpressionAttributeNames: { "#pk": TABLE_PK, "#sk": TABLE_SK },
    ExpressionAttributeValues: { ":pk": pk, ":lo": lo, ":hi": hi },
  });
