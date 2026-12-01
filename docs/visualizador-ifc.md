# Visualizador IFC (BIM)

Visualizador 3D de modelos IFC no CheckObra, com o ecossistema da That Open Company.

## Dependências e licenças

Versões fixas (`--save-exact`), conferidas com `npm view <pacote> license` e no `package.json`
instalado em 2026-12-01:

| Pacote                       | Versão  | Licença     | Para quê                                                         |
| ---------------------------- | ------- | ----------- | ---------------------------------------------------------------- |
| `@thatopen/components`       | 3.6.0   | MIT         | mundo 3D, câmera, Fragments, cortes, caixa do modelo             |
| `@thatopen/components-front` | 3.6.1   | MIT         | ferramentas de navegador (reservado para as próximas partes)     |
| `@thatopen/fragments`        | 3.6.1   | MIT         | formato Fragments, worker de leitura e IfcImporter (IFC → .frag) |
| `three`                      | 0.187.0 | MIT         | renderização WebGL                                               |
| `camera-controls`            | 3.1.2   | MIT         | órbita, pan e zoom (toque e mouse)                               |
| `web-ifc`                    | 0.0.81  | **MPL-2.0** | leitura do IFC (WebAssembly), exigido pelos pacotes @thatopen    |
| `tus-js-client`              | 4.3.1   | MIT         | envio retomável para o Supabase Storage                          |
| `@types/three` (dev)         | 0.187.0 | MIT         | tipos do three                                                   |

Dependências trazidas por eles: three-mesh-bvh (MIT), fast-xml-parser (MIT), earcut (ISC), pako
(MIT e Zlib), lru-cache (ISC), flatbuffers (Apache-2.0), xxhash-wasm (MIT), jszip (MIT ou GPL-3.0;
usamos sob a MIT).

**web-ifc é MPL-2.0, não MIT.** A MPL-2.0 é uma licença copyleft fraca, por arquivo: permite uso
comercial em software fechado; obriga a disponibilizar apenas alterações feitas nos próprios
arquivos do web-ifc. O CheckObra usa o pacote sem alterações (o .wasm é copiado como está de
`node_modules/web-ifc`). Se um dia for preciso alterar o web-ifc, essas alterações precisam ser
publicadas sob a MPL-2.0.

Não usamos web-ifc-viewer, web-ifc-three, openbim-components nem o IFC.js antigo (descontinuados e/ou
AGPL).

## Como funciona

- **Envio** (Empreendimento › Modelos BIM › Enviar IFC, só admin/engenheiro): valida `.ifc`, o
  cabeçalho ISO-10303-21, o schema (IFC2X3/IFC4/IFC4X3) e o tamanho; cria a revisão em
  `bim_modelos`; envia o IFC original ao bucket privado `modelos-bim` por upload retomável (TUS,
  pedaços de 6 MB); converte em Fragments num Web Worker (`src/workers/bim-conversor.worker.ts`) no
  navegador de quem enviou; envia o `.frag` e marca "pronto". Se falhar, o erro fica gravado e há
  "Tentar de novo" (baixa o IFC já enviado e converte outra vez).
- **Abrir** (`/bim/$modeloId` ou `/bim?empreendimento=` para todos juntos): baixa sempre o `.frag`
  (URL assinada) e abre com o worker do Fragments. Nada é carregado no SSR: a rota usa `ClientOnly` +
  `lazy`, e three/@thatopen ficam em pedaços separados que só baixam nessa tela.
- **Arquivos servidos pelo próprio site, sem CDN**: o `.wasm` do web-ifc é copiado para
  `public/web-ifc/` antes do dev e do build (`scripts/copiar-web-ifc.mjs`, rodado em `predev` e
  `prebuild`; a pasta fica fora do git). O worker do Fragments entra no build com
  `import workerUrl from "@thatopen/fragments/worker?url"`.
- **Memória**: ao sair da tela, `Visualizador.dispose()` chama `components.dispose()` (modelos, cena,
  renderer e worker). Teste: abrir e fechar 5 vezes o mesmo modelo deixou o heap estável (51 MB → 51 MB
  no modelo de 2,5 MB; 63 MB no de 8,6 MB).

## Limite de tamanho

O bucket não tem limite próprio: vale o limite global de arquivo do projeto Supabase (50 MB no plano
gratuito; no Pro pode ser aumentado em Storage › Settings). O app mostra o limite e recusa arquivos
maiores; se o plano for aumentado, defina `VITE_BIM_LIMITE_MB` na Vercel com o novo valor (em MB).

## Medidas (modelos públicos de teste da That Open)

| Modelo                            | IFC    | .frag  | Converter (navegador) | Abrir (computador) | Abrir (celular emulado, CPU 4×) |
| --------------------------------- | ------ | ------ | --------------------- | ------------------ | ------------------------------- |
| AC20-FZK-Haus (arquitetura, IFC4) | 2,5 MB | 242 KB | 2–9 s                 | 2,9 s              | 4,4 s                           |
| Revit estrutural (IFC4)           | 8,6 MB | 691 KB | 5 s                   | 3,1 s              | 5,5 s                           |

(Chrome headless com WebGL por software; num aparelho com GPU tende a ser mais rápido.)

## Bundle

As telas existentes não cresceram (pedaço inicial: 378,9 KB → 379,6 KB). O visualizador baixa só ao
abrir: motor 3D 2,49 MB (562 KB gzip), worker do Fragments 1,33 MB (248 KB gzip), tela 14 KB; o
conversor 3,97 MB (516 KB gzip) baixa só ao enviar um IFC; `.wasm` 1,7 MB.
