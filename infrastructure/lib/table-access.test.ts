import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { grantPartitions, TEAM_PREFIX } from './table-access';

const statementsFor = (grant: Parameters<typeof grantPartitions>[2]) => {
  const stack = new cdk.Stack(new cdk.App(), 'Test');
  const table = new dynamodb.Table(stack, 'Table', {
    partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
  });
  const role = new iam.Role(stack, 'Role', { assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com') });
  grantPartitions(table, role, grant);
  const [policy] = Object.values(Template.fromStack(stack).findResources('AWS::IAM::Policy'));
  return policy?.Properties.PolicyDocument.Statement as Array<{ Action: string | string[] }>;
};

describe('grantPartitions', () => {
  it('lets write prefixes update items in place', () => {
    const [read, write] = statementsFor({ read: [TEAM_PREFIX], write: [TEAM_PREFIX] });
    expect(read?.Action).not.toContain('dynamodb:UpdateItem');
    expect(write?.Action).toEqual(['dynamodb:PutItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem']);
  });

  it('keeps UpdateItem when transactions are allowed', () => {
    const [write] = statementsFor({ write: [TEAM_PREFIX], transact: true });
    expect(write?.Action).toContain('dynamodb:UpdateItem');
    expect(write?.Action).toContain('dynamodb:TransactWriteItems');
  });
});
