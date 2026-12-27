import { spawn } from 'node:child_process';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

function runCmd(cmd: string, args: string[], env: Record<string, string | undefined> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      shell: true,
      env: { ...process.env, ...env },
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

async function waitForHealth(url: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const dataDir = path.resolve(process.cwd(), '.local-pg');
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 5432,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
  });

  console.log('=== [1/6] Starting local PostgreSQL ===');
  try {
    await pg.initialise();
  } catch {
    // already initialized
  }
  await pg.start();
  try {
    await pg.createDatabase('twiggy_genie');
  } catch {
    // already exists
  }

  let apiProc: ReturnType<typeof spawn> | null = null;
  try {
    console.log('\n=== [2/6] Pushing Prisma schema ===');
    await runCmd('npx.cmd', ['prisma', 'db', 'push', '--skip-generate']);

    console.log('\n=== [3/6] Importing Twiggy dataset (120 restaurants, 3,000 dishes) ===');
    await runCmd('npx.cmd', ['tsx', 'scripts/import-dataset.ts']);

    console.log('\n=== [4/6] Starting Twiggy Genie API + MCP Server ===');
    apiProc = spawn('node', ['apps/api/dist/index.js'], {
      stdio: 'inherit',
      env: {
        ...process.env,
        PORT: '4000',
        ORDER_SIM_ENABLED: 'true',
        ORDER_SIM_INTERVAL_MS: '1500',
        RESTAURANT_HOURS_MODE: 'strict',
        GENIE_MODE: 'local',
      },
    });
    await waitForHealth('http://127.0.0.1:4000/health');
    console.log('API + MCP server healthy!');

    console.log('\n=== [5/6] Running Vitest Unit + API + MCP Integration Tests ===');
    await runCmd('npx.cmd', ['vitest', 'run']);

    console.log('\n=== [6/6] Running M6 Automated Evaluation (all 40 intents) ===');
    await runCmd('npx.cmd', ['tsx', 'scripts/evaluate.ts']);

    console.log('\n=== BONUS CHECK: Order Lifecycle Simulator Progression ===');
    const tokRes = await fetch('http://127.0.0.1:4000/api/eval/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 }),
    });
    const { token } = (await tokRes.json()) as { token: string };
    await fetch('http://127.0.0.1:4000/api/cart/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    const prevRes = await fetch('http://127.0.0.1:4000/api/orders/preview', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const prev = (await prevRes.json()) as { confirmation_id: string };
    const placeRes = await fetch('http://127.0.0.1:4000/api/orders/place', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmation_id: prev.confirmation_id }),
    });
    const placed = (await placeRes.json()) as { order: { order_id: string; status: string } };
    console.log(`Placed order ${placed.order.order_id} at status: ${placed.order.status}`);
    await new Promise((r) => setTimeout(r, 7500));
    const trackRes = await fetch(`http://127.0.0.1:4000/api/orders/${placed.order.order_id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const tracked = (await trackRes.json()) as {
      order: { status: string; status_history: Array<{ status: string; timestamp: string }> };
    };
    console.log(
      `After 7.5s simulator progression -> ${tracked.order.status} (${tracked.order.status_history
        .map((h) => h.status)
        .join(' -> ')})`,
    );
  } finally {
    if (apiProc) {
      apiProc.kill('SIGTERM');
    }
    await pg.stop().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
