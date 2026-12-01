# Calibração — implementação e evidências VPOP — 01/12/2026

A [revisão posterior](./calibration-vpop-review-2026-12-01.md) identificou e corrigiu lacunas na limitação do ponteiro, em referências subpixel e nos guards de atividade/sessão. Consultar esse registro junto com as etapas e evidências abaixo.

## Etapa 0 — estado e contrato conferidos

- **Antes:** branch `feat/paper-measurements-autosave`, com extensa migração local de Paper, câmera, gestos, histórico e writer. Arquivos modificados e não rastreados pertencentes a outros trabalhos foram preservados. Não existe `.codegraph/` na raiz; não foi criado índice.
- **Depois:** fluxo ativo rastreado: `CaseImageWorkspace` → `useImageCalibration` → `calibration-editor` → `requestCalibrationSave` → writer/BFF. Desenho: `CaseImageViewer` → `useMarkerToolController` → `PaperMarkerScene`. Snapshot dos arquivos antes desta tarefa em `tmp/calibration-vpop-20261201/baseline/` e hashes em `baseline-manifest.json`.
- **Referência seguida:** fontes abaixo; consultados também `viewer-navigation-gestures-implementation-plan.md`, `calibration-contract-2026-10-23.md` e `calibration-acceptance-2026-10-26.md`. As etapas de navegação já entregues não foram tratadas como pendentes.
- **Adaptação necessária:** persistência oficial permanece no backend; cenas e rascunhos no frontend. O handoff atual abre distância e pode criar um rascunho `untouched`; abrir ferramenta, criar rascunho e persistir objeto são operações distintas.
- **Validação:** baseline reproduzido: 22 testes, 21 passam, falha `valid remote circles may cross the image border and still move without changing radius or moving off-matrix`. Nenhuma implementação alterada nesta etapa.
- **Backend:** OpenAPI público consultado em 01/12/2026: versão `0.9.0`, branch `master`, commit `407339c1de073f4ea3cef2e68bcfd7ba0facc291`. SHA-256 do download: `b5a412e364fedcee272b078c18f83030dae04666576c317ced62741be10214c5`. `PlanPoint`, `PlanReferenceLineCalibration`, `PlanReferenceCircleCalibration` e `PlanCalibrationResult` são iguais aos locais. Snapshot em `tmp/calibration-vpop-20261201/openapi.json`. `/health` retorna 404; isso não foi interpretado como falha do contrato. Não houve escrita clínica remota.

### Fontes e localização

Fonte A: `Texto colado.txt (anexo local identificado pelo SHA-256 abaixo)`.
SHA-256: `7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`.
Código minificado na linha física 133. Offsets abaixo são base zero, caractere JavaScript / byte UTF-8.

O objeto retornado associa explicitamente os nomes: `startCalibration:p` em 1173503 / 1180354, `setScaling:W` em 1173666 / 1180517 e `manualLineComplete:ee` em 1173694 / 1180545. `lineLengthMM` entra como `$.current || sceneData.lineLengthMM || 100` em 1169223 / 1176074. A confirmação armazena o tamanho informado com `$.current=ne` e `Ye({lineLengthMM:ne})` em 1170466 / 1177317. O fallback de 100 da referência não foi adotado como tamanho presumido de acessório.

| Comportamento | Evidência da referência | Implementação encontrada | Ajuste necessário / classificação |
| --- | --- | --- | --- |
| Linha de calibração | A, `MeasuringLine` em 932905 / 939608; `lineLengthPx` em 937189 / 943892: `lineLengthPx=()=>A(this,Hr)[0].position.getDistance(A(this,Hr)[1].position)` | `calibration-editor.ts`, `paper-marker-scene.ts`: distância entre pontas na matriz original | Já equivalente geometricamente; **comprovado**. |
| Círculo por diâmetro | A, `MeasuringLine` possui `showRadius`, `getCircumference`, `moveCircle`; fluxo de calibração cria `MeasuringLine`, sem prova de marcador circular próprio nesse fluxo | `circleDiameter`, `circleFromDiameter`; persistência centro/borda em `REFERENCE_CIRCLE` | **Adaptação ao contrato:** círculo gráfico derivado do diâmetro; não atribuir calibração circular nativa à referência. |
| Alças e precisão | A, `const sW=20,aW=100` em 721571 / 728256; helper `Ci` usa defaults e divide por zoom; clique sem arraste alterna maximização | `measurement-marker-style.ts`, `PaperMarkerScene`, `ViewerToolGesture` já usam raios 20/100 e traço 2 | Já equivalente nas dimensões; tolerância da linha independente corrigida para 20 CSS px na calibração avulsa. |
| Iniciar referência temporária | A, callback em 1166538 / 1173389; `const Ce=Fe.MeasuringLine({id:"CalibrationLine"})` em 1166911 / 1173762; `hideMeasurement`, `disableDeselect`, inclusão e seleção | Inicialização local em `use-image-calibration.ts`, orientação e editor no workspace | **Comprovado:** referência temporária; **adaptação:** orientação local e confirmação explícita pelo writer. |
| Confirmar e remover | A, `manualLineComplete` em 1170233 / 1177084; chamada em 1170894 / 1177745: `W({raster:we,lineLength:ve.lineLengthPx()/we.scaling.x,reset:!0})`; resolve e remove referência | Writer valida ACK, limpa apenas rascunho correspondente; workspace oculta referência e abre distância | Preservar ACK oficial e uma operação clínica. Não transformar referência em objeto. |
| Cancelar | A, callback em 1173120 / 1179971: remove `CalibrationLine`, limpa calibração/seleção e restaura controles | `discard` limpa intenção local; bloqueia descarte de resultado incerto | **Comprovado:** remoção temporária; **adaptação:** recuperação de rede/CAS. |
| Escala e enquadramento | A, `setScaling` em 1169071 / 1175922; conclusão passa `reset:true`, reseta view e chama `raster.fitBounds(view.bounds)` antes de ajustar escala | Câmera existente, medidas em pixels originais, `distanceLengthPreview` usa fator oficial | Adicionar somente enquadramento visual na conclusão; não resetar plano nem compensar `mm_per_pixel` novamente. |

Fonte B: `import {g as Ye} from .dicom.ts-ChX.txt (bundle local de referencia)`.
SHA-256: `dc82ed4552458c67df2ec10a762d88c2c5976fcd46f1dec0c32a98b3447f3cae`.
Importa `./dicom.ts-ChXR9KQK.js` e contém Hammer. O arquivo fornecido não contém `MeasuringLine`, calibração, `mmPerPixel`, raster ou `fitBounds`; não comprova comportamento de PixelSpacing do módulo importado.

### Invariante matemática preservada

```text
D_original = hypot(dx_normalizado × largura_original, dy_normalizado × altura_original)
D_círculo = 2 × distância_original(centro, borda)
k_original = tamanho_conhecido_mm / D_original
medida_mm = distância_original_px × k_original
```

A referência divide o comprimento na cena por `raster.scaling.x`, e `setScaling` adapta o fator à escala após `fitBounds`. Nosso fator oficial já usa pixels originais. Não se deve copiar essa compensação para o fator oficial nem usar dimensões da prévia no cálculo físico. `.toFixed(1)` na referência pertence à apresentação da medida, não à geometria ou ao payload.

### Limites das afirmações

Comprovados: dois pontos, distância entre pontas, referência temporária, remoção, compensação raster e enquadramento na conclusão. Adaptações: `REFERENCE_CIRCLE`, limites inclusivos de centro/borda, writer com CAS/recuperação, confirmação explícita e handoff de ferramentas. Ainda não comprovados pelo material fornecido: fluxo nativo de calibração circular, tolerância específica da calibração e comportamento DICOM do arquivo importado. Aceite visual, dispositivos e round-trip autenticado permanecem separados da validação técnica.

## Etapa 1 — coordenadas consolidadas por verificação

- **Antes:** `useViewerCamera.input` já aplica a inversa; `viewerCameraInput` produz retângulo virtual sem rotação; `mapClientPointToImage` retorna pixels originais. `image-point-space` é o único par de conversões original/normalizado. O modo remoto usa `edgeInset=0`.
- **Depois:** mantidos esses módulos e acrescentada regressão integrada cobrindo linha/círculo, imagem horizontal/vertical, bordas inclusivas e subpixels, duas resoluções da prévia, pan, zoom, rotação e espelhamento. Não foi acrescentada camada de encaminhamento nem compensação de escala.
- **Referência seguida:** distância entre pontas de `MeasuringLine`; separação entre comprimento de cena e tamanho nativo do raster, conforme tabela.
- **Adaptação necessária:** a cena local já usa pixels originais; portanto não divide o fator oficial por `raster.scaling.x`. Conversão linha/círculo preserva diâmetro quando representável; círculo cujo ponto oposto é externo exige reposicionamento como linha.
- **Validação:** três testes selecionados aprovados (`camera inverse`, `source edges`, `line and circle share`). A falha circular do baseline fica para a Etapa 3.
- **Backend:** nenhuma mudança necessária; payload continua normalizado por largura/altura completas, sem arredondamento nem resultados calculados pelo cliente.

## Etapa 2 — cena e interação compartilhadas

- **Antes:** Paper já retinha linha, círculo e alças; calibração atualizava a prévia React a cada movimento, enquanto distância usava `LocalMarkerScene` e um frame pendente.
- **Depois:** calibração reutiliza o mesmo caminho local/por frame de distância. Não foram criados canvas, recognizer ou handlers concorrentes. Soltura cancela o frame pendente e aplica a coordenada final uma vez. Regressão verifica identidade do projeto, linha e círculo durante o movimento, ausência de render React por evento e precisão subpixel no ponto final. O teste existente de gestos sucessivos passa a esperar a última geometria local, como já fazia para distância.
- **Referência seguida:** A, linha 133, `MeasuringLine`: linha com `strokeWidth:2/a` em 943444 / 950147; círculo `radiusCircle` com `strokeWidth:1/zoom` em 934619 / 941322. Em 941999 / 948702: `showRadius==="diameter"` divide o comprimento por dois e posiciona o círculo em `this.line.bounds.center`. `moveCircle` atualiza um endpoint e a linha, seguido de `updateChildPositions` (935966 / 942669). Arraste do corpo move o grupo por `delta` (943568 / 950271).
- **Adaptação necessária:** a apresentação circular usa esse comportamento de diâmetro, mas continua sendo `REFERENCE_CIRCLE` no contrato. Cores/traço circular seguem os tokens locais. A tolerância da linha na referência é `Em(this.parent)?5/u:20/u` (944515 / 951218); não confundir com raio visual ou precisão. A seleção clínica do editor local permanece explícita. Não se reproduz remoção de ferramentas por movimento `>70` encontrada no `onMouseUp` da referência: deslocar a calibração não é excluir uma operação clínica.
- **Validação:** 13 testes direcionados aprovados: objetos retidos, frame/soltura rápida, alças, precisão, offsets, corpo e renovação de prévia. Execução usa `--experimental-transform-types`: strip-only falha antes dos testes por parameter properties preexistentes em `PaperMeasurementGeometry`. Na rodada ampla, uma expectativa antiga buscava percentual na toolbar que já não o apresenta; será ajustada na Etapa 6.
- **Backend:** nenhuma mudança necessária; arraste só modifica geometria local/rascunho, sem gravação.

Complemento da Etapa 2: `Ci` define defaults 20/100 (723033 / 729718), raio `(maximised?max:min)/zoom` e traço `2/zoom` (722760 / 729445). Clique sem `hasDragged` alterna o tamanho (721837 / 728522); arraste soma `delta`, mantendo o offset de captura (722341 / 729026). O fill é `Yt.selectedColorExtraLight` (723161 / 729846), sem alfa numérico nesse trecho; nosso alfa 0,02 é adaptação visual local, não constante atribuída à referência. `Em` detecta pai com `highlightTool` e `updateChildPositions` (932520 / 939223): a linha de calibração avulsa usa o ramo de 20/zoom; o ramo 5/zoom é contextual ao pai. `PaperMarkerScene` agora recebe a distinção de calibração e aplica 20/zoom somente nela. Nove testes da cena aprovados, incluindo regressão de tolerância separada dos raios 20/100. Não se adotou o prazo de seleção 150 ms (`qde`, 932830 / 939533) como limiar de confirmação clínica.

## Etapa 3 — círculos nas bordas corrigidos

- **Antes:** `moveCircleMarker` convertia para linha e restringia o diâmetro inteiro; círculo válido saltava ao iniciar movimento ou ficava imóvel quando o diâmetro excedia a matriz. A captura de precisão também cortava a ponta externa antes de reconstruir o círculo. Converter círculo externo para linha apagava a geometria e oferecia referência padrão de outro tamanho.
- **Depois:** círculos com `edge` transladam centro/borda pelo mesmo delta, limitado por `[-min(center,edge), dimensão-max(center,edge)]` em cada eixo. Raio e orientação são preservados. Redimensionar `start` limita o centro e conserva `edge`; `start` pode ser externo. Redimensionar `end` limita centro e borda. Offset de captura circular é aplicado antes dessas restrições, sem clamp intermediário de linha. Teclado reutiliza a mesma translação. Conversão não representável mantém círculo, geometria e valor físico, e orienta reposicionar pelo corpo antes de tentar Linha novamente, em português/inglês.
- **Referência seguida:** translação por delta e ajuste de uma extremidade conservando a outra; círculo derivado do diâmetro. O tratamento de bordas não é atribuído ao VPOP.
- **Adaptação necessária:** restrições são as de `REFERENCE_CIRCLE` (centro/borda inclusivos), não circunferência inscrita ou duas pontas de linha. Marcadores legados sem `edge` conservam sua convenção anterior. Uma linha continua exigindo as duas pontas válidas.
- **Validação:** 34 testes de contrato/editor/cena aprovados; a falha original passou. Regressões novas cobrem zero delta sem salto, subpixels, limites dos dois eixos, diâmetro maior que largura/altura, teclado, ponta externa em precisão e conversão sem perder geometria. Teste adicional real de Paper confirma corpo movível com alça oposta externa.
- **Backend:** nenhuma mudança; regras implementam o schema circular publicado, sem novo campo de payload. `linePlacementRequired` é somente estado explicativo do editor.

## Etapa 4 — confirmação e conclusão

- **Antes:** confirmação explícita e writer compartilhado já protegiam rascunho, CAS e incerteza. Handoff já criava distância `untouched` em memória, sem promover a referência a objeto. Faltava enquadramento após ACK; a checagem de sessão abrangia apenas parte dos efeitos visuais de uma resposta tardia.
- **Depois:** mantidos confirmação, cancelamento e recuperação. A resposta do workspace precisa pertencer à imagem/contexto e à entrada de calibração atual antes de fechar editor, notificar ou abrir ferramenta. ACK válido emite uma solicitação de enquadramento consumível uma vez, incluindo remount do viewer. A câmera executa `fit`, interrompe gestos e centraliza os limites projetados da imagem. Não recria a cena, não limpa histórico/plano e não grava estado visual automaticamente.
- **Referência seguida:** `manualLineComplete` → `setScaling(reset:true)` → `raster.fitBounds(view.bounds)` → remoção de `CalibrationLine`, conforme offsets da Etapa 0.
- **Adaptação necessária:** `fit` conserva espelhamento/rotação atuais e enquadra os limites girados com o inset de 24 CSS px da câmera local; não copia reset da matriz Paper nem a compensação de escala. Referência temporária circular é ocultada; distância pode abrir com seu próprio rascunho intocado, sem `initialDistance`/`distanceId` no comando de calibração. A indicação de reposicionamento não apaga a calibração salva.
- **Validação:** 18 testes de câmera aprovados, incluindo fit de imagens horizontais/verticais giradas/refletidas. Sete cenários distintos de workspace aprovados ao longo das rodadas: confirmação após ACK, rascunho intocado sem PATCH/objeto, confirmação após desmontagem, incerteza com GET sem repetir PUT, conflito, lock imediato, isolamento de outra imagem e atualização de valores oficiais (o primeiro cenário cobre também rascunho/handoff). Dezesseis testes da API aprovados. Rodada BFF passou 27 cenários atuais; sete testes antigos ainda exigem comando combinado com criação/atualização incidental de LINE, já removido no estado recebido. Revisão desses testes fica para a Etapa 6.
- **Backend:** nenhuma alteração. BFF/writer de produção preservados. O objeto Git do commit anunciado não existe na cópia irmã local; não se afirma execução de sua implementação a partir desse checkout. O OpenAPI publicado e as fixtures geométricas existentes foram verificados separadamente.

## Etapa 5 — tamanho físico e recalibração

- **Antes:** conversão decimal mm/cm já preservava precisão; régua de 5 mm arredondava somente a posição visual do thumb. `distanceLengthPreview` e `PaperMeasurementGeometry` já usavam dimensões originais e fator oficial.
- **Depois:** implementação preservada após comprovação. Regressões exercitam o componente real de tamanho: `2,55 cm` → `25.5 mm`, valor personalizado `25,5123456789012`, troca de unidade e fechar/reabrir entrada sem reescrever o valor pela régua.
- **Referência seguida:** `MeasuringLine.lineLengthPx` ignora o tamanho das alças. `.toFixed(1)` na exibição não reduz a precisão dos resultados persistidos.
- **Adaptação necessária:** diâmetro conhecido continua sendo informado pelo usuário, sem valor de acessório presumido. Paper mede na matriz original; não se aplica compensação de raster ao fator oficial. Apresentação atual de medidas tem uma casa decimal, enquanto os dados oficiais conservam todas as casas.
- **Validação:** dois testes novos aprovados (controle real de unidade/valor e métrica real de Paper). Caso mínimo: fator oficial de entrada `0,255 mm/px`, referência original de 100 px/25,5 mm, linha de 400 px → 102 mm, sob três escalas Paper e alças normal/maximizada. Recalibração do workspace exibe o valor oficial sintético `77.1234567` retornado no ACK, preservado no cache, sem outro comando clínico; a prévia local não o substitui.
- **Backend:** nenhuma alteração; o caso numérico valida o consumo do resultado oficial e sua equivalência matemática, não uma gravação remota autenticada.

## Etapa 6 — regressões e handoff técnico

- **Antes:** baseline 21/22; testes antigos ainda afirmavam que confirmar calibração criava/atualizava LINE, consultavam SVG removido pela migração ou aguardavam carregamento de `<img>` em vez de raster pronto.
- **Depois:** regressões pertinentes usam Paper real no harness existente, aguardam controles disponíveis e verificam o contrato de calibração isolado. Os testes de comando combinado foram substituídos por preservação de objetos, rejeição de `initialDistance`/`distanceId`, círculo externo válido sem LINE incidental, ACK oficial válido e recuperação somente por GET. O teste de unidade mantém precisão integral; expectativas de apresentação respeitam a casa decimal já implementada. Foi removida a expectativa antiga de percentual numa toolbar que não o exibe.
- **Referência seguida:** dimensões 20/100/2, tolerância da linha avulsa 20/zoom, geometria de diâmetro, soma de delta mantendo captura e ciclo temporário comprovados nos trechos acima. Revisão independente encontrou um caminho antigo sem offset ao capturar o contorno do círculo: agora o arraste conserva o offset da ponta escolhida, e clique no arco não maximiza uma alça que não foi clicada.
- **Adaptação necessária:** arraste pelo arco é uma interação local já existente, mantida com continuidade; não há prova de que esse caminho integre calibração circular no VPOP. A precisão é alternada somente ao clicar uma alça explícita. Nenhuma interação ou cálculo circular do backend foi inferido do Hammer. Erros inesperados e ACKs antigos usam o mesmo guard de imagem/contexto/entrada para não notificar ou navegar outra sessão.
- **Validação:** **225 testes distintos aprovados**, sem somar repetições: 210 em dez arquivos de contrato, API/BFF, editor, distância, Paper, câmera, apresentação e raster; 14 cenários de workspace; mais uma regressão de ACK pertencente a entrada anterior do painel. Essa última confirma que mudar de painel durante o PUT não reenquadra a câmera, não reabre Ferramentas e não cria distância após a resposta. TypeScript do app aprovado. ESLint dos 12 arquivos TS/TSX e seis arquivos de teste alterados aprovado usando o parser TypeScript já instalado, sem instalação nem mudança de configuração do projeto. JSON pt-BR/en válido; `git diff --check` sem erros de whitespace.
- **Backend:** nenhuma alteração em produção, schemas, API client ou writer nesta tarefa. A necessidade de mudança no backend não foi identificada. Revisão pública de contrato limitada ao OpenAPI; testes HTTP/BFF usam dados sintéticos e não equivalem a aceite remoto autenticado.

### Logs e reprodução

Em `tmp/calibration-vpop-20261201/`:

| Artefato | Resultado |
| --- | --- |
| `regressions-final.log` | 210/210, dez arquivos completos, `--test-concurrency=1` |
| `workspace-final.log` | 14/14 cenários selecionados de calibração/workspace |
| `workspace-stale-entry.log` | 1/1 regressão adicional de sessão antiga |
| `workspace-completion-final.log` | Rechecagem dos dois cenários de conclusão após unificar o guard de erro; não acrescentar à contagem distinta |
| `typescript-final.log` | `tsc --noEmit`, saída vazia / exit 0 |
| `eslint-with-parser.log`, `eslint-workspace-final.log` | Regras do repositório com parser TypeScript instalado, saída vazia / exit 0 |
| `eslint-final.log` | Tentativa padrão: falha de parsing porque o `eslint.config.mjs` recebido não configura parser TypeScript |
| `openapi.json`, `baseline-manifest.json`, `final-manifest.json` | Contrato consultado e hashes dos arquivos |

Os testes usam Node 24 com `--experimental-transform-types` por causa das parameter properties já existentes. A execução padrão strip-only não carrega todos os módulos Paper. A configuração padrão de ESLint também precisa de manutenção separada para analisar TypeScript; a verificação suplementar foi executada por `lint-with-parser.mjs`, reaproveitando as regras locais. Não foram instaladas dependências. Alguns cenários antigos do harness emitem avisos de `act`; eles não são apresentados como aceite visual. A suíte completa de todo o repositório não foi homologada nesta tarefa.

### Aceites que permanecem com o usuário

- [ ] Comparar linha, alças e precisão com a referência disponível em imagem horizontal e vertical.
- [ ] Arrastar círculo parcial e círculo com diâmetro maior que uma dimensão; confirmar ausência de salto e tamanho constante até o limite de centro/borda.
- [ ] Arrastar alças em precisão e contorno; testar corpo com uma alça fora da área visível e soltura rápida em dispositivos reais.
- [ ] Tentar Linha quando a ponta oposta é externa: círculo deve permanecer com o mesmo diâmetro e mostrar orientação de reposicionamento.
- [ ] Conferir `2,55 cm`/`25,5 mm`, valor personalizado, cancelar/reabrir e enquadramento após confirmação.
- [ ] Executar round-trip autenticado com imagens sintéticas: confirmação, recalibração, conflito e resposta perdida; comparar escala e medidas oficiais retornadas, sem objetos adicionais.

Esses aceites são separados das pendências já documentadas de persistência visual/histórico e qualidade/enquadramento do JPG no plano de navegação. Nenhuma dessas pendências foi declarada homologada por esta entrega.

**Etapas 0–6 concluídas tecnicamente. Aceite visual, dispositivos e integração remota autenticada pendentes.**
