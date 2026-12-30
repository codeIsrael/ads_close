// Regras puras, sem APIs do navegador, para poderem ser testadas no Node.

const SECOND_LEVEL = new Set([
  'com', 'net', 'org', 'gov', 'edu', 'mil', 'co', 'ac', 'or', 'ne', 'go',
  'blog', 'tv', 'art', 'ind', 'inf', 'jus', 'leg', 'eco', 'app', 'dev',
]);

/** "www.site.com.br" -> "site.com.br". IPs e localhost voltam inteiros. */
export function baseDomain(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return host;
  const parts = host.split('.');
  const twoPartSuffix =
    parts.length > 2 && parts.at(-1).length === 2 && SECOND_LEVEL.has(parts.at(-2));
  return parts.slice(twoPartSuffix ? -3 : -2).join('.');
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

/** Padrão de permissão que cobre o site e seus subdomínios. */
export function originPattern(site) {
  const isIp = site.startsWith('[') || /^\d+(\.\d+){3}$/.test(site);
  return isIp ? `*://${site}/*` : `*://*.${site}/*`;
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
