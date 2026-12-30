// Avisa o background quando o usuário abre um link em nova aba de propósito.
(() => {
  if (globalThis.__adsCloseLoaded) return;
  globalThis.__adsCloseLoaded = true;

  const send = (message) => {
    try {
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch {
      // A extensão foi recarregada; esta cópia do script ficou órfã.
    }
  };

  const find = (event, selector) =>
    event.composedPath().find((el) => el instanceof Element && el.matches(selector));

  addEventListener('mousedown', (event) => {
    if (!event.isTrusted) return;
    if (performance.now() < 10000) send({ type: 'gesture' });
    const newTab = event.button === 1 ||
      (event.button === 0 && (event.ctrlKey || event.metaKey || event.shiftKey));
    const link = newTab && find(event, 'a[href]');
    // Sem link, a lista vazia cancela a intenção anterior: ela vale para um clique só.
    send({ type: 'intent', urls: link ? [String(link.href)] : [], any: false, ttl: 3000 });
  }, true);

  addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    const link = find(event, 'a[href]');
    if (link) send({ type: 'intent', urls: [String(link.href)], any: false, ttl: 3000 });
  }, true);

  addEventListener('contextmenu', (event) => {
    if (!event.isTrusted) return;
    const link = find(event, 'a[href]');
    const media = find(event, 'img, video, audio');
    const urls = [link?.href, media?.currentSrc].filter(Boolean).map(String);
    // Com texto selecionado, o menu oferece "Pesquisar por...", cuja URL não dá para prever.
    const any = Boolean(String(getSelection() ?? '').trim());
    if (urls.length || any) send({ type: 'intent', urls, any, ttl: 20000 });
  }, true);
})();
