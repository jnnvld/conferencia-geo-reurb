# Conferência Geo REURB

Site que lê certidões de inteiro teor e memoriais descritivos (PDF, imagem ou texto), confere coordenadas, azimutes, distâncias e área, e gera DXF com malha, KML/KMZ, planta em PDF e relatório.

- Os documentos são lidos no próprio navegador e não são enviados a nenhum servidor.
- Nada é exportado antes de o usuário revisar a tabela e confirmar o sistema de coordenadas.
- Depois da primeira visita, os arquivos do site ficam guardados no navegador: ele abre mais rápido e também sem internet. O OCR e as grades são guardados no primeiro uso. Nenhum documento é guardado.
- O mapa de fundo (OpenStreetMap) fica desligado até o usuário ligar.

**Documento de apoio. Não substitui a conferência do responsável técnico nem a ART/RRT/TRT.**

## Dados

- `dados/grades`: grades NTv2 do IBGE (SAD-69 e Córrego Alegre para SIRGAS 2000).
- `dados/zoneamento`: zoneamento da Sede e da Orla, arquivos KMZ da Prefeitura de Mata de São João, Lei 935/2023. O enquadramento em zona é aproximado e deve ser verificado na Prefeitura.
- Limite municipal: malha do IBGE, 2025.

## Montar

Com Node 24 ou mais novo, na pasta `web`: `npm ci --ignore-scripts`, `node scripts/preparar.mjs`, `npx vitest run` e `npx vite build`. O site pronto fica em `web/dist`.

Não coloque certidões, memoriais reais nem dados pessoais neste repositório.
