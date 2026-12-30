// Regras puras, sem APIs do navegador, para poderem ser testadas no Node.

import { PSL_RULES } from './psl-data.js';

const suffixRules = new Set(PSL_RULES.trim().split('\n'));

const isIp = (host) => host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host);

/** Quantas partes do fim do host formam o sufixo público (com.br = 2, github.io = 2). */
function suffixLength(parts) {
  for (let i = 0; i < parts.length; i++) {
    const length = parts.length - i;
    const name = parts.slice(i).join('.');
    if (suffixRules.has(`!${name}`)) return length - 1;
    if (suffixRules.has(name)) return length;
    if (length > 1 && suffixRules.has(`*.${parts.slice(i + 1).join('.')}`)) return length;
  }
  return 1;
}

/** "www.site.com.br" -> "site.com.br". IPs, localhost e sufixos públicos voltam inteiros. */
export function baseDomain(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (isIp(host)) return host;
  const parts = host.split('.');
  return parts.slice(-(suffixLength(parts) + 1)).join('.');
}

/** Domínio base de uma URL http(s), ou null para about:blank, blob: etc. */
export function siteOf(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? baseDomain(hostname) : null;
  } catch {
    return null;
  }
}

/** Só aceita um domínio base válido. Recusa nomes herdados de Object, como __proto__. */
export function isValidSite(site) {
  return typeof site === 'string' && /^[a-z0-9._:[\]-]+$/.test(site) &&
    !(site in {}) && siteOf(`http://${site}/`) === site;
}

/** Padrão de permissão do site e seus subdomínios. Sufixo público não inclui subdomínios. */
export function originPattern(site) {
  const parts = site.split('.');
  const exact = isIp(site) || suffixLength(parts) >= parts.length;
  return exact ? `*://${site}/*` : `*://*.${site}/*`;
}

/** O usuário pediu para abrir exatamente esta URL (Ctrl+clique, menu de contexto...)? */
export function matchesIntent(intent, url, now) {
  if (!intent || now > intent.until) return false;
  return intent.any || intent.urls.includes(url);
}

/**
 * Decide o destino de uma aba aberta por `site`:
 * 'close' = anúncio, 'keep' = legítima, 'watch' = ainda não dá para saber.
 */
export function decide({ url, site, allowed = [], intent, now }) {
  if (matchesIntent(intent, url, now)) return 'keep';
  const target = siteOf(url);
  if (target === null || target === site) return 'watch';
  return allowed.includes(target) ? 'keep' : 'close';
}

const USER_TRANSITIONS = new Set([
  'typed', 'auto_bookmark', 'generated', 'keyword', 'keyword_generated', 'reload',
]);

/** Navegação feita pelo usuário na barra de endereço, favoritos etc. */
export function isUserNavigation({ transitionType, transitionQualifiers = [] }) {
  return USER_TRANSITIONS.has(transitionType) || transitionQualifiers.includes('from_address_bar');
}
