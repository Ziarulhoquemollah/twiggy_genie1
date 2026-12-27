import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const dataDir = path.resolve(process.cwd(), '.local-pg');
const port = Number(process.env.LOCAL_PG_PORT ?? 5432);
const dbName = process.env.LOCAL_PG_DB ?? 'twiggy_genie';

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: (msg) => {
      if (process.env.DEBUG_PG === 'true') console.log(msg);
    },
    onError: (err) => console.error('[local-pg]', err),
  });

  console.log(`Initializing/starting local PostgreSQL on 127.0.0.1:${port} (dir: ${dataDir})...`);
  try {
    await pg.initialise();
  } catch {
    // Already initialised
  }
  await pg.start();
  try {
    await pg.createDatabase(dbName);
    console.log(`Created database "${dbName}".`);
  } catch {
    console.log(`Database "${dbName}" already exists.`);
  }

  console.log(`PostgreSQL ready at postgresql://postgres:postgres@127.0.0.1:${port}/${dbName}?schema=public`);
  console.log('Press Ctrl+C to stop.');

  const shutdown = async () => {
    console.log('Stopping local PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start local PostgreSQL:', err);
  process.exit(1);
});
