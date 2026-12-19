import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Dashboard from '../pages/Dashboard';

jest.mock('../components/ExpenseChart', () => ({ data, recentExpenses }) => (
  <p>{data.length} categories and {recentExpenses.length} dates</p>
));

const stats = {
  currentMonth: { total_amount: 420, total_expenses: 7 },
  expensesByCategory: [{ category_id: 1, category: 'Food', count: 5 }],
  recentExpenses: [{ date: '2025-01-02', total: 45 }],
  budgetOverview: [{ id: 1, category: 'Food', budget_amount: 400, spent_amount: 360 }],
};

it('renders monthly stats, chart inputs and the latest transactions', async () => {
  render(<Dashboard expenses={[{
    id: 1, description: 'Train ticket', amount: 25, currency: 'EUR', expense_date: '2025-01-02',
  }]} stats={stats} />);
  expect(screen.getByRole('heading', { name: 'Overview' })).toBeVisible();
  expect(await screen.findByText('1 categories and 1 dates')).toBeVisible();
  expect(screen.getByText('Train ticket')).toBeVisible();
  expect(screen.getByRole('link', { name: 'View transactions' })).toHaveAttribute('href', '#transactions');
  expect(screen.getByRole('progressbar', { name: 'Food budget used' })).toHaveAttribute('aria-valuenow', '90');
  expect(screen.getByText('Near limit')).toBeVisible();
});

it('offers useful destinations when expenses and budgets are empty', async () => {
  const onAddExpense = jest.fn();
  render(<Dashboard expenses={[]} stats={{ ...stats, budgetOverview: [] }} onAddExpense={onAddExpense} />);
  await screen.findByText('1 categories and 1 dates');
  expect(screen.getByRole('link', { name: 'Set a budget' })).toHaveAttribute('href', '#budgets');
  fireEvent.click(screen.getByRole('button', { name: 'Add your first expense' }));
  expect(onAddExpense).toHaveBeenCalledTimes(1);
});
