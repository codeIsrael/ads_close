<img src="icons/icon128.png" width="96" alt="">

# Ads Close

Extensão para o Brave e outros navegadores Chromium que fecha sozinha as abas de anúncio abertas pelos sites que você escolher.

Alguns sites exigem que o bloqueador seja desligado. Neles, clicar no X de um anúncio costuma abrir uma aba nova. O Ads Close fecha essa aba e mantém você na página em que estava.

**[Baixar a última versão](https://github.com/codeIsrael/ads_close/releases/latest/download/ads_close.zip)** · [checksum SHA-256](https://github.com/codeIsrael/ads_close/releases/latest/download/SHA256SUMS.txt)

## Recursos

- Funciona só nos sites em que você ligar.
- Fecha abas que o site abre para outro domínio, inclusive as que abrem vazias ou no próprio site e redirecionam logo depois.
- Mantém abertos os links do próprio site e os que você abre com Ctrl+clique, botão do meio ou menu do botão direito.
- Permite liberar domínios específicos, como o de um login ou pagamento.
- Conta as abas fechadas em cada site.

## Instalar

1. Baixe e extraia o `ads_close.zip` em uma pasta permanente. O navegador carrega a extensão direto dela.
2. Abra `brave://extensions` (ou `chrome://extensions`).
3. Ligue o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e escolha a pasta `ads_close` extraída.

Requer Chromium 120 ou mais recente. A extensão não se atualiza sozinha: para atualizar, substitua o conteúdo da pasta e clique em recarregar na página de extensões.

## Usar

1. No site que abre anúncios, clique no ícone da extensão e em **Ligar neste site**.
2. Aceite o pedido de permissão para aquele site.

Se ela fechar algo que você queria, abra o popup e clique em **Permitir** ao lado do domínio.

### Limites

- A aba pode aparecer por um instante antes de fechar.
- Links externos comuns que abrem em nova aba também são fechados. Use Ctrl+clique.
- Não impede que o site mude a página da própria aba.
- Ctrl+clique dentro de um iframe de outro site pode ser tratado como anúncio.
- Não bloqueia os anúncios da página nem remove o aviso de "desligue o bloqueador".

## Privacidade

A extensão não faz nenhuma requisição de rede e não coleta dados. Ficam guardados só no seu navegador, por site: se está ligada, os domínios permitidos, o número de abas fechadas e os últimos 5 domínios fechados.

| Permissão | Uso |
|---|---|
| Acesso ao site | Pedido só para os sites em que você liga; removido ao desligar |
| `webNavigation` | Saber qual página abriu a aba e para onde ela vai |
| `scripting` | Reconhecer, nos sites ligados, quando você abre um link de propósito |
| `activeTab` | Mostrar no popup o site atual |
| `storage` | Guardar suas configurações |

O navegador pode descrever `webNavigation` como acesso ao histórico de navegação. O histórico não é lido nem guardado.

## Desenvolvimento

JavaScript puro, sem dependências. Para testar e montar o zip, use o Node.js 22.2 ou mais recente.

```sh
npm test         # regras
npm run build    # dist/ads_close.zip e SHA256SUMS.txt

# comportamento num navegador real, com perfil temporário
BROWSER=/caminho/do/navegador npm run test:browser
```

O teste de navegador precisa de um Chromium que aceite `--load-extension`, como o Brave ou o Chrome for Testing. Para testar à mão, rode `python -m http.server 8000` na raiz e abra `http://localhost:8000/test/pagina-teste.html`.

| Arquivo | Função |
|---|---|
| `src/background.js` | Detecta e fecha as abas |
| `src/rules.js` | Decide o que é anúncio |
| `src/content.js` | Avisa quando você abre um link de propósito |
| `src/popup.*` | Interface |
| `src/psl-data.js` | Lista de sufixos de domínio; atualize com `node tools/update-psl.mjs` |

Uma tag `vX.Y.Z` compila, testa e publica a release pelo GitHub Actions.

## Como contribuir

- **Problemas e ideias:** abra uma [issue](https://github.com/codeIsrael/ads_close/issues). Para uma aba fechada por engano ou que não fechou, informe o navegador, a versão e como reproduzir.
- **Código:** faça um fork, crie uma branch, rode `npm test` e o teste de navegador e abra um pull request explicando a mudança.

## Licença

[MIT](LICENSE), exceto `src/psl-data.js`, gerado a partir da [Public Suffix List](https://publicsuffix.org/) e distribuído sob a [MPL 2.0](https://mozilla.org/MPL/2.0/).
