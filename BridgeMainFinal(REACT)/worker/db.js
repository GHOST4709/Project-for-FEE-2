import mysql from 'mysql2/promise';

export class DatabaseUnavailableError extends Error {
  constructor() {
    super('The database is not configured for this Worker environment.');
    this.name = 'DatabaseUnavailableError';
  }
}

/**
 * Open one short-lived mysql2 connection for a request. Hyperdrive pools the
 * underlying database connections, so Worker isolates do not keep global
 * connection state between invocations.
 */
export async function withDatabase(env, run) {
  const hyperdrive = env?.HYPERDRIVE;
  if (!hyperdrive) throw new DatabaseUnavailableError();

  const connection = await mysql.createConnection({
    host: hyperdrive.host,
    user: hyperdrive.user,
    password: hyperdrive.password,
    database: hyperdrive.database,
    port: hyperdrive.port,
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    disableEval: true,
    connectTimeout: 5000,
  });

  try {
    return await run(connection);
  } finally {
    await connection.end();
  }
}
