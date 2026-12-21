import { quoteUpgrade, roundCny, toFen } from './upgrade-proration';

const DAY = 24 * 60 * 60 * 1000;

function period(now: Date, elapsedDays: number, totalDays: number) {
  return {
    periodStart: new Date(now.getTime() - elapsedDays * DAY),
    periodEnd: new Date(now.getTime() + (totalDays - elapsedDays) * DAY),
  };
}

describe('quoteUpgrade', () => {
  const now = new Date('2026-12-21T00:00:00.000Z');

  it('credits almost the full creator monthly price on an immediate upgrade to pro', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        ...period(now, 0, 30),
      },
      targetPlanId: 'pro', targetBillingCycle: 'monthly', targetPrice: 99, now,
    });
    expect(quote.isUpgrade).toBe(true);
    expect(quote.originalAmount).toBe(99);
    expect(quote.creditAmount).toBe(59);
    expect(quote.payableAmount).toBe(40);
    expect(quote.remainingDays).toBe(30);
  });

  it('credits half the remaining creator month on a mid-cycle upgrade', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        ...period(now, 15, 30),
      },
      targetPlanId: 'pro', targetBillingCycle: 'monthly', targetPrice: 99, now,
    });
    expect(quote.isUpgrade).toBe(true);
    expect(quote.creditAmount).toBe(29.5);
    expect(quote.payableAmount).toBe(69.5);
    expect(quote.remainingDays).toBe(15);
  });

  it('credits unused monthly time when switching the same tier to yearly', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        ...period(now, 0, 30),
      },
      targetPlanId: 'creator', targetBillingCycle: 'yearly', targetPrice: 590, now,
    });
    expect(quote.isUpgrade).toBe(true);
    expect(quote.originalAmount).toBe(590);
    expect(quote.creditAmount).toBe(59);
    expect(quote.payableAmount).toBe(531);
  });

  it('credits unused monthly time when upgrading both tier and cycle', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        ...period(now, 0, 30),
      },
      targetPlanId: 'pro', targetBillingCycle: 'yearly', targetPrice: 990, now,
    });
    expect(quote.isUpgrade).toBe(true);
    expect(quote.creditAmount).toBe(59);
    expect(quote.payableAmount).toBe(931);
  });

  it('does not credit a same-plan same-cycle renewal', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        ...period(now, 10, 30),
      },
      targetPlanId: 'creator', targetBillingCycle: 'monthly', targetPrice: 59, now,
    });
    expect(quote).toEqual({
      originalAmount: 59, creditAmount: 0, payableAmount: 59, isUpgrade: false, remainingDays: 20,
    });
  });

  it('does not credit a free-to-paid purchase', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'free', status: 'active', amount: 0, billingCycle: 'monthly',
        ...period(now, 0, 30),
      },
      targetPlanId: 'creator', targetBillingCycle: 'monthly', targetPrice: 59, now,
    });
    expect(quote.isUpgrade).toBe(false);
    expect(quote.creditAmount).toBe(0);
    expect(quote.payableAmount).toBe(59);
  });

  it('does not credit a missing or expired subscription', () => {
    expect(quoteUpgrade({
      current: null, targetPlanId: 'pro', targetBillingCycle: 'monthly', targetPrice: 99, now,
    }).payableAmount).toBe(99);
    expect(quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        periodStart: new Date(now.getTime() - 40 * DAY),
        periodEnd: new Date(now.getTime() - DAY),
      },
      targetPlanId: 'pro', targetBillingCycle: 'monthly', targetPrice: 99, now,
    }).isUpgrade).toBe(false);
  });

  it('does not credit a downgrade', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'pro', status: 'active', amount: 99, billingCycle: 'monthly',
        ...period(now, 0, 30),
      },
      targetPlanId: 'creator', targetBillingCycle: 'monthly', targetPrice: 59, now,
    });
    expect(quote.isUpgrade).toBe(false);
    expect(quote.creditAmount).toBe(0);
    expect(quote.payableAmount).toBe(59);
  });

  it('clamps leftover yearly credit so checkout stays at least ¥0.01', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 590, billingCycle: 'yearly',
        ...period(now, 0, 365),
      },
      targetPlanId: 'pro', targetBillingCycle: 'monthly', targetPrice: 99, now,
    });
    expect(quote.isUpgrade).toBe(true);
    expect(quote.originalAmount).toBe(99);
    expect(quote.creditAmount).toBe(98.99);
    expect(quote.payableAmount).toBe(0.01);
  });

  it('rounds credit in fen so payable stays on two decimal places', () => {
    const quote = quoteUpgrade({
      current: {
        plan: 'creator', status: 'active', amount: 59, billingCycle: 'monthly',
        periodStart: new Date(now.getTime() - 10 * DAY),
        periodEnd: new Date(now.getTime() + 20 * DAY),
      },
      targetPlanId: 'pro', targetBillingCycle: 'monthly', targetPrice: 99, now,
    });
    expect(toFen(quote.creditAmount) + toFen(quote.payableAmount)).toBe(toFen(99));
    expect(quote.creditAmount).toBe(roundCny(59 * (20 / 30)));
    expect(quote.payableAmount).toBe(roundCny(99 - quote.creditAmount));
  });
});
