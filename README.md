# Conferência Geo REURB

Site que lê certidões de inteiro teor e memoriais descritivos, confere coordenadas, azimutes, distâncias, curvas e área, e gera desenho, planta e relatório.

| | Formatos |
|---|---|
| Lê | PDF, imagem, Word (.docx), OpenDocument, Excel (.xlsx), CSV e texto; DXF, KML, KMZ, LandXML, GML, GPX, GeoJSON, Shapefile e XML com coordenadas |
| Gera | DXF, planta em PDF e DXF, KML, KMZ, LandXML, Shapefile, GeoJSON, CSV, memorial em Word e relatório |

Não lê DWG, DOC, XLS nem RTF: salve antes como DXF, DOCX ou XLSX. As curvas saem como arco no DXF e no LandXML, e em segmentos curtos nos formatos que não têm arco.

- O acesso é por conta, criada pelo administrador na aba Usuários.
- Os documentos são lidos no próprio navegador. O arquivo e o texto da certidão não são enviados a nenhum servidor. Uma cópia fica no próprio navegador (IndexedDB `geo-reurb-docs`), por usuário, para o documento reabrir com o original, os recortes e as correções; sai seis meses depois do último uso ou em Histórico, em Originais guardados neste aparelho.
- O histórico guarda no servidor (Supabase, em São Paulo), por usuário, só os dados conferidos: nome do arquivo, matrícula, imóvel, lote, quadra, proprietário, endereço, vértices, medidas, confrontantes, sistema, correções e ações. CPF é mascarado. Com isso os arquivos são gerados de novo. Cada usuário vê o próprio histórico; o administrador vê o de todos. O dono arquiva e exclui os próprios documentos (`banco/arquivar.sql`). Cada documento é apagado seis meses depois do último uso pelo dono (rotina diária em `banco/limpeza.sql`).
- A aba Dados do imóvel lê logradouro, lote, quadra, bairro, CEP, proprietário, matrícula e confrontantes de PDF, JPG e PNG (`web/src/lib/imovel.ts`). A leitura segue padrões de redação e roda no navegador, sem serviço externo. Cada campo mostra de onde veio; o que não for achado aparece como "Não identificado". O que o site deduz (posição de um confrontante, último dono de vendas em sequência) aparece só como sugestão. A pessoa marca que conferiu e confirma antes de gerar os arquivos. Sem coordenadas no documento, sai só a ficha em PDF, até que se envie um arquivo com elas.
- O termo de busca limita a leitura: "Alameda das Estrelas" ou "Lote 12, Quadra C" traz só as descrições em que o termo aparece, uma por cartão, com página, lote e quadra, quantas citações ela tem e a confiança do OCR nas letras (não garante o dado). Quando o texto dá a rua para a quadra inteira ("Quadra X, com 5 lotes, localizados entre..."), sai um cartão da quadra. `web/src/lib/ocorrencias.ts` divide o documento em lotes e devolve `metadata` e `ocorrencias`; o formato está em `web/tests/contrato.json` (dados fictícios). A tela fica em `web/src/telas/Imovel.tsx` e `ImovelPecas.tsx`. O termo é obrigatório; ler o documento inteiro fica em Opções de leitura.
- O OCR é um só para Conferir, Em lote e Dados do imóvel (`web/src/lib/leitor.ts`). Cada página é lida duas vezes, com tratamentos diferentes, e uma terceira com limiar adaptativo quando a confiança fica abaixo de 70% (`imagem.ts`); vale a leitura com mais letras seguras, e a busca procura também nas outras. PDF digitalizado que já traz OCR de outro programa é lido de novo, e o texto que veio nele entra na busca. Texto digital não passa por OCR. Páginas lidas ficam no navegador por até sete dias (IndexedDB `geo-reurb-ocr`), para a próxima busca não repetir a leitura e uma leitura cancelada continuar de onde parou. A leitura segue com a aba escondida ou a tela bloqueada, com o andamento no título da aba (`acordado.ts`); se o aparelho suspender, ela pausa e continua na volta.
- Alta precisão nesta página, em Dados do imóvel e em Conferir, compara o original com a imagem tratada, ajusta sensibilidade e contraste e relê a página ou um recorte (`web/src/telas/AltaPrecisao.tsx`).
- Em Dados do imóvel, Localizar no documento acha rua, matrícula, lote, quadra ou nome, abre a página e marca o trecho (`web/src/lib/achar.ts`). Ignora acento, ponto de milhar e abreviação; aceita letra trocada pelo OCR, mas nunca número diferente. Também lista os indicadores que o site acha sozinho (matrículas, registros, ônus, CPF e CNPJ, áreas, valores, datas e outros, em `web/src/lib/indicios.ts`) e copia um trecho ou todos, com o nome e o número do documento.
- Inconsistências não impedem gerar os arquivos: o usuário corrige a tabela ou escolhe Gerar como está. O relatório de inconsistências acompanha os arquivos e sai em Word, Excel e PDF.
- Depois da primeira visita, os arquivos do site ficam guardados no navegador: ele abre mais rápido e também sem internet. O OCR e as grades são guardados no primeiro uso.
- Os mapas (Google Maps e OpenStreetMap) ficam desligados até o usuário escolher um; a escolha fica guardada no aparelho. O Google Maps incorporado não aceita desenho: o site fixa a posição e a aproximação e põe o contorno por cima (`web/src/telas/Mapa.tsx`).
- `dados/enderecos/enderecos.json` traz ruas, localidades e CEPs de Mata de São João, do CNEFE (IBGE, Censo 2022), sem nomes de estabelecimentos nem números de casas.

**Documento de apoio. Não substitui a conferência do responsável técnico nem a ART/RRT/TRT.**

## Dados

- `dados/grades`: grades NTv2 do IBGE (SAD-69 e Córrego Alegre para SIRGAS 2000).
- `dados/zoneamento`: zoneamento da Sede e da Orla, arquivos KMZ da Prefeitura de Mata de São João, Lei 935/2023. O enquadramento em zona é aproximado e deve ser verificado na Prefeitura.
- Limite municipal: malha do IBGE, 2025.

## Montar

Com Node 24 ou mais novo, na pasta `web`: `npm ci --ignore-scripts`, `node scripts/preparar.mjs`, `npx vitest run` e `npx vite build`. O site pronto fica em `web/dist`.

`npm run avaliar` mede a extração contra o gabarito de `web/avaliacao/exemplos.json` (fictício): acertos, erros e campos vazios. Para medir com certidões anonimizadas, guarde os `.json` no mesmo formato fora do repositório e rode `AVALIACAO=/caminho/da/pasta npm run avaliar`. Não mude limiares sem comparar antes e depois.

Não coloque certidões, memoriais reais nem dados pessoais neste repositório.
