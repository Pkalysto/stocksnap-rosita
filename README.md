# StockSnap Rosita

Demo mobile-first para a Sapataria Rosita: transformar fotos/listas de produtos numa tabela editável de stock.

## O que já faz

- Interface profissional e responsiva, com navegação lateral, indicadores do lote e fluxo visual em quatro etapas.
- Upload/captura de foto pelo browser do telemóvel.
- OCR real no browser com Tesseract.js (`por+eng`), sem backend.
- Caixa de texto OCR editável para corrigir antes de gerar tabela.
- Cenários demo baseados nas imagens Rosita:
  - malas/acessórios;
  - blusas de verão;
  - caixa Beppi/sandálias;
  - texto OCR/lista manual.
- Tabela editável com referência, designação, categoria, marca, modelo, tamanho, cor, quantidade e preço.
- Criação manual, remoção e duplicação de variantes diretamente na tabela.
- Confirmação de entrada de stock com resumo do lote.
- Persistência local versionada de rascunhos, catálogo e movimentos; um rascunho vazio continua vazio após recarregar.
- Histórico de entradas de stock com produtos, unidades, data e valor.
- Exportação CSV genérica.
- Exportação Excel `.xlsx` real com folhas `Produtos` e `Movimentos`.
- Exportação configurável **Sage Loja / Retail — Artigos** em CSV UTF-8:
  - `ItemID`, descrição, descrição curta, família sugerida, marca, tamanho, cor, quantidade, PVP com IVA, linha de preço e observações;
  - referências duplicadas são consolidadas;
  - PVP1 e separador decimal configuráveis;
  - trata-se de um ficheiro de preparação/mapeamento, não de uma importação universal.
- Exportação **rosita.pt / Weasy Gold** em Excel `.xlsx` real:
  - folha `Produtos` para o produto-base/modelo;
  - folha `Variacoes` com SKU, `Tamanho PT/EU`, cor, stock, PVP e quatro nomes de imagem;
  - linhas com o mesmo modelo são agrupadas, mantendo cada combinação tamanho × cor separada;
  - estado inicial `Rascunho` por omissão e categoria/formato de imagem configuráveis.
- Demonstração em **Definições → Integração Weasy**:
  - orientação para descarregar o ficheiro-base no backoffice;
  - área de upload `.xlsx` e modelo fictício para apresentação;
  - pré-visualização do mapeamento StockSnap → Weasy;
  - nesta fase o upload é ilustrativo: não interpreta nem guarda ainda a estrutura interna do Excel.
- Parser testado para linhas do estilo `Desportivo 40 FIT-INS BEPPI AZUL 2221540-40` e listas tipo `10 pijamas a 12,50`.

## Como correr

```bash
npm install
npm run dev -- --port 5174
```

Abrir: http://127.0.0.1:5174/

## Verificação

```bash
npm test
npm run build
```

## Publicar no GitHub Pages

O projecto inclui `.github/workflows/deploy-pages.yml`. Em cada `push` para `main`, o GitHub Actions instala as dependências com `npm ci`, executa os testes, cria o build e só depois publica `dist/`.

1. Criar um repositório GitHub sem adicionar README, `.gitignore` ou licença.
2. Associar este projecto local ao repositório e fazer `push` da branch `main`.
3. No GitHub, abrir **Settings → Pages → Build and deployment** e seleccionar **GitHub Actions**.
4. Aguardar o workflow **Test, build and deploy to GitHub Pages** ficar green.
5. Abrir a URL indicada no job `deploy`, normalmente `https://UTILIZADOR.github.io/NOME-DO-REPOSITORIO/`.

O `base` do Vite é calculado automaticamente a partir de `GITHUB_REPOSITORY`, incluindo o caso especial de um repositório `UTILIZADOR.github.io`. A publicação normal é pública: não devem ser introduzidos no código dados reais, credenciais ou segredos.

O OCR é processado no dispositivo, mas o worker e os idiomas do Tesseract podem precisar de Internet no primeiro carregamento. Para a apresentação, manter a entrada manual como alternativa se a rede estiver indisponível.

Última verificação feita:

- `npm test` → 22 testes passaram em 6 ficheiros.
- `npm run build` → build de produção criado em `dist/` com 1 798 módulos transformados.
- `npm audit --omit=dev` → 0 vulnerabilidades.
- Fluxos validados no browser: gerar tabela, confirmar lote, criar/remover produto, persistência após reload e rascunho vazio sem reintroduzir a demo.
- Exportação Sage Loja validada no browser: nome do ficheiro, MIME UTF-8, cabeçalho e primeira linha.
- Inspeção visual desktop do diálogo Sage Loja concluída sem cortes, overflow ou sobreposição.
- Upload protegido por formato/tamanho, timeout de OCR e aviso quando o browser não permite guardar localmente.
- Layout intermédio corrigido para manter a navegação compacta entre 760 e 1180 px.
- Exportação Weasy validada no browser: nome/MIME, assinatura OOXML `PK`, folhas de produtos/variações e dados de tamanho, cor, stock, PVP e imagens.
- Diálogos Site e Definições Weasy inspecionados em desktop; o mapeamento completo usa scroll interno sem sobrepor o rodapé.

## Sage Loja / Retail

A documentação pública da Sage Portugal confirma uma API de artigos, preços e stock para Sage Retail/GC 2016.10.01 ou superior. A criação de artigos usa `ItemID`, descrições, família, preço com IVA e linha de preço 1. A API requer módulo X/licenciamento Sage Care em determinadas linhas e a entrada de stock é uma operação separada.

Por esse motivo, o botão atual gera um **CSV de preparação e mapeamento**. Antes de usar em produção, deve obter-se em **Ajuda > Sobre** a versão exata instalada e validar o ficheiro com o técnico Sage ou numa empresa de teste.

## rosita.pt / Weasy

O site público foi identificado como uma loja **Weasy**. A documentação oficial confirma a app **Importação Ficheiro Excel**, o download de um ficheiro-base, a correspondência assistida de campos e a importação de produtos com variações.

O botão **Site** gera um Excel Gold estruturado para produtos e variantes. Em **Definições**, a demonstração explica ao cliente o percurso `Apps → Importação Ficheiro Excel → Configurar`, permite selecionar um `.xlsx` ou usar um modelo fictício e mostra o mapeamento esperado. O ficheiro carregado não sai do dispositivo e, nesta fase demo, ainda não é analisado automaticamente.

## Nota importante

Nesta fase o OCR real já corre no browser. Ainda falta a camada de visão/IA para interpretar fotos sem texto legível, por exemplo produto sem etiqueta, cor/material/modelo só pela imagem.

Próximos passos técnicos:

1. obter no Sage Loja o ecrã **Ajuda > Sobre** e uma captura do assistente de importação de artigos;
2. validar o mapeamento CSV numa empresa de teste e, se aplicável, criar um perfil específico para a versão instalada;
3. separar opcionalmente catálogo de artigos e documento de entrada de stock no perfil Sage;
4. obter o ficheiro-base real da conta Weasy Rosita e implementar leitura automática de folhas/cabeçalhos e perfis de mapeamento persistentes;
5. validar a importação Weasy num catálogo de teste, incluindo variantes e imagens;
6. adicionar visão multimodal para fotos de produtos sem texto;
7. substituir `localStorage` por base de dados/API quando a app passar de demonstração local para operação multiutilizador.
