import { decide, isUserNavigation, isValidSite, originPattern, siteOf } from './rules.js';

const WATCH_MS = 5000;
const MAX_RECENT = 5;
const SCRIPT_ID = 'intent';

// Os eventos são tratados um por vez: vários leem e gravam o mesmo estado.
let queue = Promise.resolve();
function enqueue(task) {
  const result = queue.then(task);
  queue = result.catch((error) => console.error('[Ads Close]', error));
  return result;
}

// --- Estado -----------------------------------------------------------------
// local:   sites = { [site]: { enabled, allowed: [], closed, recent: [] } }
// session: "tab:ID" = { site, sourceTabId, until } ou { ok: true }
//          "intent:ID" = { urls, any, until }

async function getSites() {
  return (await chrome.storage.local.get('sites')).sites ?? {};
}

async function updateSite(site, change) {
  if (!isValidSite(site)) throw new Error('Site inválido');
  const sites = await getSites();
  sites[site] ??= { enabled: false, allowed: [], closed: 0, recent: [] };
  change(sites[site]);
  await chrome.storage.local.set({ sites });
}

async function getSession(key) {
  return (await chrome.storage.session.get(key))[key];
}
const setSession = (key, value) => chrome.storage.session.set({ [key]: value });

// --- Detecção ---------------------------------------------------------------

/** Site ativo da aba de origem, ou null. Sem permissão no site, tab.url vem vazio. */
async function activeSourceSite(sourceTabId) {
  const tab = await chrome.tabs.get(sourceTabId).catch(() => null);
  const site = tab?.url ? siteOf(tab.url) : null;
  return isValidSite(site) && (await getSites())[site]?.enabled ? site : null;
}

async function evaluate(tabId, url, { site, sourceTabId }) {
  const verdict = decide({
    url,
    site,
    allowed: (await getSites())[site]?.allowed,
    intent: await getSession(`intent:${sourceTabId}`),
    now: Date.now(),
  });
  if (verdict === 'keep') await setSession(`tab:${tabId}`, { ok: true });
  if (verdict === 'close') await closeTab(tabId, siteOf(url), { site, sourceTabId });
  return verdict;
}

async function closeTab(tabId, domain, { site, sourceTabId }) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  if (tab.active) {
    // Volta antes de fechar, para o navegador não escolher outra aba.
    const source = await chrome.tabs.update(sourceTabId, { active: true }).catch(() => null);
    if (source && source.windowId !== tab.windowId) {
      await chrome.windows.update(source.windowId, { focused: true }).catch(() => {});
    }
  }
  await chrome.tabs.remove(tabId);
  await updateSite(site, (s) => {
    s.closed += 1;
    s.recent = [domain, ...s.recent.filter((d) => d !== domain)].slice(0, MAX_RECENT);
  });
}

chrome.webNavigation.onCreatedNavigationTarget.addListener(({ tabId, sourceTabId, url }) =>
  enqueue(async () => {
    const site = await activeSourceSite(sourceTabId);
    if (!site) return;
    const origin = { site, sourceTabId, until: null };
    if ((await evaluate(tabId, url, origin)) === 'watch') await setSession(`tab:${tabId}`, origin);
  }),
);

// window.open() sem URL pode não gerar o evento acima; aqui a aba só é vigiada.
chrome.tabs.onCreated.addListener(({ id, openerTabId }) => {
  if (openerTabId === undefined) return;
  enqueue(async () => {
    if (await getSession(`tab:${id}`)) return;
    const site = await activeSourceSite(openerTabId);
    if (site) await setSession(`tab:${id}`, { site, sourceTabId: openerTabId, until: null });
  });
});

chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return;
  const { tabId, url } = details;
  const now = Date.now();
  enqueue(async () => {
    const key = `tab:${tabId}`;
    const watched = await getSession(key);
    if (!watched || watched.ok) return;
    const browserPage = /^(chrome|brave|edge):/.test(url); // ex.: Ctrl+T
    if (browserPage || isUserNavigation(details) || (watched.until && now > watched.until)) {
      await setSession(key, { ok: true });
      return;
    }
    const verdict = await evaluate(tabId, url, watched);
    // O prazo só começa quando uma página de verdade carrega.
    if (verdict === 'watch' && siteOf(url) && !watched.until) {
      await setSession(key, { ...watched, until: now + WATCH_MS });
    }
  });
});

chrome.tabs.onRemoved.addListener((tabId) =>
  enqueue(() => chrome.storage.session.remove([`tab:${tabId}`, `intent:${tabId}`])),
);

// --- Sites ativos -----------------------------------------------------------

async function syncContentScript() {
  const sites = await getSites();
  const matches = Object.keys(sites).filter((s) => sites[s].enabled).map(originPattern);
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([
    { id: SCRIPT_ID, matches, js: ['src/content.js'], runAt: 'document_start', allFrames: true },
  ]);
  // Páginas já abertas passam a funcionar sem recarregar.
  for (const tab of await chrome.tabs.query({ url: matches })) {
    await chrome.scripting
      .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['src/content.js'] })
      .catch(() => {}); // permissão ainda não concedida, ou página de erro
  }
}

chrome.runtime.onInstalled.addListener(() => enqueue(syncContentScript));
chrome.permissions.onAdded.addListener(() => enqueue(syncContentScript));

// --- Mensagens --------------------------------------------------------------

// Enviadas pelo content script, que roda dentro das páginas.
const pageHandlers = {
  async intent({ urls, any, ttl }, sender) {
    await setSession(`intent:${sender.tab.id}`, { urls, any, until: Date.now() + ttl });
  },
  // Clique dentro da aba nova: dali em diante quem navega é o usuário.
  async gesture(_message, sender) {
    const key = `tab:${sender.tab.id}`;
    if (await getSession(key)) await setSession(key, { ok: true });
  },
};

// Mudam as configurações: só o popup pode enviar.
const popupHandlers = {
  async setEnabled({ site, enabled }) {
    await updateSite(site, (s) => { s.enabled = enabled; });
    await syncContentScript();
  },
  async setAllowed({ site, domain, allowed }) {
    if (!isValidSite(domain)) throw new Error('Domínio inválido');
    await updateSite(site, (s) => {
      s.allowed = s.allowed.filter((d) => d !== domain);
      if (allowed) s.allowed.push(domain);
    });
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const fromPopup = sender.url === chrome.runtime.getURL('src/popup.html');
  const handlers = fromPopup ? popupHandlers : pageHandlers;
  if (!Object.hasOwn(handlers, message.type)) return;
  const handler = handlers[message.type];
  enqueue(() => handler(message, sender)).then(() => reply(true), () => reply(false));
  return true;
});
