/**
 * Fan-out wiring: one topic, a socket queue for every job, a push queue for jobs that always push.
 */

import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { GamePlanApi, GamePlanPlatform } from './gameplan-stack';

/** Synthesizes the API stack once for every assertion below. */
const template = (() => {
  const app = new cdk.App();
  const platform = new GamePlanPlatform(app, 'GamePlanPlatform', {
    corsOrigin: 'https://staging.example.com',
    callbackUrls: ['https://staging.example.com/api/identity/oauth/callback'],
    logoutUrls: ['https://staging.example.com/login'],
  });
  const stack = new GamePlanApi(app, 'GamePlanApi', {
    corsOrigin: 'https://staging.example.com',
    authCallbackUrl: 'https://staging.example.com/api/identity/oauth/callback',
    userPool: platform.userPool,
    userPoolClient: platform.userPoolClient,
    hostedUiDomain: platform.hostedUiDomain,
    table: platform.table,
    mediaBucket: platform.mediaBucket,
    ssmPrefix: '/gameplan',
  });
  return Template.fromStack(stack);
})();

describe('fan-out topology', () => {
  it('publishes to one topic that feeds both stage queues with raw delivery', () => {
    template.resourceCountIs('AWS::SNS::Topic', 1);
    template.hasResourceProperties('AWS::SNS::Topic', { TopicName: 'gameplan-fanout' });

    const subscriptions = Object.values(template.findResources('AWS::SNS::Subscription')).map(
      (resource) => resource.Properties as { Protocol: string; RawMessageDelivery?: boolean; FilterPolicy?: unknown },
    );
    expect(subscriptions).toHaveLength(2);
    expect(subscriptions.every((subscription) => subscription.Protocol === 'sqs')).toBe(true);
    expect(subscriptions.every((subscription) => subscription.RawMessageDelivery === true)).toBe(true);
    // Only the push queue filters, and only on jobs that always push.
    expect(subscriptions.map((subscription) => subscription.FilterPolicy).filter((policy) => policy !== undefined)).toEqual([
      { pushMode: ['always'] },
    ]);
  });

  it('gives each stage queue its own dead-letter queue and a visibility timeout above the function timeout', () => {
    for (const [queueName, deadLetterName] of [
      ['gameplan-fanout-socket', 'gameplan-fanout-dlq'],
      ['gameplan-fanout-push', 'gameplan-fanout-push-dlq'],
    ]) {
      template.hasResourceProperties('AWS::SQS::Queue', {
        QueueName: queueName,
        VisibilityTimeout: 180,
        RedrivePolicy: Match.objectLike({ maxReceiveCount: 5 }),
      });
      template.hasResourceProperties('AWS::SQS::Queue', { QueueName: deadLetterName });
    }
  });

  it('lets only fan-out batch-read the table, for device summaries', () => {
    const batchReaders = Object.values(template.findResources('AWS::IAM::Policy')).filter((resource) =>
      JSON.stringify(resource.Properties).includes('dynamodb:BatchGetItem'),
    );
    expect(batchReaders).toHaveLength(1);
    expect(JSON.stringify(batchReaders[0]?.Properties)).toMatch(/fanout/iu);
  });

  it('consumes both queues with separate concurrency caps', () => {
    const caps = Object.values(template.findResources('AWS::Lambda::EventSourceMapping'))
      .map((resource) => (resource.Properties as { ScalingConfig?: { MaximumConcurrency?: number } }).ScalingConfig?.MaximumConcurrency)
      .sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(caps).toEqual([10, 20]);
  });

  it('points producers at the topic and no function at the old queue variable', () => {
    const variables = Object.values(template.findResources('AWS::Lambda::Function')).map(
      (resource) =>
        ((resource.Properties as { Environment?: { Variables?: Record<string, unknown> } }).Environment?.Variables ?? {}),
    );
    expect(variables.some((vars) => 'FANOUT_QUEUE_URL' in vars)).toBe(false);
    expect(variables.filter((vars) => 'FANOUT_TOPIC_ARN' in vars).length).toBeGreaterThanOrEqual(6);
    expect(
      variables.filter((vars) => 'FANOUT_SOCKET_QUEUE_ARN' in vars && 'FANOUT_PUSH_QUEUE_ARN' in vars),
    ).toHaveLength(1);
  });
});
