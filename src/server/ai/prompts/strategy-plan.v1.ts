import { z } from 'zod';
import { CAMPAIGN_CHANNELS, CAMPAIGN_GOALS } from '@/domain/growth/campaign';
import { addDays } from '@/domain/growth/calendar';
import { GOAL_METRICS, monthEnd, monthStart } from '@/domain/growth/strategy';
import { definePrompt } from './registry';

/** Aggregated shop figures: the model never sees a customer, an address or an e-mail. */
export type StrategyInput = {
  month: string;
  previous: {
    month: string;
    orders: number;
    revenueRon: number;
    averageOrderRon: number;
    /** Revenue by acquisition channel (organic, paid, email, social, direct, referral), RON. */
    byChannel: { channel: string; orders: number; revenueRon: number }[];
    campaigns: {
      name: string;
      channels: string[];
      orders: number;
      revenueRon: number;
      budgetRon: number;
    }[];
  };
  catalogue: {
    activeProducts: number;
    outOfStock: number;
    lowStock: number;
    marginPercent: number;
  };
  /** Calendar events of the month and the weeks around it. */
  events: { date: string; name: string }[];
  /** What the owner wants pushed this month (free text), or empty. */
  offer: string;
  /** The owner's rough marketing budget for the month, whole RON, or 0 when open. */
  budgetHintRon: number;
};

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const strategyOutput = z.object({
  goals: z
    .array(
      z.object({
        metric: z.enum(GOAL_METRICS),
        target: z.number().int().positive(),
        note: z.string().max(300),
      }),
    )
    .min(2)
    .max(3),
  channels: z
    .array(
      z.object({
        channel: z.enum(CAMPAIGN_CHANNELS),
        sharePercent: z.number().int().min(0).max(100),
        note: z.string().max(300),
      }),
    )
    .max(5),
  campaigns: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        goal: z.enum(CAMPAIGN_GOALS),
        startAt: date,
        endAt: date,
        channels: z.array(z.enum(CAMPAIGN_CHANNELS)).min(1).max(5),
        budgetRon: z.number().int().min(0),
        rationale: z.string().max(500),
      }),
    )
    .min(4)
    .max(8),
  budgetRon: z.number().int().min(0),
  budgetNote: z.string().max(500),
  weekly: z
    .array(z.object({ week: z.number().int().min(1).max(5), focus: z.string().max(300) }))
    .max(5),
});
export type StrategyOutput = z.infer<typeof strategyOutput>;

/** A deterministic, valid plan for the mock: four weekly campaigns spread over the month. */
function mockPlan(i: StrategyInput): StrategyOutput {
  const from = monthStart(i.month);
  const to = monthEnd(i.month);
  const clamp = (d: string) => (d > to ? to : d);
  const names = [
    'Noutăți ale lunii',
    'Oferta lunii',
    'Pregătit de drum',
    'Cele mai iubite modele',
    'Ultima ocazie',
  ];
  const channels: StrategyOutput['campaigns'][number]['channels'][] = [
    ['email', 'social_fb', 'social_ig'],
    ['email', 'social_ig'],
    ['social_fb', 'social_ig'],
    ['email'],
    ['social_ig'],
  ];
  const campaigns = names.map((name, k) => ({
    name,
    goal: (['awareness', 'sales', 'new_customers', 'repeat', 'sales'] as const)[k]!,
    startAt: clamp(addDays(from, k * 6)),
    endAt: clamp(addDays(from, k * 6 + 5)),
    channels: channels[k]!,
    budgetRon: 100,
    rationale: 'Mock plan.',
  }));
  const base = Math.max(i.previous.revenueRon, 10_000);
  return {
    goals: [
      {
        metric: 'revenue_ron',
        target: Math.round(base * 1.1),
        note: 'A 10% increase on last month.',
      },
      { metric: 'orders', target: Math.max(10, Math.round(i.previous.orders * 1.1)), note: '' },
    ],
    channels: [
      { channel: 'email', sharePercent: 50, note: 'Owned audience.' },
      { channel: 'social_ig', sharePercent: 30, note: '' },
      { channel: 'social_fb', sharePercent: 20, note: '' },
    ],
    campaigns,
    budgetRon: i.budgetHintRon > 0 ? Math.max(i.budgetHintRon, 500) : 500,
    budgetNote: 'Mock plan.',
    weekly: [1, 2, 3, 4].map((week) => ({ week, focus: `Week ${week}: ${names[week - 1]}` })),
  };
}

/** The monthly marketing plan (S9.5): goals, channel mix, campaign ideas, budget and a weekly rhythm. */
export const strategyPlanV1 = definePrompt<StrategyInput, StrategyOutput>({
  kind: 'strategy',
  version: 1,
  system: [
    'You are the marketing strategist of a small Romanian online shop that sells bags and travel goods to consumers (B2C only). Write in Hungarian, except campaign names, which are in Romanian.',
    'Plan ONE calendar month. Use only the figures given; do not invent results, stock or prices. Goals must be measurable whole numbers (revenue in RON, order count, new customers, repeat-customer percent, newsletter subscribers) and realistic against last month.',
    'Return 2 to 3 goals, a share of effort per channel (shares add up to at most 100), 4 to 8 campaign ideas that start and end inside the month, a total budget in whole RON that covers all campaign budgets, and a weekly rhythm.',
    'Campaign channels are only: email, social_fb, social_ig, ads_google, ads_meta. Paid channels cost money: propose them only if a budget is available, keep budgets modest and explain why. Prefer the free owned channels (e-mail, social).',
    'Consider the calendar events, the stock (do not push what is out of stock), the margin and what worked last month. Never plan price claims, "lowest price" claims, fake urgency or anything about individual customers.',
  ].join('\n'),
  user: (i) =>
    [
      `Month to plan: ${i.month}`,
      `Previous month ${i.previous.month}: ${i.previous.orders} orders, revenue ${i.previous.revenueRon} RON, average order ${i.previous.averageOrderRon} RON`,
      `Revenue by channel: ${i.previous.byChannel.map((c) => `${c.channel} ${c.revenueRon} RON (${c.orders})`).join('; ') || 'none'}`,
      `Campaigns last month: ${i.previous.campaigns.map((c) => `${c.name} [${c.channels.join(',')}] ${c.orders} orders, ${c.revenueRon} RON, budget ${c.budgetRon} RON`).join('; ') || 'none'}`,
      `Catalogue: ${i.catalogue.activeProducts} active products, ${i.catalogue.outOfStock} out of stock, ${i.catalogue.lowStock} low stock, average margin ${i.catalogue.marginPercent}%`,
      `Calendar: ${i.events.map((e) => `${e.date} ${e.name}`).join('; ') || 'none'}`,
      `Owner's focus: ${i.offer || '(none)'}`,
      `Budget hint: ${i.budgetHintRon > 0 ? `${i.budgetHintRon} RON` : 'open, propose one'}`,
    ].join('\n'),
  outputSchema: strategyOutput,
  mockOutput: mockPlan,
});
