jest.mock('../config/database', () => ({
  pool: { connect: jest.fn() },
}));

const { pool } = require('../config/database');
const { createTables } = require('../setup-db');

let client;
beforeEach(() => {
  client = { query: jest.fn(), release: jest.fn() };
  pool.connect.mockResolvedValue(client);
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it.each(['0', '5'])('initializes tables and indices in one transaction with %s existing categories', async count => {
  client.query.mockImplementation(async query => ({
    rows: query.startsWith('SELECT COUNT(*)') ? [{ count }] : [],
  }));
  await createTables();
  const statements = client.query.mock.calls.map(([query]) => query.trim());
  expect(statements[0]).toBe('BEGIN');
  expect(statements[1]).toContain('pg_advisory_xact_lock');
  for (const table of ['users', 'categories', 'expenses', 'budgets', 'recurring_expenses']) {
    expect(statements).toEqual(expect.arrayContaining([
      expect.stringContaining('CREATE TABLE IF NOT EXISTS ' + table),
    ]));
  }
  expect(statements.some(query => query.startsWith('INSERT INTO categories'))).toBe(count === '0');
  expect(statements.some(query => query.startsWith('CREATE INDEX IF NOT EXISTS'))).toBe(true);
  expect(statements.at(-1)).toBe('COMMIT');
  expect(client.release).toHaveBeenCalledTimes(1);
});

it('rolls back and releases the client when schema creation fails', async () => {
  client.query.mockResolvedValueOnce({ rows: [] }).mockRejectedValueOnce(new Error('Unavailable'));
  await expect(createTables()).rejects.toThrow('Unavailable');
  expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
  expect(client.release).toHaveBeenCalledTimes(1);
});
