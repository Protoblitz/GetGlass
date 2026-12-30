// Tests must never inherit the site's database, even when launched directly.
export function configureTestDatabase(env = process.env) {
  delete env.DATABASE_URL;
  const { GLASSBOUND_TEST_PORT: port, GLASSBOUND_TEST_TOKEN: token } = env;
  if (port === undefined && token === undefined) return false;
  if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535 || !/^[a-f0-9]{32}$/.test(token)) {
    throw new Error('Invalid test database settings. Use sh scripts/testdb.sh');
  }
  // Construct the address locally so URL parameters cannot redirect the connection.
  delete env.PGOPTIONS;
  env.DATABASE_URL = `postgres://gb_${token}:${token}@127.0.0.1:${port}/glassbound_test?sslmode=disable`;
  return true;
}
