import test from 'node:test';
import assert from 'node:assert/strict';
import { baseDomain, decide, isUserNavigation, originPattern, siteOf } from '../src/rules.js';

test('domínio base', () => {
  assert.equal(baseDomain('www.site.com'), 'site.com');
  assert.equal(baseDomain('a.b.site.com.br'), 'site.com.br');
  assert.equal(baseDomain('site.com.br'), 'site.com.br');
  assert.equal(baseDomain('x.site.tv'), 'site.tv');
  assert.equal(baseDomain('localhost'), 'localhost');
  assert.equal(baseDomain('127.0.0.1'), '127.0.0.1');
});

test('sufixos públicos não são tratados como site', () => {
  assert.equal(baseDomain('www.silva.adv.br'), 'silva.adv.br');
  assert.equal(baseDomain('eu.github.io'), 'eu.github.io');
  assert.equal(baseDomain('a.b.ck'), 'a.b.ck'); // regra curinga *.ck
  assert.equal(baseDomain('x.www.ck'), 'www.ck'); // exceção !www.ck
  assert.equal(originPattern('silva.adv.br'), '*://*.silva.adv.br/*');
  assert.equal(originPattern('github.io'), '*://github.io/*');
  assert.equal(originPattern('localhost'), '*://localhost/*');
  assert.equal(
    decide({ url: 'https://ads.github.io/', site: 'eu.github.io', now: 0 }), 'close');
});

test('URLs que não são páginas web não têm site', () => {
  for (const url of ['about:blank', '', 'chrome://newtab/', 'blob:https://a.com/1']) {
    assert.equal(siteOf(url), null);
  }
});

test('padrão de permissão', () => {
  assert.equal(originPattern('site.com'), '*://*.site.com/*');
  assert.equal(originPattern('127.0.0.1'), '*://127.0.0.1/*');
});

const now = 1000;
const run = (url, extra) => decide({ url, site: 'site.com.br', now, ...extra });

test('fecha outro domínio, inclusive com o mesmo sufixo .com.br', () => {
  assert.equal(run('https://ads.com/x'), 'close');
  assert.equal(run('https://ads.com.br/x'), 'close');
});

test('vigia mesmo site e about:blank', () => {
  assert.equal(run('https://m.site.com.br/x'), 'watch');
  assert.equal(run('about:blank'), 'watch');
});

test('respeita domínio permitido', () => {
  assert.equal(run('https://accounts.google.com/', { allowed: ['google.com'] }), 'keep');
});

test('intenção só vale para a mesma URL e dentro do prazo', () => {
  const intent = { urls: ['https://bom.com/'], any: false, until: 2000 };
  assert.equal(run('https://bom.com/', { intent }), 'keep');
  assert.equal(run('https://ads.com/', { intent }), 'close');
  assert.equal(run('https://bom.com/', { intent, now: 3000 }), 'close');
});

test('navegação do usuário', () => {
  assert.ok(isUserNavigation({ transitionType: 'typed' }));
  assert.ok(isUserNavigation({ transitionType: 'link', transitionQualifiers: ['from_address_bar'] }));
  assert.ok(!isUserNavigation({ transitionType: 'link', transitionQualifiers: ['client_redirect'] }));
});
