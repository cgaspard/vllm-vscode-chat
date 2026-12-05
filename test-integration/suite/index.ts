// Runs inside the extension host (launched by runTests.ts). Discovers and runs
// the *.itest.js files with mocha.
import * as path from 'node:path';
import { glob } from 'glob';
import Mocha from 'mocha';
import { guardModelPorts } from '../modelPortGuard';
import * as vscode from 'vscode';

/**
 * Every suite runs against a server that is not there unless it opts into one
 * with `_test.useServer`. Injection-driven suites click Send on fixture
 * models, and those clicks reach the real host. Pointed at a vLLM server
 * reachable from this machine, the host would answer with the real model list
 * or run a real prompt. Only the live suite connects to a real server,
 * deliberately.
 */
const DEAD_SERVER = 'http://127.0.0.1:9/v1';

/** The test commands register on activation, which can trail the runner's start. */
async function waitForTestCommands(): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if ((await vscode.commands.getCommands(true)).includes('vllmCode._test.useServer')) {
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('vllmCode test commands never registered (is the extension built with __TEST__?)');
}

export async function run(): Promise<void> {
  // ITEST_GREP runs only the suites it matches; with ITEST_INVERT=1, every
  // suite except them (e.g. everything but the live one).
  let restore: unknown;
  // A run without the live suite must not reach a real vLLM / LM Studio /
  // Ollama on this machine: the engine's own provider plugins poll their
  // default ports whatever the panel's config says. Only the live suite talks
  // to one, and it runs only with LIVE_UI=1 and a grep that keeps it.
  const grep = process.env.ITEST_GREP;
  const runsLive =
    process.env.LIVE_UI === '1' && (!grep || (process.env.ITEST_INVERT ? !/live/i.test(grep) : /live/i.test(grep)));
  const guard = runsLive ? undefined : guardModelPorts();
  const mocha = new Mocha({
    ui: 'bdd',
    color: true,
    timeout: 30000,
    rootHooks: {
      async beforeAll() {
        await waitForTestCommands();
        restore = await vscode.commands.executeCommand('vllmCode._test.useServer', DEAD_SERVER, 'Test (offline)');
      },
      async afterAll() {
        if (restore) {
          await vscode.commands.executeCommand('vllmCode._test.restoreServer', restore);
        }
      },
    },
    ...(process.env.ITEST_GREP ? { grep: process.env.ITEST_GREP } : {}),
    ...(process.env.ITEST_INVERT ? { invert: true } : {}),
  });
  const testsRoot = __dirname;
  // Sorted, because the suite order is load-bearing: the zz-* prefixes keep
  // state-disturbing suites (a real connection) behind the injection-driven
  // ones on the shared webview. glob does not promise an order of its own.
  const files = (await glob('**/*.itest.js', { cwd: testsRoot })).sort();
  files.forEach((f) => mocha.addFile(path.resolve(testsRoot, f)));
  try {
    await new Promise<void>((resolve, reject) => {
      mocha.run((failures) => (failures ? reject(new Error(`${failures} test(s) failed`)) : resolve()));
    });
  } finally {
    if (guard?.blocked.length) {
      console.log(`[itest] refused ${guard.blocked.length} connection(s) to local model-server ports: ${[...new Set(guard.blocked)].join(', ')}`);
    }
    guard?.uninstall();
  }
}
