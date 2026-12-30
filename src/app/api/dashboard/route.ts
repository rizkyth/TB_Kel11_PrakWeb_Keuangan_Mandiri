import { NextRequest, NextResponse } from 'next/server';
import { query, querySingle } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { computeInsights } from '@/lib/insights';

interface BalanceRow {
  total_income: number;
  total_expense: number;
}

interface MonthlyRow {
  month_income: number;
  month_expense: number;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const now = new Date();
    const month = searchParams.get('month') || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Total balance (all time)
    const balance = await querySingle<BalanceRow>(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) as total_income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as total_expense
       FROM transactions WHERE user_id = ?`,
      [user.userId]
    );

    // Current month income/expense
    const monthly = await querySingle<MonthlyRow>(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) as month_income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as month_expense
       FROM transactions
       WHERE user_id = ? AND DATE_FORMAT(transaction_date, '%Y-%m') = ?`,
      [user.userId, month]
    );

    // Expense by category (current month)
    const expenseByCategory = await query<Record<string, unknown>>(
      `SELECT c.name as category_name, c.color as category_color, c.icon as category_icon,
              SUM(t.amount) as total
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id AND c.user_id = ?
       WHERE t.user_id = ? AND t.type = 'expense' AND DATE_FORMAT(t.transaction_date, '%Y-%m') = ?
       GROUP BY t.category_id, c.name, c.color, c.icon
       ORDER BY total DESC`,
      [user.userId, user.userId, month]
    );

    // Monthly comparison (last 6 months)
    const monthlyComparison = await query<Record<string, unknown>>(
      `SELECT DATE_FORMAT(transaction_date, '%Y-%m') as month,
              COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) as income,
              COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as expense
       FROM transactions
       WHERE user_id = ?
       GROUP BY DATE_FORMAT(transaction_date, '%Y-%m')
       ORDER BY month DESC
       LIMIT 6`,
      [user.userId]
    );

    // Recent transactions
    const recentTransactions = await query<Record<string, unknown>>(
      `SELECT t.*, c.name as category_name, c.icon as category_icon, c.color as category_color
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id AND c.user_id = ?
       WHERE t.user_id = ?
       ORDER BY t.transaction_date DESC, t.created_at DESC
       LIMIT 5`,
      [user.userId, user.userId]
    );

    // Budget alerts (current month)
    const budgets = await query<Record<string, unknown>>(
      `SELECT b.*, c.name as category_name, c.icon as category_icon, c.color as category_color,
              COALESCE((
                SELECT SUM(t.amount) FROM transactions t
                WHERE t.user_id = b.user_id AND t.category_id = b.category_id
                  AND t.type = 'expense' AND DATE_FORMAT(t.transaction_date, '%Y-%m') = b.month
              ), 0) as spent
       FROM budgets b
       LEFT JOIN categories c ON b.category_id = c.id AND c.user_id = ?
       WHERE b.user_id = ? AND b.month = ?`,
      [user.userId, user.userId, month]
    );

    // Pengeluaran bulan lalu (untuk perbandingan insights)
    const [insY, insM] = month.split('-').map(Number);
    const prevDate = new Date(insY, insM - 2, 1);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const lastMonthRow = await querySingle<MonthlyRow>(
      `SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as month_expense
       FROM transactions
       WHERE user_id = ? AND DATE_FORMAT(transaction_date, '%Y-%m') = ?`,
      [user.userId, prevMonth]
    );

    const totalBalance =
      Number(balance?.total_income || 0) - Number(balance?.total_expense || 0);

    const insights = computeInsights({
      month,
      month_expense: Number(monthly?.month_expense || 0),
      last_month_expense: Number(lastMonthRow?.month_expense || 0),
      budgets,
      expense_by_category: expenseByCategory,
    });

    return NextResponse.json({
      data: {
        total_balance: totalBalance,
        total_income: Number(balance?.total_income || 0),
        total_expense: Number(balance?.total_expense || 0),
        month_income: Number(monthly?.month_income || 0),
        month_expense: Number(monthly?.month_expense || 0),
        expense_by_category: expenseByCategory,
        monthly_comparison: monthlyComparison.reverse(),
        recent_transactions: recentTransactions,
        budgets,
        insights,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
