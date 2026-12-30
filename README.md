# Ads Close

Extensão para Brave (e outros navegadores Chromium) que fecha sozinha as abas de anúncio abertas pelos sites que você escolher.

## Instalar

1. Abra `brave://extensions`.
2. Ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha esta pasta.
4. Fixe o ícone na barra.

## Usar

1. No site que abre anúncios, clique no ícone e em **Ligar neste site**.
2. Aceite o pedido de permissão, que vale só para aquele site.

Dali em diante, abas abertas por ele para **outro domínio** são fechadas. Continuam abertas:

- links do próprio site;
- links abertos com Ctrl+clique, botão do meio ou menu do botão direito;
- domínios que você marcar em **Permitir** no popup (login com Google, pagamento etc.).

Nada é enviado para fora: a lista de sites fica só no navegador.

## Limites

- A aba pode piscar antes de fechar.
- Links externos comuns com `target="_blank"` também são fechados. Use Ctrl+clique.
- Não trata anúncio que redireciona a própria aba.
- Ctrl+clique dentro de um iframe de outro site pode ser tratado como anúncio.
- Não remove o aviso de "desligue o bloqueador".

## Testar

- Regras: `npm test`
- No navegador: rode `python -m http.server 8000` nesta pasta, abra `http://localhost:8000/test/pagina-teste.html` e ligue a extensão.
