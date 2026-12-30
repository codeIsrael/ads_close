// Gera src/psl-data.js a partir da Public Suffix List.
// Uso: node tools/update-psl.mjs [arquivo.dat]   (sem arquivo, baixa a lista oficial)
import { readFile, writeFile } from 'node:fs/promises';
import { domainToASCII } from 'node:url';

const SOURCE = 'https://publicsuffix.org/list/public_suffix_list.dat';

async function download() {
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error(`Download falhou: HTTP ${response.status}`);
  return response.text();
}

const text = process.argv[2] ? await readFile(process.argv[2], 'utf8') : await download();

const rules = text.split('\n').map((line) => line.trim())
  .filter((line) => line && !line.startsWith('//'))
  .map((line) => {
    const [, prefix, name] = line.split(/\s/)[0].match(/^(!|\*\.)?(.+)$/);
    const ascii = domainToASCII(name);
    if (!/^[a-z0-9.-]+$/.test(ascii)) throw new Error(`Regra inesperada: ${line}`);
    return (prefix ?? '') + ascii;
  });
if (rules.length < 5000) throw new Error(`Lista incompleta: ${rules.length} regras`);

const version = text.match(/^\/\/ VERSION: (.+)$/m)?.[1] ?? 'desconhecida';
await writeFile(new URL('../src/psl-data.js', import.meta.url), `// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
//
// Gerado por tools/update-psl.mjs. Não edite à mão.
// Fonte: ${SOURCE}
// Versão: ${version}
export const PSL_RULES = \`
${rules.join('\n')}
\`;
`);
console.log(`${rules.length} regras, versão ${version}`);
