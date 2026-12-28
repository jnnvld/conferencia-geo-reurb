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
- A aba Dados do imóvel lê logradouro, lote, quadra, bairro, CEP, proprietário, matrícula e confrontantes de PDF, JPG e PNG (`web/src/lib/imovel.ts`). A leitura segue padrões de redação e roda no navegador, sem serviço externo. Cada campo mostra de onde veio; o que não for achado aparece como "Não identificado". A pessoa revisa e confirma antes de gerar os arquivos. Sem coordenadas no documento, sai só a ficha em PDF, até que se envie um arquivo com elas.
- O termo de busca limita a leitura: "Alameda das Estrelas" ou "Lote 12, Quadra C" traz só as descrições em que o termo aparece, uma por cartão, com página, lote e quadra e a confiança do OCR nas letras (não garante o dado). `web/src/lib/ocorrencias.ts` divide o documento em lotes e devolve `metadata` e `ocorrencias`; o formato está em `web/tests/contrato.json` (dados fictícios). A tela fica em `web/src/telas/Imovel.tsx` e `ImovelPecas.tsx`. Sem termo, o documento é lido por inteiro.
- Na mesma aba, Localizar no documento acha rua, matrícula, lote, quadra ou nome, abre a página e marca o trecho (`web/src/lib/achar.ts`). Ignora acento, ponto de milhar e abreviação; aceita letra trocada pelo OCR, mas nunca número diferente. Também lista os indicadores que o site acha sozinho (matrículas, registros, ônus, CPF e CNPJ, áreas, valores, datas e outros, em `web/src/lib/indicios.ts`) e copia um trecho ou todos, com o nome e o número do documento.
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

Não coloque certidões, memoriais reais nem dados pessoais neste repositório.
