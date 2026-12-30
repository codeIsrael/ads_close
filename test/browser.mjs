// Teste de ponta a ponta num Chromium real, com perfil temporário.
// Uso: BROWSER=<executável> node test/browser.mjs [pasta da extensão]
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const extension = path.resolve(process.argv[2] ?? root);
if (!process.env.BROWSER) throw new Error('Defina BROWSER com o caminho do navegador');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures += 1;
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${ok ? '' : ` ${detail}`}`);
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const pending = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  const call = (method, params = {}) => new Promise((resolve) => {
    pending.set(++id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const { result } = await call('Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  return { call, evaluate };
}

/** Abre um navegador isolado com a extensão e executa `run`. */
async function withBrowser(folder, run) {
  const profile = await mkdtemp(path.join(tmpdir(), 'ads-close-profile-'));
  const args = ['--headless=new', '--window-size=1280,1000', `--user-data-dir=${profile}`,
    '--remote-debugging-port=0', `--load-extension=${folder}`, '--no-first-run',
    '--disable-features=DisableLoadExtensionCommandLineSwitch', 'about:blank'];
  if (process.env.CI) args.unshift('--no-sandbox');
  const browser = spawn(process.env.BROWSER, args, { stdio: 'ignore' });
  const exited = new Promise((resolve) => { browser.once('exit', resolve); browser.once('error', resolve); });
  try {
    let base;
    let worker;
    for (let i = 0; i < 100 && !worker; i++) {
      await sleep(200);
      try {
        const [port] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
        base = `http://127.0.0.1:${port}/json`;
        const targets = await (await fetch(base)).json();
        worker = targets.find((t) => t.url.endsWith('/src/background.js'));
      } catch { /* o navegador ainda está abrindo */ }
    }
    if (!worker) throw new Error('A extensão não iniciou');
    const workerClient = await connect(worker.webSocketDebuggerUrl);
    // O service worker aparece na lista antes de as APIs da extensão existirem.
    for (let i = 0; !(await workerClient.evaluate('Boolean(globalThis.chrome?.runtime?.getManifest)')); i++) {
      if (i === 50) throw new Error('O service worker não ficou pronto');
      await sleep(200);
    }
    const pages = async () => (await (await fetch(base)).json()).filter((t) => t.type === 'page');
    const open = async (url) => {
      const target = await (await fetch(`${base}/new?${url}`, { method: 'PUT' })).json();
      await sleep(1000);
      return { id: target.id, ...(await connect(target.webSocketDebuggerUrl)) };
    };
    await run({
      base, pages, open,
      origin: new URL(worker.url).host,
      worker: workerClient,
    });
  } finally {
    browser.kill();
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  }
}

/** A extensão exatamente como é distribuída inicia e mostra o popup. */
async function startup() {
  const expected = JSON.parse(await readFile(path.join(extension, 'manifest.json'), 'utf8')).version;
  await withBrowser(extension, async ({ origin, open, worker }) => {
    check('inicia com a versão do manifest',
      (await worker.evaluate('chrome.runtime.getManifest().version')) === expected);
    const popup = await open(`chrome-extension://${origin}/src/popup.html`);
    const text = await popup.evaluate('document.body.innerText');
    check('popup abre', text.includes('Abra um site para ligar'), text);
  });
}

/** Comportamento: usa uma cópia com a permissão já concedida, pois o diálogo não é automatizável. */
async function behavior() {
  const copy = await mkdtemp(path.join(tmpdir(), 'ads-close-ext-'));
  for (const item of ['manifest.json', 'src', 'icons']) {
    await cp(path.join(extension, item), path.join(copy, item), { recursive: true });
  }
  const manifestPath = path.join(copy, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = manifest.optional_host_permissions;
  delete manifest.optional_host_permissions;
  await writeFile(manifestPath, JSON.stringify(manifest));

  const html = await readFile(path.join(root, 'test/pagina-teste.html'));
  const server = http.createServer((_request, response) => {
    response.setHeader('content-type', 'text/html');
    response.end(html);
  });
  await new Promise((resolve) => { server.listen(0, resolve); });

  try {
    await withBrowser(copy, async ({ base, pages, origin, open, worker }) => {
      const popup = await open(`chrome-extension://${origin}/src/popup.html`);
      const send = (message) =>
        popup.evaluate(`chrome.runtime.sendMessage(${JSON.stringify(message)})`);
      const sites = async () => JSON.parse(await worker.evaluate(
        "chrome.storage.local.get('sites').then((r) => JSON.stringify(r.sites ?? {}))"));
      const page = await open(`http://localhost:${server.address().port}/test/pagina-teste.html`);

      const click = async (name, selector, expected, { modifiers = 0, button = 'left' } = {}) => {
        await fetch(`${base}/activate/${page.id}`);
        await sleep(200);
        const before = new Set((await pages()).map((t) => t.id));
        const point = await page.evaluate(`(() => {
          const el = document.querySelector('${selector}');
          el.scrollIntoView({ block: 'center' });
          const box = el.getBoundingClientRect();
          return { x: box.x + 15, y: box.y + box.height / 2 };
        })()`);
        for (const type of ['mousePressed', 'mouseReleased']) {
          await page.call('Input.dispatchMouseEvent',
            { type, ...point, button, modifiers, clickCount: 1 });
        }
        await sleep(['#blank', '#redir'].includes(selector) ? 3000 : 1000);
        const opened = (await pages()).filter((t) => !before.has(t.id));
        check(name, (opened.length ? 'aberta' : 'fechada') === expected, `esperado: ${expected}`);
        for (const tab of opened) await fetch(`${base}/close/${tab.id}`);
      };
      // "fechada" também seria o resultado de um clique que não abriu nada: confere o contador.
      const clickAd = async (name, selector, options) => {
        const closed = (await sites()).localhost.closed;
        await click(name, selector, 'fechada', options);
        check(`${name}: contada`, (await sites()).localhost.closed === closed + 1);
        check(`${name}: volta à página`,
          (await page.evaluate('document.visibilityState')) === 'visible');
      };

      await click('desligada não fecha', '#direto', 'aberta');
      await send({ type: 'setEnabled', site: 'localhost', enabled: true });
      await clickAd('window.open', '#direto');
      await clickAd('about:blank que redireciona', '#blank');
      await clickAd('mesmo site que redireciona', '#redir');
      await clickAd('target=_blank externo', '#alvo');
      await click('link do mesmo site', '#mesmo', 'aberta');
      await click('Ctrl+clique', '#ctrl', 'aberta', { modifiers: 2 });
      await click('botão do meio', '#ctrl', 'aberta', { button: 'middle' });
      await clickAd('Ctrl+clique em botão de anúncio', '#direto', { modifiers: 2 });
      await send({ type: 'setAllowed', site: 'localhost', domain: '127.0.0.1', allowed: true });
      await click('domínio permitido', '#direto', 'aberta');

      await worker.evaluate(`chrome.tabs.query({ url: '*://localhost/*' }).then(([tab]) =>
        chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
          chrome.runtime.sendMessage({ type: 'setAllowed', site: 'localhost', domain: 'evil.test', allowed: true }).catch(() => {});
          chrome.runtime.sendMessage({ type: 'setEnabled', site: 'other.test', enabled: true }).catch(() => {});
        } }))`);
      await sleep(500);
      const after = await sites();
      check('página não altera configurações',
        !after['other.test'] && !after.localhost.allowed.includes('evil.test'), JSON.stringify(after));

      const accepted = await send({ type: 'setEnabled', site: '__proto__', enabled: true });
      check('recusa site __proto__',
        accepted === false && (await worker.evaluate('String(({}).enabled)')) === 'undefined');

      await send({ type: 'setEnabled', site: 'localhost', enabled: false });
      await send({ type: 'setAllowed', site: 'localhost', domain: '127.0.0.1', allowed: false });
      await click('desligada de novo', '#direto', 'aberta');
    });
  } finally {
    server.close();
    server.closeAllConnections();
    await rm(copy, { recursive: true, force: true });
  }
}

await Promise.all([startup(), behavior()]);
console.log(failures ? `${failures} falha(s)` : 'Tudo certo');
process.exit(failures ? 1 : 0);
