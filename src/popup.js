import { isValidSite, originPattern, siteOf } from './rules.js';

const $ = (id) => document.getElementById(id);
const send = (message) => chrome.runtime.sendMessage(message);

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const site = tab?.url ? siteOf(tab.url) : null;
const origins = site ? [originPattern(site)] : [];
let enabled = false;

async function render() {
  const { sites = {} } = await chrome.storage.local.get('sites');
  const data = sites[site] ?? { enabled: false, allowed: [], closed: 0, recent: [] };
  enabled = data.enabled && (await chrome.permissions.contains({ origins }));

  $('status').textContent = enabled
    ? 'Ligada: abas de outros domínios são fechadas.'
    : 'Desligada neste site.';
  $('toggle').hidden = false;
  $('toggle').textContent = enabled ? 'Desligar neste site' : 'Ligar neste site';
  $('toggle').classList.toggle('on', enabled);

  const domains = [...new Set([...data.recent, ...data.allowed])];
  $('domains').hidden = !domains.length;
  $('count').textContent = data.closed;
  $('list').replaceChildren(...domains.map((domain) => {
    const allowed = data.allowed.includes(domain);
    const item = document.createElement('li');
    const name = document.createElement('span');
    const button = document.createElement('button');
    name.textContent = domain;
    button.textContent = allowed ? 'Bloquear' : 'Permitir';
    button.setAttribute('aria-label', `${button.textContent} ${domain}`);
    button.onclick = () => send({ type: 'setAllowed', site, domain, allowed: !allowed }).then(render);
    item.append(name, button);
    return item;
  }));
}

$('toggle').onclick = async () => {
  if (enabled) {
    await send({ type: 'setEnabled', site, enabled: false });
    await chrome.permissions.remove({ origins });
  } else {
    // Grava antes: o popup pode fechar quando o pedido de permissão aparece.
    // O request precisa sair no mesmo clique, por isso não há await aqui.
    const saved = send({ type: 'setEnabled', site, enabled: true });
    const granted = await chrome.permissions.request({ origins }).catch(() => false);
    await saved;
    if (!granted) await send({ type: 'setEnabled', site, enabled: false });
  }
  await render();
};

if (isValidSite(site)) {
  $('site').textContent = site;
  await render();
} else {
  $('status').textContent = 'Abra um site para ligar a extensão nele.';
}
