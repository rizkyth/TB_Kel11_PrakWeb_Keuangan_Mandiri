import { describe, it, expect } from 'vitest';
import { computeInsights } from '@/lib/insights';

// 30 Des 2026 (WIB) — 30 hari berjalan dari 31 hari bulan Des
const NOW = new Date(2026, 11, 30);

describe('computeInsights', () => {
  it('INS-01 computes daily average over elapsed days of the current month', () => {
    const insights = computeInsights({
      month: '2026-12',
      month_expense: 150000,
      last_month_expense: 100000,
      budgets: [],
      expense_by_category: [],
      now: NOW,
    });

    expect(insights.days_in_month).toBe(31);
    expect(insights.days_elapsed).toBe(30);
    expect(insights.avg_daily_expense).toBeCloseTo(5000);
    expect(insights.expense_diff_percent).toBeCloseTo(50);
  });

  it('INS-02 returns null diff percent when last month had no expense', () => {
    const insights = computeInsights({
      month: '2026-12',
      month_expense: 1000,
      last_month_expense: 0,
      budgets: [],
      expense_by_category: [],
      now: NOW,
    });

    expect(insights.expense_diff_percent).toBeNull();
  });

  it('INS-03 uses full days for a past month', () => {
    const insights = computeInsights({
      month: '2026-11',
      month_expense: 300000,
      last_month_expense: 0,
      budgets: [],
      expense_by_category: [],
      now: NOW,
    });

    expect(insights.days_elapsed).toBe(30);
    expect(insights.avg_daily_expense).toBeCloseTo(10000);
  });

  it('INS-04 returns top 3 categories with percentages', () => {
    const insights = computeInsights({
      month: '2026-12',
      month_expense: 105000,
      last_month_expense: 0,
      budgets: [],
      expense_by_category: [
        { category_name: 'Makan', category_icon: '🍽️', category_color: '#EF4444', total: 60000 },
        { category_name: 'Transportasi', category_icon: '🚗', category_color: '#F59E0B', total: 30000 },
        { category_name: 'Hiburan', category_icon: '🎬', category_color: '#EC4899', total: 10000 },
        { category_name: 'Lainnya', category_icon: '📦', category_color: '#6B7280', total: 5000 },
      ],
      now: NOW,
    });

    expect(insights.top_categories).toHaveLength(3);
    expect(insights.top_categories[0].name).toBe('Makan');
    expect(insights.top_categories[0].percent).toBeCloseTo(60000 / 105000 * 100);
    expect(insights.top_categories[2].name).toBe('Hiburan');
  });

  it('INS-05 classifies budget forecast as over / at_risk / ontrack', () => {
    const insights = computeInsights({
      month: '2026-12',
      month_expense: 0,
      last_month_expense: 0,
      budgets: [
        { limit_amount: 100000, spent: 120000, category_name: 'Makan', category_icon: '🍽️', category_color: '#EF4444' },
        { limit_amount: 30000, spent: 29500, category_name: 'Kopi', category_icon: '☕', category_color: '#8B5CF6' },
        { limit_amount: 500000, spent: 100000, category_name: 'Belanja', category_icon: '🛒', category_color: '#06B6D4' },
      ],
      expense_by_category: [],
      now: NOW,
    });

    const [over, atRisk, onTrack] = insights.budget_forecast;
    expect(over.status).toBe('over');
    expect(atRisk.status).toBe('at_risk');
    expect(atRisk.predicted_day).toBe(31);
    expect(onTrack.status).toBe('ontrack');
    expect(onTrack.predicted_day).toBeNull();
  });

  it('INS-06 is safe when limit is zero (no division crash)', () => {
    const insights = computeInsights({
      month: '2026-12',
      month_expense: 0,
      last_month_expense: 0,
      budgets: [
        { limit_amount: 0, spent: 50000, category_name: 'Tanpa', category_icon: '❓', category_color: '#6B7280' },
      ],
      expense_by_category: [],
      now: NOW,
    });

    expect(insights.budget_forecast[0].status).toBe('ontrack');
    expect(insights.budget_forecast[0].predicted_day).toBeNull();
  });
});
