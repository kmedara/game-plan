/**
 * Ends a team's own subscription when it joins an organization.
 *
 * The subscription is cancelled at once without proration, so nothing is
 * credited or refunded: the team stops being billed and the organization's
 * plan takes over. GamePlan does not issue refunds.
 */

import type Stripe from 'stripe';
import { billingSk, getItem, teamPk } from './dynamo/index.js';
import { stripeClient } from './stripe-client.js';

/** `TEAM#<teamId>` / `BILLING`, as the billing area writes it. */
type TeamBillingItem = { teamId: string; customerId: string; subscriptionId?: string };

/** Cancels a subscription. Tests replace it with {@link setSubscriptionCanceller}. */
export type SubscriptionCanceller = (input: { subscriptionId: string }) => Promise<void>;

/** Subscription states that are still billing the team. */
const BILLING_STATUSES: ReadonlySet<string> = new Set(['active', 'trialing', 'past_due', 'unpaid']);

/** The live Stripe implementation. */
const stripeCanceller: SubscriptionCanceller = async ({ subscriptionId }) => {
  const stripe: Stripe = await stripeClient('billing_not_configured');
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (!BILLING_STATUSES.has(subscription.status)) return;
  await stripe.subscriptions.cancel(subscriptionId, { prorate: false });
};

let override: SubscriptionCanceller | undefined;

/**
 * Replaces the Stripe calls, for tests. Pass `undefined` to restore Stripe.
 *
 * @param canceller - The stand-in.
 */
export const setSubscriptionCanceller = (canceller: SubscriptionCanceller | undefined): void => {
  override = canceller;
};

/**
 * Cancels the team's own subscription, if it has one, without a refund.
 *
 * @param teamId - The team joining an organization.
 */
export const cancelTeamSubscription = async (teamId: string): Promise<void> => {
  const billing = await getItem<TeamBillingItem>(teamPk(teamId), billingSk());
  if (billing?.subscriptionId === undefined) return;
  await (override ?? stripeCanceller)({ subscriptionId: billing.subscriptionId });
};
