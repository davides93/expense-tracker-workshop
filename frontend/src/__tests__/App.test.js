import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';
import * as api from '../utils/api';

jest.mock('../utils/api');
jest.mock('../components/ExpenseChart', () => () => null);

beforeEach(() => {
  jest.resetAllMocks();
  window.history.replaceState(null, '', '#dashboard');
  window.scrollTo = jest.fn();
  api.fetchExpenses.mockResolvedValue({ expenses: [] });
  api.fetchCategories.mockResolvedValue([{ id: 1, name: 'Food' }]);
  api.fetchDashboardStats.mockResolvedValue({
    currentMonth: { total_amount: 0, total_expenses: 0 },
    budgetOverview: [], expensesByCategory: [], recentExpenses: [],
  });
});

it('loads dashboard data and exposes each destination', async () => {
  render(<App />);
  expect(screen.getByText('Loading expense tracker…')).toBeVisible();
  expect(await screen.findByRole('heading', { name: 'Overview' })).toBeVisible();
  expect(api.fetchExpenses).toHaveBeenCalledWith({ limit: 5 });
  expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  for (const name of ['Transactions', 'Budgets', 'Categories', 'Reports']) {
    expect(screen.getByRole('navigation').querySelector('a[href="#' + name.toLowerCase() + '"]')).toBeVisible();
  }
});

it('recovers after a failed initial request', async () => {
  api.fetchExpenses.mockRejectedValueOnce(new Error('Offline'));
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Try refreshing');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Overview' })).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('adds an expense, refreshes the overview and clears the editor on reopening', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'Overview' });
  fireEvent.click(screen.getByRole('button', { name: /^Add expense$/i }));
  fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: '12.50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save expense' }));
  await screen.findByText('Expense added.');
  await waitFor(() => expect(api.fetchExpenses).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: /^Add expense$/i }));
  expect(screen.getByLabelText(/^Amount/)).toHaveValue(null);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('heading', { name: 'Overview' })).toBeVisible();
});

it('refreshes current data on demand', async () => {
  render(<App />);
  await screen.findByRole('heading', { name: 'Overview' });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh expense data' }));
  await waitFor(() => expect(api.fetchDashboardStats).toHaveBeenCalledTimes(2));
});

it('records a budget through the budgets route', async () => {
  window.history.replaceState(null, '', '#budgets');
  api.fetchBudgets.mockResolvedValue([]);
  api.createBudget.mockResolvedValue({ id: 8 });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Set a budget' }));
  fireEvent.change(screen.getByLabelText('Limit (EUR)'), { target: { value: '100' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save budget' }));
  await screen.findByText('Budget added.');
  expect(api.createBudget).toHaveBeenCalledWith(expect.objectContaining({ amount: 100, category_id: null }));
});

it('creates a category on its own route', async () => {
  window.history.replaceState(null, '', '#categories');
  api.createCategory.mockResolvedValue({ id: 2, name: 'Travel' });
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Travel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
  await waitFor(() => expect(api.createCategory).toHaveBeenCalledWith(expect.objectContaining({ name: 'Travel' })));
});

it('filters and exports transactions as CSV', async () => {
  window.history.replaceState(null, '', '#transactions');
  api.fetchExpenses.mockResolvedValue({
    expenses: [{ id: 1, description: 'Lunch', amount: 10, currency: 'EUR', expense_date: '2025-01-02' }],
    total: 1, offset: 0, hasMore: false,
  });
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  URL.createObjectURL = jest.fn(() => 'blob:csv');
  URL.revokeObjectURL = jest.fn();
  try {
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Category'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(api.fetchExpenses).toHaveBeenCalledWith(
      expect.objectContaining({ category_id: '1' }), expect.anything(),
    ));
    await screen.findByRole('button', { name: 'Export CSV' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(api.fetchExpenses).toHaveBeenCalledWith(expect.objectContaining({ category_id: '1', limit: 100, offset: 0 }));
    const csv = URL.createObjectURL.mock.calls[0][0];
    const payload = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(csv);
    });
    expect(payload).toContain('Date,Description,Category,Amount,Currency');
    expect(payload).toContain('"2025-01-02","Lunch","","10","EUR"');
  } finally {
    click.mockRestore();
  }
});

it('shows twelve months in a report', async () => {
  window.history.replaceState(null, '', '#reports');
  api.fetchMonthlyStats.mockResolvedValue([]);
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Monthly breakdown' })).toBeVisible();
  expect(screen.getAllByRole('row')).toHaveLength(13);
  expect(screen.getByRole('button', { name: 'Print report' })).toBeEnabled();
});
