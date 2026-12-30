/**
 * Perhitungan "Spending Insights" — murni (tanpa DB) agar mudah di-test.
 * Menghitung rata-rata pengeluaran harian, perbandingan bulan lalu,
 * kategori teratas, dan forecast anggaran (keberadaan pace belanja).
 */

export type ForecastStatus = 'ontrack' | 'at_risk' | 'over';

export interface BudgetForecast {
  category_name: string;
  category_icon: string;
  category_color: string;
  limit: number;
  spent: number;
  daily_avg: number;
  projected_monthly: number;
  /** Tanggal (1-based) diprediksi anggaran habis; null jika tidak terprediksi */
  predicted_day: number | null;
  status: ForecastStatus;
}

export interface TopCategory {
  name: string;
  icon: string;
  color: string;
  total: number;
  percent: number;
}

export interface Insights {
  month: string;
  days_in_month: number;
  days_elapsed: number;
  avg_daily_expense: number;
  last_month_expense: number;
  /** Selisih % vs bulan lalu; null jika bulan lalu = 0 */
  expense_diff_percent: number | null;
  top_categories: TopCategory[];
  budget_forecast: BudgetForecast[];
}

export interface InsightsInput {
  /** Bulan terpilih, format 'YYYY-MM' */
  month: string;
  month_expense: number;
  last_month_expense: number;
  budgets: Array<Record<string, unknown>>;
  expense_by_category: Array<Record<string, unknown>>;
  /** Untuk testing; default: sekarang */
  now?: Date;
}

export function computeInsights(input: InsightsInput): Insights {
  const now = input.now ?? new Date();
  const [yStr, mStr] = input.month.split('-');
  const year = Number(yStr);
  const monthNum = Number(mStr);
  const daysInMonth = new Date(year, monthNum, 0).getDate();

  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === monthNum;
  const daysElapsed = isCurrentMonth ? now.getDate() : daysInMonth;

  const monthExpense = Number(input.month_expense || 0);
  const avgDaily = daysElapsed > 0 ? monthExpense / daysElapsed : 0;

  let diffPercent: number | null = null;
  if (Number(input.last_month_expense || 0) > 0) {
    diffPercent = ((monthExpense - Number(input.last_month_expense)) / Number(input.last_month_expense)) * 100;
  }

  const categoryRows = input.expense_by_category || [];
  const totalCategoryExpense = categoryRows.reduce((sum, r) => sum + Number(r.total || 0), 0);
  const topCategories: TopCategory[] = categoryRows.slice(0, 3).map((r) => {
    const total = Number(r.total || 0);
    return {
      name: String(r.category_name || 'Tanpa Kategori'),
      icon: String(r.category_icon || '🏷️'),
      color: String(r.category_color || '#10B981'),
      total,
      percent: totalCategoryExpense > 0 ? (total / totalCategoryExpense) * 100 : 0,
    };
  });

  const budgetForecast: BudgetForecast[] = (input.budgets || []).map((b) => {
    const limit = Number(b.limit_amount || 0);
    const spent = Number(b.spent || 0);
    const dailyAvg = daysElapsed > 0 ? spent / daysElapsed : 0;
    const projected = dailyAvg * daysInMonth;

    let status: ForecastStatus = 'ontrack';
    let predictedDay: number | null = null;

    if (limit > 0 && spent >= limit) {
      status = 'over';
    } else if (limit > 0 && dailyAvg > 0 && projected >= limit) {
      status = 'at_risk';
      predictedDay = Math.min(daysInMonth, Math.ceil(limit / dailyAvg));
    }

    return {
      category_name: String(b.category_name || 'Tanpa Kategori'),
      category_icon: String(b.category_icon || '🏷️'),
      category_color: String(b.category_color || '#10B981'),
      limit,
      spent,
      daily_avg: dailyAvg,
      projected_monthly: projected,
      predicted_day: predictedDay,
      status,
    };
  });

  return {
    month: input.month,
    days_in_month: daysInMonth,
    days_elapsed: daysElapsed,
    avg_daily_expense: avgDaily,
    last_month_expense: Number(input.last_month_expense || 0),
    expense_diff_percent: diffPercent,
    top_categories: topCategories,
    budget_forecast: budgetForecast,
  };
}
