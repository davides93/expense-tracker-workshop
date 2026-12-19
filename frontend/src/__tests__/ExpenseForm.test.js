import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExpenseForm from '../components/ExpenseForm';
import { createExpense, updateExpense } from '../utils/api';

jest.mock('../utils/api');

const categories = [{ id: 1, name: 'Food' }];
const defaults = { categories, onSaving: jest.fn(), onExpenseSaved: jest.fn(), onCancel: jest.fn() };
const amount = () => screen.getByLabelText(/^Amount/);
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save expense' }));

beforeEach(() => jest.resetAllMocks());

it('selects EUR and the local date by default and validates bounds', () => {
  render(<ExpenseForm {...defaults} />);
  expect(screen.getByLabelText('Currency')).toHaveValue('EUR');
  expect(screen.getByLabelText(/^Date/).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(amount()).toBeInvalid();
  fireEvent.change(amount(), { target: { value: '0' } });
  expect(amount()).toBeInvalid();
  expect(screen.getByRole('option', { name: 'Food' })).toHaveValue('1');
});

it('creates an uncategorized expense and marks saving until the request settles', async () => {
  let complete;
  createExpense.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  render(<ExpenseForm {...defaults} />);
  fireEvent.change(amount(), { target: { value: '25.50' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Coffee' } });
  save();
  expect(createExpense).toHaveBeenCalledWith(expect.objectContaining({
    amount: 25.5, currency: 'EUR', description: 'Coffee', category_id: null, receipt_url: null,
  }));
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  complete({ id: 10 });
  await waitFor(() => expect(defaults.onSaving).toHaveBeenLastCalledWith(false));
  expect(defaults.onExpenseSaved).toHaveBeenCalledWith('Expense added.');
});

it('keeps unsaved entries after errors and clears the error when edited', async () => {
  createExpense.mockRejectedValue(new Error('Offline'));
  render(<ExpenseForm {...defaults} />);
  fireEvent.change(amount(), { target: { value: '20' } });
  save();
  expect(await screen.findByRole('alert')).toHaveTextContent('Your entries are still here');
  expect(amount()).toHaveValue(20);
  fireEvent.change(amount(), { target: { value: '21' } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('edits an existing expense, retaining its original currency', async () => {
  render(<ExpenseForm {...defaults} expense={{
    id: 10, amount: 11, currency: 'CHF', expense_date: '2025-01-02', category_id: 1,
  }} />);
  expect(screen.getByLabelText('Currency')).toHaveValue('CHF');
  expect(screen.getByLabelText('Category')).toHaveValue('1');
  fireEvent.change(amount(), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(defaults.onExpenseSaved).toHaveBeenCalledWith('Expense updated.'));
  expect(updateExpense).toHaveBeenCalledWith(10, expect.objectContaining({ amount: 12, currency: 'CHF', category_id: 1 }));
});
