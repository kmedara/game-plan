/**
 * Unit tests for DynamoDB access helpers.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TABLE_NAME } from '../names.js';
import { TABLE_PK, TABLE_SK } from './keys.js';

const mockSend = vi.fn();

vi.mock('./client.js', () => ({
  getDocClient: () => ({ send: mockSend }),
  resetDocClient: vi.fn(),
}));

const {
  batchGetItems,
  decodeCursor,
  encodeCursor,
  deleteItem,
  getItem,
  putItem,
  queryAll,
  queryBySkBetween,
  queryBySkPrefix,
  queryPage,
  queryPartition,
  transactWrite,
} = await import('./access.js');

describe('dynamo access', () => {
  beforeEach(() => {
    mockSend.mockReset();
  });

  describe('encodeCursor / decodeCursor', () => {
    it('returns undefined for an undefined key', () => {
      expect(encodeCursor(undefined)).toBeUndefined();
    });

    it('round-trips a valid exclusive start key', () => {
      const key = { PK: 'USER#u1', SK: 'PROFILE' };
      const cursor = encodeCursor(key);
      expect(cursor).toBeTypeOf('string');
      expect(decodeCursor(cursor)).toEqual(key);
    });

    it('returns undefined for empty or invalid cursors', () => {
      expect(decodeCursor(undefined)).toBeUndefined();
      expect(decodeCursor('')).toBeUndefined();
      expect(decodeCursor('not-valid-base64url!!!')).toBeUndefined();
      const badJson = Buffer.from('not-json', 'utf8').toString('base64url');
      expect(decodeCursor(badJson)).toBeUndefined();
    });
  });

  it('loads an item by primary key', async () => {
    const item = { PK: 'USER#u1', SK: 'PROFILE', name: 'Ada' };
    mockSend.mockResolvedValueOnce({ Item: item });

    await expect(getItem('USER#u1', 'PROFILE')).resolves.toEqual(item);

    expect(mockSend).toHaveBeenCalledOnce();
    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      TableName: TABLE_NAME,
      Key: { [TABLE_PK]: 'USER#u1', [TABLE_SK]: 'PROFILE' },
    });
  });

  it('returns undefined when getItem finds no row', async () => {
    mockSend.mockResolvedValueOnce({});

    await expect(getItem('USER#u1', 'PROFILE')).resolves.toBeUndefined();
  });

  it('reads consistently only when asked', async () => {
    mockSend.mockResolvedValue({ Items: [] });

    await getItem('USER#u1', 'PROFILE');
    await getItem('USER#u1', 'PROFILE', { consistent: true });
    await queryBySkPrefix('USER#u1', 'DEVICE#', { consistent: true });

    expect(mockSend.mock.calls[0][0].input.ConsistentRead).toBeUndefined();
    expect(mockSend.mock.calls[1][0].input.ConsistentRead).toBe(true);
    expect(mockSend.mock.calls[2][0].input.ConsistentRead).toBe(true);
  });

  describe('batchGetItems', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('reads 100 keys per call and returns what exists', async () => {
      const keys = Array.from({ length: 150 }, (_, index) => ({ pk: `USER#u${index}`, sk: 'DEVICES' }));
      mockSend
        .mockResolvedValueOnce({ Responses: { [TABLE_NAME]: [{ PK: 'USER#u0' }] } })
        .mockResolvedValueOnce({ Responses: { [TABLE_NAME]: [{ PK: 'USER#u120' }] } });

      await expect(batchGetItems(keys)).resolves.toEqual([{ PK: 'USER#u0' }, { PK: 'USER#u120' }]);

      expect(mockSend).toHaveBeenCalledTimes(2);
      expect(mockSend.mock.calls[0][0].input.RequestItems[TABLE_NAME].Keys).toHaveLength(100);
      expect(mockSend.mock.calls[1][0].input.RequestItems[TABLE_NAME].Keys).toHaveLength(50);
      expect(mockSend.mock.calls[0][0].input.RequestItems[TABLE_NAME].Keys[0]).toEqual({
        [TABLE_PK]: 'USER#u0',
        [TABLE_SK]: 'DEVICES',
      });
    });

    it('retries only the keys DynamoDB left unprocessed', async () => {
      vi.useFakeTimers();
      const unprocessed = { [TABLE_PK]: 'USER#u2', [TABLE_SK]: 'DEVICES' };
      mockSend
        .mockResolvedValueOnce({
          Responses: { [TABLE_NAME]: [{ PK: 'USER#u1' }] },
          UnprocessedKeys: { [TABLE_NAME]: { Keys: [unprocessed] } },
        })
        .mockResolvedValueOnce({ Responses: { [TABLE_NAME]: [{ PK: 'USER#u2' }] } });

      const read = batchGetItems([
        { pk: 'USER#u1', sk: 'DEVICES' },
        { pk: 'USER#u2', sk: 'DEVICES' },
      ]);
      await vi.runAllTimersAsync();

      await expect(read).resolves.toEqual([{ PK: 'USER#u1' }, { PK: 'USER#u2' }]);
      expect(mockSend.mock.calls[1][0].input.RequestItems[TABLE_NAME].Keys).toEqual([unprocessed]);
    });

    it('fails when keys stay unprocessed after every round', async () => {
      vi.useFakeTimers();
      mockSend.mockResolvedValue({
        UnprocessedKeys: { [TABLE_NAME]: { Keys: [{ [TABLE_PK]: 'USER#u1', [TABLE_SK]: 'DEVICES' }] } },
      });

      const read = batchGetItems([{ pk: 'USER#u1', sk: 'DEVICES' }]);
      const outcome = expect(read).rejects.toThrow('batch_get_unprocessed');
      await vi.runAllTimersAsync();

      await outcome;
      expect(mockSend).toHaveBeenCalledTimes(5);
    });

    it('makes no call for an empty key list', async () => {
      await expect(batchGetItems([])).resolves.toEqual([]);
      expect(mockSend).not.toHaveBeenCalled();
    });
  });

  it('puts an item without a condition', async () => {
    mockSend.mockResolvedValueOnce({});
    const item = { PK: 'USER#u1', SK: 'PROFILE' };

    await putItem(item);

    const input = mockSend.mock.calls[0][0].input;
    expect(input).toMatchObject({ TableName: TABLE_NAME, Item: item });
    expect(input.ConditionExpression).toBeUndefined();
  });

  it('puts an item with a condition expression', async () => {
    mockSend.mockResolvedValueOnce({});

    await putItem(
      { PK: 'USER#u1', SK: 'PROFILE' },
      {
        conditionExpression: 'attribute_not_exists(PK)',
        expressionAttributeNames: { '#pk': 'PK' },
        expressionAttributeValues: { ':v': 1 },
      },
    );

    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      TableName: TABLE_NAME,
      ConditionExpression: 'attribute_not_exists(PK)',
      ExpressionAttributeNames: { '#pk': 'PK' },
      ExpressionAttributeValues: { ':v': 1 },
    });
  });

  it('deletes an item by primary key', async () => {
    mockSend.mockResolvedValueOnce({});

    await deleteItem('TEAM#t1', 'META');

    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      TableName: TABLE_NAME,
      Key: { [TABLE_PK]: 'TEAM#t1', [TABLE_SK]: 'META' },
    });
  });

  it('runs a transact write', async () => {
    mockSend.mockResolvedValueOnce({});
    const transactItems = [
      {
        Put: {
          TableName: TABLE_NAME,
          Item: { PK: 'A', SK: 'B' },
        },
      },
    ];

    await transactWrite(transactItems);

    expect(mockSend.mock.calls[0][0].input).toEqual({
      TransactItems: transactItems,
    });
  });

  it('pages queryAll until the partition is exhausted', async () => {
    mockSend
      .mockResolvedValueOnce({
        Items: [{ PK: 'TEAM#t1', SK: 'A' }],
        LastEvaluatedKey: { PK: 'TEAM#t1', SK: 'A' },
      })
      .mockResolvedValueOnce({
        Items: [{ PK: 'TEAM#t1', SK: 'B' }],
      });

    const items = await queryAll({
      KeyConditionExpression: '#pk = :pk',
      ExpressionAttributeNames: { '#pk': TABLE_PK },
      ExpressionAttributeValues: { ':pk': 'TEAM#t1' },
    });

    expect(items).toEqual([
      { PK: 'TEAM#t1', SK: 'A' },
      { PK: 'TEAM#t1', SK: 'B' },
    ]);
    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(mockSend.mock.calls[1][0].input.ExclusiveStartKey).toEqual({
      PK: 'TEAM#t1',
      SK: 'A',
    });
  });

  it('treats missing Items in queryAll as an empty page', async () => {
    mockSend.mockResolvedValueOnce({});

    await expect(
      queryAll({ KeyConditionExpression: '#pk = :pk' }),
    ).resolves.toEqual([]);
  });

  it('returns an empty item list when DynamoDB omits Items', async () => {
    mockSend.mockResolvedValueOnce({});
    const page = await queryPage(
      {
        KeyConditionExpression: '#pk = :pk',
        ExpressionAttributeNames: { '#pk': TABLE_PK },
        ExpressionAttributeValues: { ':pk': 'TEAM#t1' },
      },
      { limit: 5 },
    );
    expect(page.items).toEqual([]);
    expect(page.cursor).toBeUndefined();
  });

  it('returns a single query page with an optional next cursor', async () => {
    const lastKey = { PK: 'TEAM#t1', SK: 'MSG#1' };
    mockSend.mockResolvedValueOnce({
      Items: [{ PK: 'TEAM#t1', SK: 'MSG#0' }],
      LastEvaluatedKey: lastKey,
    });

    const startCursor = encodeCursor({ PK: 'TEAM#t1', SK: 'MSG#start' });
    const page = await queryPage<{ PK: string; SK: string }>(
      {
        KeyConditionExpression: '#pk = :pk',
        ExpressionAttributeNames: { '#pk': TABLE_PK },
        ExpressionAttributeValues: { ':pk': 'TEAM#t1' },
      },
      { limit: 10, cursor: startCursor },
    );

    expect(page.items).toEqual([{ PK: 'TEAM#t1', SK: 'MSG#0' }]);
    expect(page.cursor).toBe(encodeCursor(lastKey));
    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      Limit: 10,
      ExclusiveStartKey: decodeCursor(startCursor),
    });
  });

  it('queries every item under a partition key', async () => {
    mockSend.mockResolvedValueOnce({
      Items: [{ PK: 'USER#u1', SK: 'PROFILE' }],
    });

    const items = await queryPartition('USER#u1');

    expect(items).toEqual([{ PK: 'USER#u1', SK: 'PROFILE' }]);
    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      KeyConditionExpression: '#pk = :pk',
      ExpressionAttributeNames: { '#pk': TABLE_PK },
      ExpressionAttributeValues: { ':pk': 'USER#u1' },
    });
  });

  it('queries items by sort-key prefix', async () => {
    mockSend.mockResolvedValueOnce({ Items: [] });

    await queryBySkPrefix('CHAT#c1', 'MSG#');

    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :skPrefix)',
      ExpressionAttributeNames: { '#pk': TABLE_PK, '#sk': TABLE_SK },
      ExpressionAttributeValues: { ':pk': 'CHAT#c1', ':skPrefix': 'MSG#' },
    });
  });

  it('queries items by sort-key range', async () => {
    mockSend.mockResolvedValueOnce({ Items: [] });

    await queryBySkBetween('TEAM#t1', 'RSVP#lo', 'RSVP#hi');

    expect(mockSend.mock.calls[0][0].input).toMatchObject({
      KeyConditionExpression: '#pk = :pk AND #sk BETWEEN :lo AND :hi',
      ExpressionAttributeNames: { '#pk': TABLE_PK, '#sk': TABLE_SK },
      ExpressionAttributeValues: {
        ':pk': 'TEAM#t1',
        ':lo': 'RSVP#lo',
        ':hi': 'RSVP#hi',
      },
    });
  });
});
