import readline from 'node:readline';
import { chromium } from 'playwright';

const pending = new Map();
let nextId = 0, started = false;
const send = message => process.stdout.write(JSON.stringify(message) + '\n');
const input = readline.createInterface({ input: process.stdin });
input.on('line', line => {
  try {
    const message = JSON.parse(line);
    if (message.type === 'start' && !started) {
      started = true;
      run(message.job).catch(error => { send({ type: 'error', code: 'browser_execution_failed', message: String(error.message).slice(-6000) }); process.exitCode = 1; input.close(); });
    } else if (message.type === 'response') {
      const resolve = pending.get(message.id);
      if (resolve) { pending.delete(message.id); resolve(message); }
    }
  } catch { send({ type: 'error', code: 'invalid_protocol' }); }
});
input.on('close', () => { for (const resolve of pending.values()) resolve({ blocked: true }); });

async function run(job) {
  const watchdog = setTimeout(() => { send({ type: 'error', code: 'worker_deadline' }); process.exit(2); }, job.total_timeout_ms);
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false,
      userAgent: job.user_agent, viewport: job.viewport || { width: 1280, height: 720 } });
    await context.routeWebSocket('**/*', socket => {
      send({ type: 'blocked_channel', channel: 'websocket', url: socket.url() });
      socket.close();
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const id = ++nextId;
      const response = await new Promise(resolve => {
        pending.set(id, resolve);
        send({ type: 'request', id, url: request.url(), method: request.method(),
          resource_type: request.resourceType(), main_document: request.isNavigationRequest() && request.frame().parentFrame() === null });
      });
      try {
        if (response.blocked) return await route.abort('blockedbyclient');
        await route.fulfill({ status: response.status, headers: response.headers || {}, body: Buffer.from(response.body, 'base64') });
      } catch { /* page can close while an outstanding request is finishing */ }
    });
    const page = await context.newPage();
    const response = await page.goto(job.url, { waitUntil: 'domcontentloaded', timeout: job.navigation_timeout_ms });
    await page.waitForTimeout(job.wait_ms);
    const html = await page.content();
    if (Buffer.byteLength(html) > job.max_dom_bytes) throw new Error('rendered_dom_budget_exceeded');
    const screenshot = job.screenshot ? await page.screenshot({ type: 'png', fullPage: false, timeout: 10000 }) : null;
    if (screenshot && screenshot.length > 5 * 1024 * 1024) throw new Error('screenshot_budget_exceeded');
    send({ type: 'result', url: page.url(), status: response?.status() ?? null, browser_version: browser.version(),
      html: Buffer.from(html).toString('base64'), screenshot: screenshot?.toString('base64') ?? null });
    await context.close();
  } finally { clearTimeout(watchdog); await browser.close(); input.close(); }
}

// Parent verifies the actual container isolation configuration before sending a job.
send({ type: 'boot', protocol: 1 });
