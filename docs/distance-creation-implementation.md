# Criação de distâncias — implementação

## Estado e limite da execução

Etapas 0–6 do trabalho frontend executadas em 01/12/2026, com autorização individual do usuário. Os mapas e entregas anteriores são históricos; a Etapa 6 consolida o fluxo final e a validação. Cenários com extremos externos continuam **pendentes de integração**; não se declara reprodução completa nesses casos, aceite visual/dispositivos ou integração clínica remota autenticada. O [registro final do backend](./backend-distance-external-points.md) está pronto para o usuário encaminhar à equipe.

- Repositório: `C:\Users\Gabriel\Documents\vetorthoplan_frontend`.
- Branch: `feat/paper-measurements-autosave`.
- HEAD de partida: `1e1880a4328f6b1b15c0fc1fa04e95d77ee5e4ab` (`feat(web): migrate viewer to Paper and consolidate calibration`).
- `git status --short` estava vazio antes do trabalho. Não havia `.codegraph/` na raiz; nenhum índice foi criado. As instruções AGENTS fornecidas pelo usuário foram respeitadas. Não existe `AGENTS.md` físico na raiz; `apps/web/AGENTS.md` contém as instruções locais de Next.js.
- Na Etapa 0, a única alteração foi este documento. Nenhum arquivo de produção, teste, contrato, câmera ou gesto foi modificado naquela etapa. Os acréscimos posteriores estão discriminados na Etapa 1.

Documentos consultados: [navegação e gestos](./viewer-navigation-gestures-implementation-plan.md), registros de implementação e revisão da calibração de 01/12/2026, [plano histórico de Distância](./distance-tool-implementation-plan.md) e [contrato histórico da calibração](./calibration-contract-2026-10-23.md). A sequência abaixo foi reconferida no código, sem promover descrições antigas a comportamento atual.

## Evidências da referência

Fonte principal: `C:\Users\Gabriel\.codex\attachments\19416912-6cbe-45aa-9f67-1f971fc527a3\Texto colado.txt`.

SHA-256 recalculado e igual ao informado: `7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`.

As âncoras abaixo usam linha e coluna físicas, ambas iniciando em 1. São posições no texto UTF-8 decodificado; não são offsets de bytes. Os nomes exportados permitem relacionar callbacks minificados às funções descritas.

| Âncora | Evidência observada |
| --- | --- |
| Linha 133, coluna 448824, `dO=e=>` | `K.project.view.bounds`, seu `center` e `Math.min(t.height,t.width)/6`; dois pontos verticais com esse semicomprimento. Rotação inicial `-K.view.rotation`. |
| Mesmo `dO` | `K.project.getItems({match:u=>u instanceof uc}).at(-1)`. Se existir anterior, usa o ângulo de `point2 - point1` mais 5 graus como rotação da base vertical: direção final anterior +95 graus. Não consulta seleção, centro anterior ou colisões. |
| Mesmo `dO` | Quando o argumento é verdadeiro: `const u=new K.Point(n.x,-95);o=o.add(u),l=l.add(u)`. É translação em coordenadas do projeto, inclusive a soma adicional de `center.x`; não é rotação de -95 graus nem simplesmente `(0,-95)`. |
| Linha 133, coluna 449279, `CQ=(e,t,n)=>` | `MeasuringLine` chama `dO(n)`, cria defaults (`id:Wr()`, pontos, flags), aplica `...r` por último e instancia `new uc(a)`. Dados recebidos podem sobrescrever os defaults. Depois executa `updateChildPositions()` e `showCrossingAngles()`. Isso também identifica `uc` como a classe de medição deste fluxo. |
| Linha 133, coluna 459732; chamada `CQ` na coluna 460998 | O caller `xi` define `Y=["ios","android"].includes(v||"")` e passa `Y` como terceiro argumento da fábrica. Existe outra chamada `CQ` na linha 649, coluna 23273, sem terceiro argumento, usada na paleta de calibração. O deslocamento depende do caller. |
| Linha 572, coluna 7546 (`checkScale`); botão `btnAddMeasuringLine` na coluna 9565 | O callback de “Measure” chama `createTool({toolType:"MeasuringLine",data:{mmPerPixel:a},checkScale:!0})`. |
| Linha 133, `z=g.useCallback(async ne=>` e export `createTool:z` | `checkScale` em ferramentas que não começam com `Annotation` faz `await _()`, atribui o fator retornado aos dados e somente então chama a fábrica e o callback `O`. |
| Linha 133, coluna 469558, `p=g.useCallback(()=>new Promise` | `startCalibration:p` registra `calibrationPromise:{resolve,reject}`, cria `Fe.MeasuringLine({id:"CalibrationLine"})`, oculta o valor, impede deseleção e adiciona/seleciona a ferramenta temporária. O callback `_` devolve a escala existente se não for `undefined`; caso contrário, chama `p()`. Isso é a checagem efetiva observada, não prova de validação clínica completa do fator na referência. |
| Linha 133, coluna 473253, `ee=g.useCallback` | `manualLineComplete:ee` encontra `CalibrationLine`, informa o tamanho conhecido e chama `W({raster:we,lineLength:ve.lineLengthPx()/we.scaling.x,reset:!0})`. Faz redraw, limpa seleção, resolve a Promise, remove a linha e limpa o estado de calibração no `finally`. A continuação do `await` executa depois do callback síncrono, portanto a criação aguardando não precisa reutilizar a referência temporária. |
| Linha 133, coluna 472091, `W=g.useCallback` | No reset, redefine a matriz/centro da view e executa `raster.fitBounds(view.bounds)`, com a compensação de escala própria do raster da referência. |
| Linha 133, callback `O` anterior a `z` | Integra callbacks da ferramenta, marca carregada, seleciona e registra seus dados. Abrir paleta, construir objeto e selecionar são operações separadas. |
| Linha 133, coluna 476140, `Se=g.useCallback` | Cancelamento remove a `CalibrationLine` e limpa estado/seleção. Neste trecho não há chamada explícita a `calibrationPromise.reject`; não atribuir à referência uma garantia de cancelamento da Promise que o código não mostra. Nossa intenção pendente precisará ser invalidada explicitamente. |

Fluxo comprovado: **Measure → verificar escala → aguardar calibração quando necessária → concluir/enquadrar/remover referência temporária → construir medida → selecionar e apresentar controles**. A criação após calibração decorre de um pedido de ferramenta aguardando a escala; não há evidência de uma regra universal para criar uma medida após toda recalibração.

Fonte complementar: `C:\Users\Gabriel\Downloads\import {g as Ye} from .dicom.ts-ChX.txt`. SHA-256 recalculado: `dc82ed4552458c67df2ec10a762d88c2c5976fcd46f1dec0c32a98b3447f3cae`. Identifica Hammer.JS 2.0.7 e importa outro módulo DICOM. Não contém `MeasuringLine`, `CalibrationLine`, `mmPerPixel` ou `fitBounds`; não acrescenta prova de criação de medidas ou de cálculo DICOM.

## Mapa do fluxo ativo local no baseline da Etapa 0

Os caminhos desta seção são relativos a `apps/web/src/features/cases/`.

| Evento / responsabilidade | Caminho atual e efeitos |
| --- | --- |
| Abrir Imagem | Mostra opções/resumo; não significa iniciar calibração. `components/case-image-workspace.tsx:1339` alterna entre painel de edição e `CaseImageOptionsPanel`. |
| Iniciar calibração inicial | “Calibrar” chama `startCalibration()` (`case-image-workspace.tsx:553`). Verifica editores/locks, recupera leitura se necessário, guarda seleção anterior e solicita edição. A introdução inicial usa estado por imagem; sua confirmação chama `calibration.initializeMarker()` somente se não existe calibração salva (`:595`). |
| Ferramentas sem escala disponível | `selectSection("tools")` (`:534`) redireciona para Calibração e chama `startCalibration()` se ainda não estiver editando. Não há objeto explícito de intenção “criar uma medida após a escala” nesse caminho. |
| Recalibração explícita | Usa o mesmo `startCalibration()`; a introdução aparece quando há calibração salva. O editor retoma a referência persistida através de `use-image-calibration.ts`, sem inicializar uma referência nova no lugar dela. |
| Guardar distância anterior | `distanceBeforeCalibration` (`:393`, atribuição em `:586`) guarda ID selecionado + QueryClient/caso/imagem. Serve à retomada/seleção após salvar; não determina a direção de `beginCreate()`. |
| Confirmar calibração | `save()` (`:492`) bloqueia confirmação durante prévia/introdução ou operação duplicada; captura entrada e contexto. Chama `calibration.save.mutateAsync`, que usa `requestCalibrationSave` no writer comum. Não envia uma LINE no comando de calibração. |
| ACK válido de calibração | `save()` verifica montagem, QueryClient/caso/imagem/entrada e ausência de outro rascunho. Fecha edição; se a referência confirmada corresponde à salva e há resultado, emite `calibrationFitRequest` e `calibrationHandoff`. `createFirst` é calculado pela ausência de **qualquer** objeto `LINE`, inclusive oculto. Não distingue a origem inicial ou recalibração explícita. |
| Aplicar enquadramento | `components/case-image-viewer.tsx:993` espera cena/câmera utilizáveis, consome o pedido uma vez, interrompe gestos, faz `dispatch({type:"fit"})` e `consolidate()`. O pedido é filtrado por contexto/entrada no workspace (`:1345`). |
| Handoff da calibração | Efeito `case-image-workspace.tsx:711`: espera fim de edição/mutation/leitura, revisão esperada, ausência de rascunho e permissão de selecionar. Sem LINE, chama `beginCreate(..., handoff.revision)`; com alvo recuperado, seleciona e pode abrir `distance-update`. Abre Medidas → Distância. Não espera um evento de fit aplicado. |
| Abrir Distância | `openDistance()` (`:747`) retoma `distance-create` existente; ou procura alvo por `calibrationDistanceLine(saved, selectedId)` e seleciona/edita sem alterar geometria. Se não há alvo e não existe nenhuma LINE, chama `beginCreate(..., saved.revision)`, também gerando `untouched`. Com linhas ambíguas pode abrir a ferramenta sem criar/selecionar arbitrariamente. |
| Solicitar Nova distância | `newDistance()` (`:792`) normalmente chama `beginCreate()`, agenda autosave, escolhe ferramenta e foco. Se o editor é `distance-create` intocado, aceita a guia, agenda gravação com callback e só depois pede a próxima. |
| Aceitar guia e aguardar próxima | `acceptGuideForNewDistance()` em `hooks/use-image-distance.ts:175` remove `untouched`; exige espaço para duas linhas. O callback de confirmação preenche `nextDistanceAfterGuide`. O efeito `case-image-workspace.tsx:1186` espera revisão/objeto salvos e guards, limpa esse estado e chama `newDistance()` novamente. É um caminho ativo. |
| Criar objeto local | `beginCreate()` em `hooks/use-image-distance.ts:152` valida capacidade/revisão/locks, usa última LINE visível do array do documento, calcula geometria, gera UUID próprio e grava um único rascunho no cache. `afterCalibrationRevision` exige revisão exata e nenhuma LINE salva, e torna o rascunho `untouched`. A criação local já seleciona seu próprio ID. |
| Selecionar objeto existente | `select()` (`use-image-distance.ts:129`) altera seleção e pode limpar editor limpo de outro alvo; não cria LINE. `beginUpdate()` copia pontos do objeto salvo para editor limpo. O efeito `case-image-workspace.tsx:1075` mantém uma seleção editável pronta para arrastar. Abrir controles não equivale a persistir. |
| Interagir / entrar no autosave | Alteração final de geometria chama `distance.changeGeometry()` e `distanceActions.queueAutosave(source)` (`case-image-workspace.tsx:1603`). Mudança real remove `untouched`. Nova criação normal e “posicionar no centro” também agendam autosave; o handoff intocado não agenda uma gravação por si só. |
| Posicionar no centro | `placeDistance()` (`:786`) → `distance.placeLine()` → `centeredDistanceGeometry()` → `changeGeometry()` → autosave. Usa pontos normalizados fixos `(0.5,0.3)–(0.5,0.7)` e não consulta câmera nem linha anterior. |

### Sequência atual após confirmação

```text
Calibrar inicial OU recalibrar explicitamente
  → editor da referência + confirmação explícita
  → writer + resposta oficial validada
  → duas solicitações independentes:
      (a) viewer consome fit quando a cena estiver utilizável
      (b) handoff aguarda observers/locks/revisão
            → nenhuma LINE: cria rascunho untouched com UUID próprio
            → alvo recuperável: seleciona/abre atualização da LINE
            → alvo ambíguo: abre Distância sem escolher arbitrariamente
```

Não há confirmação de `(a)` consumida por `(b)`. Hoje o posicionamento depende só das dimensões originais e não da câmera, então essa lacuna não altera seus pontos. Ao passar a usar bounds efetivos, será necessário aguardar a aplicação do enquadramento antes da captura. O teste existente comprova fit após ACK, não essa futura ordem causal entre fit e cálculo de pontos.

### Geometria, ordem e seleção

- `lib/distance-placement.ts:67` fixa centro na metade da largura/altura originais e comprimento em `heightPx * 0.4`. Usa vertical sem anterior e direção anterior +95 graus inicialmente.
- `fitSegment()` desliza/encurta e limita endpoints à imagem. `placementConflicts()` e os laços de offsets/rotações podem modificar direção e centro para evitar sobreposição. Estão no caminho clínico ativo de criação.
- A linha anterior vem de `document.objects.filter(type === "LINE").filter(visible !== false).at(-1)`, preservando a ordem recebida no documento. A geometria não usa a seleção. `referenceId: selectedId ?? reference?.id` serve à restauração de seleção ao descartar o rascunho, não ao cálculo de direção.
- Após reabrir, a referência atual continua sendo a última LINE visível na ordem do array recebido. Ainda não foi definida a equivalência dessa ordem com a ordem de projeto usada pela referência.
- Não usar a ordem de desenho Paper como ordem de criação: `layoutDistanceOverlay()` move a selecionada para o fim e `PaperDistanceLayer.update()` reaplica essa ordem de filhos a cada atualização. Além disso, nossas linhas são grupos/paths por ID, não instâncias de `MeasuringLine` da referência.
- `PaperMarkerScene.applyCamera()` (`lib/paper-marker-scene.ts:311`) aplica a matriz compartilhada à view Paper e seu tamanho de viewport. A cena usa pixels originais. `useViewerCamera.input()` usa a inversa; `image-point-space.ts` normaliza/desnormaliza sem cortar ou arredondar.
- A política atual não recebe contexto de view nem distinção iOS/Android. A equivalência de `view.bounds`, rotação/reflexão e deslocamento móvel será fechada na Etapa 2; não foi substituída por dimensões CSS ou por offset aproximado nesta etapa.

### Persistência e concorrência que já existem

- `useDistanceSaveActions` reutiliza `useMeasurementAutosave`: sequência local por editor, nenhuma gravação durante gesto, flush normal após sair do quadro com janela de 500 ms; retornar ao quadro cancela o flush. Blur/ocultação e navegação possuem flush específico. Callback de confirmação da guia solicita flush imediato.
- `useImageDistance.canCreate` exige escritor ocioso, nenhuma alteração pendente e leitura estabilizada. Hoje não existe uma fila geral de solicitações de novas medidas durante uma gravação; o callback da guia é um caso especial.
- `lib/image-plan-saving.ts:92` mantém um writer por QueryClient/imagem: comando idêntico em andamento compartilha Promise; comando diferente retorna `OPERATION_BLOCKED`, sem rebase ou replay automáticos. Serializar HTTP não significa enfileirar intenções locais.
- `distance-autosave.ts` permite ajustes locais da mesma linha durante seu próprio autosave. ACK só avança o rascunho para a revisão sucessora esperada e preserva a geometria local mais recente; erro/conflito/incerteza pausam autosave. A proteção atual depende da identidade/tipo/revisão do editor; futuras criações não podem contorná-la.
- Writer mantém recibo/comando capturados, preserva revisão mais nova em cache, exige correspondência do comando no plano confirmado e usa GET para resolver resposta incerta. Conflito preserva rascunho; não repete PUT automaticamente. Recibos de outro owner e rascunhos divergentes bloqueiam gravação.
- Cancelar calibração chama `calibration.discard()` e fecha editor/introdução; recibo incerto ou gravação bloqueiam descarte. Não existe hoje uma intenção explícita de criação aguardando escala para invalidar nesse cancelamento. Handoff e callback da guia têm guards próprios de contexto/entrada; não substituem o ciclo de uma futura intenção.
- `distance-result.ts` só apresenta resultado oficial `CALCULATED`, em mm, com `calibration_id` correspondente. Prévia local é separada. A calibração temporária não é convertida em objeto salvo.

## Caminhos ativos, legados e entregas preservadas

| Elemento | Classificação conferida |
| --- | --- |
| `save`, `startCalibration`, `calibrationHandoff`, `distanceBeforeCalibration`, `openDistance`, `newDistance`, `nextDistanceAfterGuide`, `beginCreate`, `acceptGuideForNewDistance`, `placeDistanceAtReference`, `centeredDistanceGeometry` | Todos ativos no fluxo atual; não são código morto. |
| `calibrationDistanceLine` / `calibrationDistanceGeometry` | Recuperação ativa de alvo: selecionado visível, depois correspondência geométrica única à referência, depois única linha visível. Não há foreign key backend entre calibração e LINE. Não constrói nem sobrescreve objeto nesse caminho. |
| `distanceIntersections` no mesmo arquivo de posicionamento | Fallback usado por ilustração estática (`features/landing/components/hero-rebrand/hero-product-tpa.ts`). Cruzamentos clínicos usam `PaperMeasurementGeometry`. Remover o posicionamento divergente não autoriza remover o helper estático. |
| Criação de LINE junto da gravação de calibração (`initialDistance` / `distanceId`) | Descrição histórica, ausente do comando ativo. O início do plano antigo de Distância ainda descreve esse comportamento e salvamento explícito geral; não deve guiar esta implementação. A revisão de calibração já documenta a retirada e os testes migrados. |
| Bordas de círculos, captura com offset, geometria subpixel, confirmação após fim de prévia e guards de sessão | Ajustes já entregues e presentes na revisão/código. Preservar; não reiniciar a migração da calibração. |
| Cena Paper única, câmera/apresentação, matriz/inversa, recognizers e writer compartilhados | Infraestrutura já existente. Não criar canvas, câmera, controlador de gestos ou canal de gravação paralelos. |

## Validação da Etapa 0

- Conferência estática dos eventos e das referências de uso; hashes dos dois bundles recalculados.
- Node disponível: `v24.18.0`. `pnpm` não está no PATH desta sessão; testes foram invocados diretamente com Node, sem instalação de dependências.
- `distance-draft.test.mjs`: **7/8 aprovados**. Falha preexistente em `:214`: o teste espera a antiga geometria horizontal `(0.4,0.5)–(0.6,0.5)`, mas o código ativo retorna a vertical `(0.5,0.3)–(0.5,0.7)`. Nenhum teste ou implementação foi corrigido nesta etapa de levantamento.
- Recorte de `calibration-workspace.test.mjs`: **11/11 aprovados**. Cobriu fit após ACK, ACK de entrada antiga, cancelamento de recalibração, resultados oficiais após recalibrar, guia local linha/círculo, criação por comando explícito, recuperação por GET, alvo ambíguo e capacidade. Alguns cenários emitiram avisos React de atualização fora de `act`; o processo terminou com exit 0.
- Total deste baseline: **18/19 aprovados**, com a falha preexistente descrita acima. Não se trata da suíte completa nem de cobertura das regras ainda não implementadas.
- Não foram executados TypeScript/lint de código de produção nesta etapa exclusivamente documental; permanecem requeridos nas etapas com implementação. Não houve chamada clínica remota nem comprovação de integração autenticada, rasterização visual ou dispositivos.

Comandos executados a partir de `apps/web`:

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-draft.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='calibration completion fits|older panel entry|calibrated Image opens|saved distances use the recalibration|calibration (line|circle) opens a local untouched|line calibration handoff leaves|line calibration handoff opens an untouched|calibration handoff preserves ambiguous|line calibration handoff saves calibration|line calibration handoff does not choose' test/calibration-workspace.test.mjs
```

## Entrega da Etapa 0

- **Antes:** coexistiam código novo de calibração/câmera e documentação histórica de criação incidental. Os conceitos de abrir ferramenta, criar rascunho, selecionar e confirmar calibração estavam distribuídos.
- **Depois:** sequência ativa, pontos de integração, caminhos antigos e divergências geométricas registrados acima. O comportamento do produto permanece igual ao HEAD de partida.
- **Referência seguida:** `dO`, `CQ.MeasuringLine` e sequência assíncrona `Measure/checkScale/startCalibration/manualLineComplete`, conferidos diretamente no bundle com hash validado.
- **Adaptação ao projeto:** apenas mapeamento nesta etapa. Mantidos backend oficial, geometria original, cena/câmera e writer/CAS existentes. Não foi adotado o protocolo de persistência da referência nem alterado contrato local.
- **Validação:** leitura de código, busca de callers, hashes e baseline direcionado. A falha preexistente de teste permanece identificada; aceite visual será feito pelo usuário.
- **Backend:** nenhuma alteração executada ou solicitada nesta etapa. `PlanPointSchema` local limita coordenadas a `[0,1]`; o contrato publicado ainda precisa ser reconferido na Etapa 1 antes de decidir a geometria externa. O documento histórico de contrato não foi tratado como verificação remota atual.

A Etapa 1 foi autorizada pelo usuário após esta entrega. Sua execução está registrada a seguir; as etapas 2–6 permanecem pendentes de autorização.

## Etapa 1 — geometria fora da imagem

### Contrato atual reconferido

Consulta pública por GET ao [Swagger](https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/docs) e ao [OpenAPI indicado por ele](https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/openapi.json), ambos HTTP 200. Manifesto verificado em `2026-12-01T15:55:31.445809+00:00`, em [distance-creation-boundary-evidence-2026-12-01.json](./testing/distance-creation-boundary-evidence-2026-12-01.json).

- OpenAPI `3.1.0`, API `0.9.0`, 83.711 bytes.
- SHA-256 `b5a412e364fedcee272b078c18f83030dae04666576c317ced62741be10214c5`.
- Download idêntico byte a byte ao canônico `docs/openapi/clinical-api.openapi.json` e ao snapshot publicado de 30/11/2026. Nenhum deles foi alterado ou regenerado.
- Metadados anunciados: branch `master`, revisão `407339c1de073f4ea3cef2e68bcfd7ba0facc291`. Não foram tratados como prova do binário efetivamente executado.
- `PlanLine.start/end` continuam referenciando `PlanPoint`, com `minimum: 0` e `maximum: 1` em ambos os eixos. A leitura e o PUT usam `PlanDocument`, sem um tipo alternativo de LINE externa.

O acesso pela ferramenta web não abriu a URL; o download direto exigiu acesso de rede fora do sandbox. A consulta que produziu a evidência foi feita com `Invoke-WebRequest -UseBasicParsing`, sem credenciais e somente GET. A cópia bruta de trabalho foi mantida em diretório temporário; o arquivo canônico já contém os mesmos bytes e é a evidência durável vinculada pelo manifesto. Não houve escrita clínica ou envio de um payload externo para testar rejeição no servidor.

### Cena, editor e persistência são fronteiras diferentes

| Camada | O que o código admite hoje | Decisão para as próximas etapas |
| --- | --- | --- |
| Geometria inicial / cena | Pontos em pixels originais; conversão normalizado ↔ original não corta nem arredonda. Paper conserva pontos externos e projeta pela câmera comum. Desenhar é diferente de permitir editar ou salvar. | Calcular exatamente os pontos da referência. Separar resultado geométrico e admissão no editor. O canvas pode exibir somente a parte dentro do viewport sem mudar os extremos; isso não é clipping da geometria clínica. |
| Editor Distância | `changeGeometry()` valida `PlanPointSchema`. O caminho de interação mantém a linha na imagem por gates/clamps. O tipo TS estrutural de ponto não amplia essas permissões em runtime. `beginCreate()` hoje recebe geometria já ajustada pelo posicionamento antigo, não tem uma classificação explícita de candidato externo. | Pré-validar antes de criar UUID/rascunho. Admitir pontos internos exatamente como calculados. Para pontos externos, resultado específico de integração necessária, preservando o candidato fora de `DistanceEditor`. Não instalar um editor externo que os clamps compartilhados deformariam. |
| Persistência / leitura | Comandos, transporte, writer e BFF validam os pontos limitados. O parser do documento também recusa LINE externa recebida por GET. | Manter contrato atual e writer/CAS. Nenhuma gravação de candidato externo; nenhuma liberação unilateral de schema. Reabrir planos externos requer mudança coordenada de backend e clientes. |

Âncoras principais de produção, relativas a `apps/web/src/`:

- `features/cases/schemas/image-plan.schema.ts:12`: limite global atual; `:34`: LINE; `:183`: leitura upstream.
- `features/cases/schemas/image-plan-command.schema.ts:28`: pontos de create/update; `:101`: transporte compartilha o schema.
- `features/cases/hooks/use-image-distance.ts:205`: validação de mudança de geometria; `features/cases/lib/distance-editor.ts:40`: comando derivado do editor.
- `features/cases/services/image-plan-api.ts:71`: comando validado antes do HTTP; o parser de resposta também exige o plano limitado.
- `lib/server/image-plan-bff.ts:37`: projeção da leitura; `:73`: validação da edição antes das leituras upstream.
- `features/cases/schemas/image-plan-history.schema.ts:22`: snapshot LINE do histórico também reutiliza os pontos limitados.
- `features/cases/lib/viewer-marker-interaction.ts:16`, `line-marker-interaction.ts:56` e `distance-line-interaction.ts:34`: restrições atuais de arraste/teclado. Não foram alteradas.

### Tratamento explícito decidido

Esta decisão será conectada aos callers quando o novo posicionamento for implementado, a partir da Etapa 2. **Não é uma afirmação de que o frontend já usa esse resultado ou suporta edição externa.**

1. A política geométrica retorna os pontos exatos em seu espaço definido, sem usar limites de persistência para mudá-los.
2. Candidato com pontos finitos, distintos e dentro de `[0,1]` é compatível: o editor recebe os mesmos pontos e segue pelo writer existente. Bordas inclusivas e subpixels permanecem válidos.
3. Candidato finito/distinto com qualquer componente `<0` ou `>1` é **pendente de integração**. O caller recebe o motivo e a geometria exata como resultado transitório, fora do rascunho persistível. Não criar UUID, alterar seleção/editor anterior, agendar autosave ou escrever. A solicitação deve receber uma conclusão explícita de limitação; não permanecer como fila que execute depois de cancelamento/mudança de contexto, nem virar um `false` silencioso. O usuário poderá solicitar novamente em contexto compatível.
4. Candidato degenerado/não finito ou sem contexto válido não é classificado como simples limitação de backend: é inválido/indisponível e também não cria objeto.
5. Não há tolerância para transformar um valor externo em uma borda: até `-Number.EPSILON` e `1 + Number.EPSILON` falham no contrato. Tolerâncias da inversa da câmera para entrada não autorizam truncar geometria final. Se houver erro numérico na construção, corrigir sua origem e verificar os pontos; não esconder o erro por clamp.
6. Nenhum fallback para centro da imagem, comprimento de 40%, `fitSegment`, busca de colisões, fit da câmera ou offset móvel aproximado é permitido para tornar um candidato compatível. O posicionamento antigo só sairá do caminho ativo na Etapa 2 autorizada.

A incompatibilidade **não ocorre apenas após pan/zoom**. Uma imagem de 2048 × 256 em viewport 600 × 400, mesmo após o fit atual, já pode produzir uma linha vertical da referência maior que a altura original. O teste usa os bounds da view Paper e a câmera reais; não se promete que toda primeira linha após calibrar será persistível até resolver o contrato. O fit já entregue permanece preservado.

### Nota específica para backend

[backend-distance-external-points.md](./backend-distance-external-points.md) descreve campos e bloqueios, ponto exclusivo para LINE com coordenadas normalizadas assinadas, cálculo pelo segmento completo, leitura/update/recalibração, preservação de revisão/ordem/objetos e compatibilidade com planos existentes.

Mudar `PlanPoint` globalmente também afetaria calibração, ANGLE, CIRCLE, TPLO, fragmentos, implantes, TPA e entradas adicionais; essa ampliação foi descartada. A proposta é restrita a `PlanLine.start/end`. Não há nova capacidade anunciada pela API atual, nem suporte externo ativado localmente. Leitores antigos recusam o documento inteiro com LINE externa; o rollout precisa cobrir leitura, edição, histórico e ACK antes de liberar escrita.

### Validação executada na Etapa 1

Novo harness: `apps/web/test/distance-boundary-contract.test.mjs`, **7/7 aprovados**:

- Vincula a captura ao hash do contrato canônico e aos refs/restrições de LINE.
- Demonstra conversão de pontos externos sem clipping e retenção por Paper real com pan, rotação, reflexão e alças de precisão.
- Demonstra os contraexemplos dos bounds após fit, zoom para fora e pan.
- Verifica create/update externos nos quatro campos, incluindo violações de um epsilon: recusa antes de HTTP, writer/cache/recibo e leituras do BFF, sem mutação da entrada ou do editor/plano anterior.
- Demonstra que um GET externo hipotético seria recusado pelo BFF atual (`502 INVALID_RESPONSE`) e pelo parser do navegador. A resposta é sintética; não é um plano externo retornado pelo serviço real.
- Preserva admissão exata de bordas inclusivas e subpixels.

Regressões existentes: `distance-plan-commands`, `distance-plan-bff`, `calibration-contract` e `distance-result`: **34/35 aprovados**. A falha está em `distance-plan-bff.test.mjs:225`, expectativa de `413` para 4097 bytes, enquanto o código recebido admite 64 KiB para `distance-create/update` (`image-plan-command.schema.ts:107`). O teste e todos os arquivos de produção envolvidos são os mesmos do HEAD de partida; não foram alterados nesta etapa. Esse desencontro preexistente foi registrado, sem mudar o limite de requisições durante a investigação de pontos externos.

Total distinto da Etapa 1: **41/42 testes aprovados**. A falha anterior de `distance-draft` identificada na Etapa 0 não foi reexecutada nem corrigida; não está incluída nessa contagem.

- TypeScript: `node node_modules/typescript/bin/tsc --noEmit --incremental false -p apps/web/tsconfig.json` — exit 0.
- Lint do teste alterado: `node node_modules/eslint/bin/eslint.js test/distance-boundary-contract.test.mjs`, em `apps/web` — exit 0.
- SDK/contrato: `node packages/api-client/scripts/verify-clinical-contract.mjs` — exit 0; 27 paths, 33 operações, 73 schemas e 181 referências, checksums válidos.
- Testes Node usam `--experimental-transform-types`, como o baseline, sem instalar dependências. Os 7 testes novos foram reexecutados após acrescentar o contraexemplo de fit.
- Nenhuma integração remota de cálculo, create/update ou leitura autenticada foi declarada. Testes de BFF/transporte usam doubles locais; a consulta remota foi somente ao schema público.

Comando dos testes, em `apps/web`:

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-boundary-contract.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-plan-commands.test.mjs test/distance-plan-bff.test.mjs test/calibration-contract.test.mjs test/distance-result.test.mjs
```

### Entrega da Etapa 1

- **Antes:** o algoritmo ativo fazia a linha caber na imagem; a limitação de coordenadas externas era conhecida historicamente, sem decisão atual de admissão para a nova política.
- **Depois:** contrato publicado reconferido, três fronteiras separadas, tratamento transitório definido e nota de backend preparada. Acrescentados manifesto e testes de fronteira; código de produção e schema global permanecem iguais. O novo tratamento será integrado nas etapas seguintes autorizadas.
- **Referência seguida:** `dO` define geometria da view sem procurar posições alternativas. Valores externos não justificam modificar a regra comprovada.
- **Adaptação ao projeto:** candidato externo fica pendente de integração em vez de entrar num editor/gravação incompatível. Somente cenários compatíveis poderão seguir pelo contrato atual, preservando backend oficial e writer/CAS.
- **Validação:** 7 testes novos aprovados, regressões 34/35, TypeScript/lint/verificação do SDK aprovados; falha preexistente e limites de evidência discriminados acima.
- **Backend:** para fidelidade completa com extremos externos, é necessária ampliação exclusiva dos pontos de LINE e rollout coordenado de leitores/escritores. Nenhuma alteração foi feita no serviço.

A Etapa 2 foi autorizada após esta entrega e está registrada a seguir. A limitação externa continua válida; não declarar reprodução completa enquanto sua integração permanecer pendente.

## Etapa 2 — política única de posicionamento

### Implementação ativa

`apps/web/src/features/cases/lib/distance-creation-placement.ts` concentra a construção inicial:

```text
center = bounds.center
halfLength = min(bounds.width, bounds.height) / 6
rotation = -Paper.view.rotation
se houver anterior:
  rotation = angle(previous.end_original - previous.start_original) + 5 graus
start = center + rotate((0, -halfLength), rotation)
end   = center + rotate((0, +halfLength), rotation)
```

O comprimento total é um terço da menor dimensão dos bounds. Com anterior, a base vertical acrescenta 90 graus: direção final anterior +95 graus. Centro e comprimento anteriores não são usados. A direção anterior é calculada em pixels originais, não diretamente entre pares normalizados de uma imagem retangular.

A cena local já trabalha em pixels originais. A nova geometria é construída nesse espaço e depois normalizada uma vez por largura/altura completas. Não há clamp, arredondamento, busca por colisão, compensação adicional do fator oficial ou fallback para dimensões da imagem.

`placeDistanceAtReference`, `fitSegment`, `placementConflicts`, o comprimento de 40% e os laços de direções/offsets foram retirados de `distance-placement.ts`. O helper estático `distanceIntersections` e seus cálculos auxiliares foram preservados para as ilustrações que ainda o utilizam. Cruzamentos clínicos continuam em `PaperMeasurementGeometry`.

### Contexto efetivo da view

O getter `PaperMarkerScene.distancePlacementView()` lê o snapshot mais recente de `ViewerCameraPresentation`. Usa a **inversa já existente** da câmera para transformar os quatro cantos do viewport e obter o AABB no espaço original, matematicamente equivalente a `Paper.view.bounds`. A rotação vem de `new scope.Matrix(...projection.matrix).rotation`, usando a mesma decomposição do Paper. Não se substituem bounds por dimensões CSS ou pelo retângulo girado da imagem.

Essa leitura usa também uma pose que ainda aguarda o próximo RAF; não consulta um `scope.view` desatualizado. Não altera a matriz da cena, não cria View/canvas, não força um frame e não cancela animação. Os testes com Paper real comparam bounds/pontos com tolerância numérica, sem alegar identidade bit a bit entre a inversa analítica local e a inversa genérica do Paper.

Reflexão merece distinção explícita: para câmera a 30 graus, Paper decompõe 30 graus sem espelhamento e -150 graus com espelhamento. A regra usa esses valores de Paper, e não simplesmente `camera.rotation`. Não foi acrescentada uma regra para forçar a linha visualmente “em pé”.

O viewer registra um leitor por contexto no workspace, através do `CasePreviewPanel`. O leitor consulta a cena já existente e verifica geração, owner, disponibilidade e atividade. Desmontagem/desvinculação de câmera, troca de contexto ou viewport inválido não podem reutilizar a última pose. O hook também confere que as dimensões do leitor correspondem à imagem atual. Não há consultas ao DOM/seleção distribuídas pelos callers.

### Ordem de referência e reabertura

`lastDistanceInProject()` considera a última `LINE` em `document.objects`, incluindo objetos ocultos ou bloqueados. A seleção não muda essa ordem. Atualizações preservam a posição no array, criações acrescentam no fim, e a reabertura usa a sequência recebida do plano.

Essa é a equivalência de domínio adotada para a ordem do projeto da referência. Não se usa a ordem de desenho dos grupos Paper, que muda ao selecionar. Calibração temporária, CIRCLE, ANGLE e TPA não entram nessa busca. CIRCLE continua uma ferramenta própria por decisão anterior do projeto, mesmo que a referência use a classe `MeasuringLine` em outras apresentações.

O `referenceId` do rascunho mantém sua função anterior de restaurar seleção ao descartar; não participa da direção. Selecionar uma linha antiga conserva sua geometria e não a promove a referência geométrica da próxima criação.

### iOS e Android: adaptação explícita

Reutilizado `viewerPlatform()` já existente. Não se inferiu plataforma por largura de tela ou por um novo detector.

A referência adiciona literalmente `(center_ref.x, -95)` no espaço de projeto. O projeto local já adotou um raster virtual na documentação da câmera:

```text
q = k × (p_original − imageCenter)
k = camera.referenceScale
zoom_virtual = camera.scale / k
```

Transportando a operação por essa relação:

```text
center_ref = k × (center_original − imageCenter)
offset_original = (center_original.x − W/2, -95/k)
```

Portanto o centro final móvel é `(2 × center_original.x − W/2, center_original.y − 95/k)`. No fit centrado, o deslocamento horizontal é zero. O componente -95 continua uma translação em coordenadas da cena virtual, não graus nem pixels CSS fixos. Não se divide pela escala de zoom atual, e não se passa o delta pela inversa de rotação/reflexão: ele permanece nos eixos do projeto.

Isso reproduz a operação sob a **adaptação de raster virtual já escolhida localmente**, não comprova igualdade numérica com o `sceneData.scaling` de um raster remoto desconhecido. O limite da afirmação está registrado também na nota cumulativa de backend. Nenhum campo móvel é enviado na gravação clínica; somente os extremos originais convertidos/normalizados.

### Admissão, callers e integração mínima com o fit

`useImageDistance.beginCreate()` agora recebe o contexto pelo leitor e retorna um resultado explícito:

| Resultado | Efeito |
| --- | --- |
| `created` | Candidato compatível admitido; novo UUID e rascunho selecionado, com geometria própria. Segue pelo mesmo autosave/writer já existente. |
| `integration-required` | Pontos exatos externos devolvidos ao caller, fora do cache persistível. Nenhum UUID, seleção/editor anterior, objeto ou recibo é alterado; nenhuma gravação é iniciada. |
| `unavailable` | Falta contexto válido/compatível da view. Não usa pose/dimensões antigas como fallback. |
| `blocked` | Guards existentes de revisão, capacidade, editor ou writer impedem a criação. Não contorna CAS nem enfileira uma segunda escrita. |

`openDistance`, `newDistance` e handoff de calibração tratam esses resultados. Para candidato externo, o workspace mostra uma explicação específica em português/inglês: os extremos desse enquadramento ainda não podem ser salvos; nenhuma medida foi criada. Não recentraliza/recorta a linha ou move a câmera automaticamente. O handoff incompatível é encerrado, sem criar uma solicitação que reapareça num frame posterior.

Como a geometria agora depende da view, foi necessário conectar um ACK visual mínimo ao fit já entregue: o viewer aplica o fit, consolida e sincroniza sua apresentação, então chama `onApplied`. O workspace não fornece contexto de criação enquanto esse pedido de enquadramento ainda não foi aplicado. O leitor normal de geometria **não** chama `settle`; a sincronização fica somente na ação explícita de fit, que já interrompia a navegação.

Esse ACK fecha a dependência geométrica de posicionar após enquadrar. Não implementa ainda a intenção explícita “criar após obter escala”, nem muda o fato de o handoff antigo também ocorrer após recalibração. Essas distinções pertencem à Etapa 3.

### Validação da Etapa 2

- `distance-creation-placement.test.mjs`: 7/7, cobrindo regra inicial, anterior deslocada/inclinada, ordem de LINEs ocultas/bloqueadas, reflexão, pan/zoom/resize, leitura antes do RAF sem cancelar animação, desvinculação da câmera, offset móvel transportado e candidatos externos/indisponíveis.
- `distance-boundary-contract.test.mjs` e `paper-marker-scene.test.mjs`: 19/19, preservando fronteiras, pontos externos na cena, alças, círculos nas bordas e resultados originais.
- Geometria, comandos, writer/recuperação, prévia, resultados oficiais, câmera e adaptadores: rodada de 72/72, incluindo os 7 testes novos de posicionamento. Preserva deduplicação, CAS, GET após resposta perdida e recusa de ACK incoerente.
- Workspace/hook: 8/8 cenários de calibração/handoff e 10/10 de criação/fit/interface, com um cenário comum às duas rodadas (**17 distintos**). A confirmação compara os pontos do primeiro rascunho aos bounds/rotação reais **após** o fit, além de conservar o fator oficial. O harness isolado fornece um contexto de view explícito; o workspace real usa o leitor da cena, sem mock desse provider. O teste de interface provoca zoom para fora pelos controles reais, verifica uma única explicação sem UUID/escrita/retry e conserva o editor anterior. A ordem é verificada também em uma nova criação após GET com QueryClient novo, além da restauração de rascunho.
- Total distinto da Etapa 2: **108/108 aprovados** (`72 + 19 + 17`; os 7 de posicionamento já estão nos 72). Não somar as reexecuções dos mesmos testes.
- TypeScript: `node node_modules/typescript/bin/tsc --noEmit --incremental false -p apps/web/tsconfig.json` — exit 0. Lint dos 7 arquivos TS/TSX e 2 harnesses JS alterados — exit 0. O lint usa a configuração local com o parser TypeScript que já está instalado, através do mesmo helper de validações anteriores; a configuração padrão não declara esse parser. Nenhuma dependência foi instalada.
- Links/fences/whitespace dos documentos, JSON dos dois idiomas e `git diff --check` aprovados. Writer, schemas, BFF e contrato/SDK não foram alterados.
- As falhas preexistentes registradas nas Etapas 0/1 (geometria horizontal antiga de `distance-draft` e limite de corpo 4 KiB no teste BFF) não foram mascaradas ou corrigidas fora do escopo. Não se declara sucesso da suíte global.
- Sem validação visual em dispositivos ou round-trip clínico remoto. Paper real em testes headless e transportes sintéticos têm seu alcance discriminado acima.

Comandos de teste, em `apps/web`:

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-boundary-contract.test.mjs test/paper-marker-scene.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-creation-placement.test.mjs test/distance-plan-saving.test.mjs test/distance-preview.test.mjs test/viewer-editor.test.mjs test/viewer-camera.test.mjs test/distance-result.test.mjs test/distance-plan-commands.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='calibration completion fits|older panel entry|line calibration handoff leaves|line calibration handoff opens an untouched|calibration handoff preserves ambiguous|line calibration handoff saves calibration|line calibration handoff does not choose|saved distances use the recalibration' test/calibration-workspace.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='calibration completion fits|distance creation without|external placement candidate|workspace explains an external placement|source-pixel view bounds|last persisted LINE|distance selection is clean|distance drafts survive remount|distance creation stale actions|distance creation capacity' test/calibration-workspace.test.mjs
```

### Entrega da Etapa 2 e limites de escopo

- **Antes:** centro na imagem original, 40% da altura, última LINE visível e busca por colisão/ajuste para caber. O handoff não tinha confirmação de fit aplicado.
- **Depois:** criação usa uma política única com bounds atuais e rotação Paper, um terço da menor dimensão, direção anterior +95 graus e última LINE em ordem persistida, mesmo oculta. Admissão externa explícita antes de UUID/rascunho; contexto de fit confirmado antes dos pontos.
- **Referência seguida:** `dO` e `CQ.MeasuringLine`; não há busca alternativa de posição/direção. A fábrica local continua gerando identidade própria e utilizando o ciclo local de editor/persistência existente.
- **Adaptação ao projeto:** cena em pixels originais, leitor do snapshot existente, ordem do array como ordem de projeto, deslocamento móvel conjugado pelo raster virtual e limite de persistência exposto como pendência. Backend permanece a fonte oficial.
- **Validação:** matemática/Paper, hook/workspace, preservação de writer e checagens estáticas descritos acima. Sem alegar fidelidade remota ou em dispositivos.
- **Backend:** [registro cumulativo](./backend-distance-external-points.md) atualizado: pontos externos exclusivos de LINE continuam necessários; acrescentada garantia de ordem do array na gravação/leitura/reabertura. Nenhum campo novo de câmera/plataforma é necessário para o cálculo clínico.

Ainda permanecem ativos, por pertencerem às próximas etapas: criação `untouched`, `acceptGuideForNewDistance`/`nextDistanceAfterGuide`, handoff universal da calibração e o reposicionamento `placeLine()` por `centeredDistanceGeometry()`. Eles não são fallbacks da nova criação. Intenção explícita, ciclo local sem guia especial e reposicionamento serão tratados, respectivamente, nas Etapas 3, 4 e 5, somente após autorização.

A Etapa 3 foi autorizada após esta entrega e está registrada a seguir. As etapas 4–6 permanecem pendentes de autorização.

## Etapa 3 — intenção de medir separada da calibração

### Fluxo final desta etapa

```text
Calibrar inicialmente / pedir Medidas sem escala oficial
  → registrar intenção local de criar uma distância
  → editar referência temporária e confirmar calibração
  → writer confirma comando + revisão + resultado oficial
      ou recupera a confirmação por GET, sem repetir PUT incerto
  → aplicar e confirmar o fit existente
  → aguardar cena/leitor utilizáveis e observers liberados
  → consumir uma única intenção
  → criar uma distância independente pela política da Etapa 2
      ou concluir com limitação externa/capacidade, sem criação ou retry oculto

Recalibrar explicitamente com escala oficial já existente
  → editar e confirmar referência
  → backend recalcula resultados dos objetos existentes
  → aplicar enquadramento e apresentar escala salva
  → nenhuma criação/seleção/abertura incidental de Distância
```

O acesso a Ferramentas sem escala continua redirecionando para a calibração e registra o pedido; repetir o acesso enquanto se edita a calibração inicial não multiplica solicitações. Calibrar inicialmente também registra essa intenção, preservando a experiência inicial solicitada. Abrir apenas o resumo de Imagem não a registra. Uma referência persistida sem resultado oficial válido ainda não equivale a escala confirmada.

A presença de uma LINE não define mais o handoff. Um pedido inicial sem escala pode criar uma medida nova mesmo se o plano já contém linhas legadas; usa a última LINE aplicável para direção e não altera seus pontos. Já uma recalibração explícita não cria medida mesmo se o plano não contém nenhuma LINE.

### Modelo local e fronteiras

`lib/calibration-measure-intent.ts` representa exclusivamente a solicitação de UI. Não contém geometria, UUID clínico, chamada de rede ou resultado físico. O workspace mantém uma instância por QueryClient/caso/imagem/matriz original; a entrada da calibração identifica a sessão. Seu token é uma identidade local em memória, sem campo novo no cache de plano nem no payload.

Operações do modelo: registrar/deduplicar pedido da entrada, capturar pedido aguardando escala, confirmar revisão oficial, verificar prontidão e consumir sincronamente uma única vez, ou cancelar. O efeito de handoff consome o token **antes** de chamar `beginCreate`, impedindo que efeitos/ACKs repetidos aloquem outro objeto. A prontidão da cena é verificada antes do consumo.

O handoff agora leva token/contexto, revisão confirmada e identidade da query de plano. Foram retirados `createFirst`, o alvo de distância do handoff e `distanceBeforeCalibration`. `calibrationDistanceLine` continua ativo para a ação independente de abrir uma medida existente; não está mais ligado à conclusão da calibração.

O guard `afterCalibrationRevision` de `beginCreate` conserva a revisão exata, mas deixa de exigir ausência de LINE. A intenção determina se deve criar; a revisão determina se a solicitação ainda pertence ao plano confirmado. O UUID e os pontos próprios continuam sendo produzidos somente na criação compatível.

### Confirmação, falhas e concorrência

| Situação | Tratamento ativo |
| --- | --- |
| Clique duplicado em iniciar/confirmar | Entrada/token deduplicados; operação síncrona capturada antes do await; escritor e guard existente impedem segundo PUT. Consumo único impede outra criação por efeito repetido. |
| Resposta válida de calibração | Exige montagem, mesmo contexto/matriz/entrada e mesma instância da query. Confere referência confirmada e escala oficial. Só um pedido anteriormente registrado pode avançar para handoff. |
| Fit ainda pendente | Pedido não fornece bounds nem cria medida até `onApplied`. O consume do fit também confere contexto/entrada/query e a revisão confirmada. A política geométrica da Etapa 2 é preservada. |
| Erro definitivo | Não cria. Mantém o pedido na mesma sessão, permitindo uma tentativa explícita; não executa retry de rede por conta própria. Cancelar invalida o pedido. |
| Resposta incerta | Não cria enquanto estiver sem confirmação. Mantém a operação capturada na mesma sessão; conferir usa GET pelo writer existente. PUT incerto não é repetido automaticamente. |
| Conflito / revisão incompatível | Cancela intenção e handoff; limpa pedido visual de fit e não promove resultado incompatível. Rascunho/recuperação clínica continuam no writer. Não faz rebase nem replay de criação. |
| Janela transitória do próprio ACK/GET | O plano pode avançar antes de o rascunho/recibo ser reconciliado. Referência correspondente em revisão posterior do próprio comando em saving/checking/uncertain/saved não é classificada como conflito externo. A criação ainda depende da confirmação oficial do writer, não dessa detecção transitória. |
| Cancelar editor/introdução, sair do painel, resetar | Invalida intenção, sessão, handoff e fit aplicáveis. Callbacks antigos não podem reabrir um pedido cancelado. Rascunhos clínicos seguem as regras existentes de descarte/guarda. |
| Trocar imagem, matriz, organização/QueryClient, ou limpar/substituir a query | Contexto/entrada/identidade de query impedem ação tardia. Um novo pedido explícito pode começar no contexto atual; a sessão antiga não fornece autorização a ele. |
| Desmontagem | Cancela a intenção local. Writer pode concluir/recuperar o comando clínico no cache correspondente, mas callbacks não alteram UI desmontada. Remontar não reconstrói pedido de medida a partir de recibo incerto. |
| Capacidade cheia / extremos externos | Conclui a solicitação sem criar objeto. Mostra explicação específica já existente. Não mantém fila invisível para executar quando o usuário mover a câmera ou mudar de imagem. |

Os callbacks de salvar, iniciar, cancelar introdução/editor e navegar verificam a entrada e query capturadas pelo render, além do contexto atual. Assim, um cancelamento antigo não limpa a intenção de uma calibração nova. O retry de leitura verifica novamente disponibilidade, entrada, contexto e query após o await. A identificação da operação assíncrona também impede que seu `finally` antigo libere outra operação mais recente.

### O que foi preservado e o que continua para a Etapa 4

Backend permanece a fonte oficial de calibração e resultados. Writer, comando de calibração, BFF, CAS, deduplicação e recuperação por GET não foram substituídos. Calibração temporária não vira LINE. As ferramentas de ângulo/círculo/TPA/TPLO, câmera, cena e recognizers não foram reestruturados.

A primeira medida ainda é admitida como rascunho `untouched` pelo ciclo local recebido. Esta etapa decide **por que e quando criar**, sem retirar ainda `acceptGuideForNewDistance`/`nextDistanceAfterGuide` ou mudar o autosave dessa guia. A uniformização desse ciclo e solicitações sucessivas durante gravação continuam na Etapa 4; reposicionamento central fica na Etapa 5. Nenhum desses caminhos antigos é usado para decidir se uma recalibração deve criar medida.

### Validação da Etapa 3

- Modelo de intenção: 5/5 testes novos de token único, confirmação/revisão, cancelamento antes/depois de ACK, entrada nova e isolamento entre instâncias/contextos.
- Modelo + geometria/view + barreiras de contrato: 19/19 aprovados (5 de intenção e 14 da Etapa 2).
- Regressões de calibração/editor, contrato, writer, comandos, câmera e Paper: 90/90, incluindo os 5 novos de intenção. Círculos nas bordas, subpixels, alças e recuperação/CAS permanecem cobertos.
- Workspace: **43/43** no recorte consolidado final; expectativas históricas de criação incidental após recalibração atualizadas. O fluxo inicial continua exigindo pedido único, ACK/GET válido e fit antes dos pontos. Novos casos cobrem plano legado com LINE sem escala, erro definitivo/retry com clique duplicado e uma única criação, conflito seguido de descarte/recalibração sem criação, incerteza recuperada após remontagem sem restaurar pedido, ACK tardio após trocar imagem/QueryClient/matriz e saída após ACK enquanto a cena ainda não aceita posicionamento. Log: `tmp/distance-stage3-workspace-final.log`.
- Total distinto: **147/147 aprovados** (`90 + 14 + 43`); os 5 do modelo de intenção já estão nos 90. Reexecuções para fechar as regressões não foram somadas.
- TypeScript do app — exit 0; lint de `calibration-measure-intent.ts`, `case-image-workspace.tsx`, `use-image-distance.ts` e dos dois harnesses alterados — exit 0, com o parser instalado/helper já utilizado na Etapa 2. Nenhuma dependência instalada.
- Verificação do SDK/contrato — exit 0; checksums e 27 paths, 33 operações, 73 schemas e 181 referências conferidos. Writer, hook de calibração, BFF, schemas de plano e contrato/SDK permanecem sem alterações.
- `git diff --check`, links/fences/whitespace dos documentos e UTF-8 do harness conferidos. Uma alteração acidental de codificação no arquivo de testes foi corrigida antes da rodada consolidada, preservando os textos originais.
- Há avisos React de `act` em alguns testes headless; o caso que troca a matriz mantendo o workspace montado também expõe aviso de atualização durante render. Os asserts passaram; esta execução não representa aceite global do ciclo de renderização ou validação no navegador/dispositivo.
- Sem transportes clínicos remotos autenticados. As respostas do harness de workspace são sintéticas; não demonstram implantação ou cálculo remoto. O contrato publicado reconferido na Etapa 1 permanece a referência, sem novo download/regeneração nesta etapa.

Comandos principais (testes a partir de `apps/web`; checagens a partir da raiz):

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/calibration-measure-intent.test.mjs test/distance-creation-placement.test.mjs test/distance-boundary-contract.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/calibration-measure-intent.test.mjs test/calibration-editor.test.mjs test/calibration-contract.test.mjs test/distance-plan-saving.test.mjs test/distance-plan-commands.test.mjs test/viewer-camera.test.mjs test/paper-marker-scene.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='calibration completion fits|older panel entry|calibration read retry|calibrated Image opens|Tools stays visible during recalibration|confirmation waits|saved distances use the recalibration|revision conflict retains the draft|discarding a conflict reloads|distance creation without|external placement candidate|workspace explains an external placement|source-pixel view bounds|last persisted LINE|distance selection is clean|distance drafts survive remount|distance creation stale actions|distance creation capacity|canceling guidance|canceling navigation preserves|save starting while the discard|a persisted save clears|uncertain save blocks|leaving Image while|an unconfirmed save keeps|Tools starts first-time|unconfirmed recalibration stays|every explicit recalibration|calibration (line|circle) opens a local untouched|explicit recalibration (preserves|of a full|does not select)|line calibration handoff leaves|line calibration handoff opens an untouched|an initial measure request|an initial uncertain calibration|an initial calibration conflict|a late initial calibration ACK|leaving after the calibration ACK' test/calibration-workspace.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false -p apps/web/tsconfig.json
node packages/api-client/scripts/verify-clinical-contract.mjs
node tmp/measurement-validation/lint-with-parser.mjs src/features/cases/lib/calibration-measure-intent.ts src/features/cases/components/case-image-workspace.tsx src/features/cases/hooks/use-image-distance.ts test/calibration-measure-intent.test.mjs test/calibration-workspace.test.mjs
```

### Entrega da Etapa 3

- **Antes:** a conclusão de qualquer calibração inferia criação pela ausência de LINE ou tentava selecionar/abrir uma distância existente; havia vínculo implícito entre concluir escala e abrir a ferramenta.
- **Depois:** criação depende de intenção local anterior e única, confirmada no contexto correto após escala oficial e fit. Recalibração explícita termina na escala salva, conserva objetos e não cria/abre medida incidentalmente. Cancelamento/contexto/conflito invalidam o pedido.
- **Referência seguida:** `Measure → checkScale → await startCalibration → manualLineComplete → createTool`, distinguindo a ferramenta aguardando escala de uma recalibração avulsa.
- **Adaptação ao projeto:** confirmação por writer/backend e fit ACK locais; intenção limitada à sessão; recuperação clínica pode sobreviver à desmontagem, a intenção de UI não. A geometria segue a política da Etapa 2 e pontos externos continuam pendentes de integração.
- **Validação:** modelo, geometria/contrato, regressões e recortes de workspace discriminados acima. Falhas preexistentes das Etapas 0/1 não foram corrigidas fora do escopo nem tratadas como regressões novas.
- **Backend:** [registro cumulativo](./backend-distance-external-points.md) atualizado com os campos/garantias da Etapa 3. Não é necessário campo de intenção, token ou fit no payload. Manter comandos separados, recálculo oficial e preservação de IDs/pontos/ordem na recalibração; ajustes de pontos externos continuam pendentes.

Na entrega da Etapa 3, a próxima etapa era a Etapa 4. Sua execução autorizada está registrada a seguir.

## Etapa 4 — ciclo único e pedidos sucessivos (01/12/2026)

### Antes e depois

Antes, a primeira medida tinha `untouched`: não contava como alteração, não entrava no autosave até interação/aceitação e era excluída da captura clínica do histórico. “Nova distância” retirava essa flag, aguardava um único callback de confirmação e só então solicitava a próxima linha. Esse caminho coexistia com a criação normal e bloqueava outros pedidos durante a gravação.

Agora, primeira medida após escala/fit, primeira abertura sem LINE e “Nova distância” passam por `distanceActions.requestCreate()`. Toda linha admitida é um `distance-create` comum, com geometria, identidade e autosave. Foram retirados `untouched`, a supressão do rascunho antigo por essa flag, `acceptGuideForNewDistance` e `nextDistanceAfterGuide`. O histórico também deixa de ignorar a criação inicial. A confirmação da calibração e seu fit continuam sendo pré-condições independentes, consumidas uma vez pela Etapa 3.

Abrir controles continua distinto de criar: `openDistance()` retoma um create existente ou seleciona/abre uma LINE salva conservando seus pontos. Selecionar uma linha antiga não acrescenta objeto, não agenda gravação e não muda a ordem usada pela próxima criação. O botão “Nova distância” é a solicitação explícita de outro objeto; permanece disponível durante autosave saudável da própria distância, respeitando geometria válida, contexto, escala, exclusão e capacidade.

### Fluxo ativo

```text
Pedido inicial aguardando escala
  → ACK/GET oficial de calibração → fit aplicado → consumir intenção
  → requestCreate(revisão confirmada)

Abrir Distância
  → create existente: retomar seus controles
  → LINE existente: selecionar/editar sem modificar geometria
  → nenhuma LINE/editor: requestCreate(revisão atual)

Nova distância
  → requestCreate()

requestCreate
  → validar contexto/escala/editor e capacidade lógica
  → capturar uma vez os bounds/rotação/plataforma pela cena existente
  → aplicar a política geométrica da Etapa 2
  → externo: integração necessária, sem UUID/editor/fila/gravação desse pedido
  → compatível: reservar ID, rótulo e pontos exatos
  → editor anterior limpo e writer livre: criar/selecionar e agendar autosave
  → editor anterior com autosave próprio saudável: enfileirar intenção em memória
      → flush pelo mesmo autosave, respeitando gesto ativo/offline
      → confirmar a geometria mais recente do editor anterior
      → admitir a próxima intenção com a revisão oficial atual
      → criar/selecionar e agendar o mesmo autosave
```

### Referência seguida e adaptação CAS

Segue-se `btnAddMeasuringLine → createTool(MeasuringLine, checkScale)` e a fábrica `CQ.MeasuringLine`: uma solicitação válida constrói outro objeto, atualiza sua geometria e abre seus controles. A referência usa a última MeasuringLine do projeto para direção; o centro continua sendo o dos bounds. Não há evidência de um estado especial de primeira guia aguardando aceitação para se tornar medida.

**Adaptação explícita ao nosso contrato:** existe um único editor clínico e um writer serial com revisão/CAS. Durante transporte, a próxima linha é admitida visualmente depois da confirmação da geometria mais recente da anterior. O pedido já fica reservado, sem exigir outro clique ou confirmação de rotina. Não se declara criação visual imediata de todas as linhas enquanto a rede está pendente, nem que essa fila/protocolo exista na referência. Não foi introduzido outbox com vários rascunhos, segundo canal HTTP, canvas ou controlador de câmera.

O pedido conserva os pontos calculados no clique. Pan, zoom, rotação ou ACK posterior não refazem seu posicionamento. Para pedidos sucessivos ainda locais, a ordem lógica é `objects[]` com a geometria atual do editor sobreposta **na mesma posição**; um create ainda não salvo é acrescentado ao fim; depois vêm as intenções FIFO. Assim, cada pedido usa a última LINE aplicável, inclusive oculta/bloqueada, e a cadeia mantém +95° sem depender da seleção. Alterar uma linha antiga não a move para o fim. Essa sobreposição é local e não altera resultados oficiais ou os objetos salvos.

ID e rótulo são reservados individualmente depois da barreira geométrica; a revisão só é atribuída ao materializar o editor. A capacidade soma objetos persistidos, create ativo ainda não confirmado e intenções pendentes, sem contar duas vezes um ID já reconhecido. Os nomes consideram essa mesma sequência. Não se grava `referenceId`, contexto, matriz, token, fila, bounds ou plataforma no documento clínico.

### Concorrência e cancelamento

- `canRequestCreate` admite intenção durante autosave próprio saudável; `canCreate` continua exigindo editor limpo e writer livre para trocar o único rascunho. Preparação e materialização conferem novamente cache, revisão, identidade da query e contexto.
- O autosave/writer existentes continuam reconhecendo exclusivamente o comando enviado e preservando geometria/ajustes mais novos. A fila espera esses ajustes adicionais serem confirmados; não substitui o editor por uma cópia do ACK. Voltar à geometria original durante um envio também permanece uma intenção local válida.
- Gesto ativo e offline suspendem o avanço sem perder pedidos. Entrar no viewport não cancela o flush necessário à fila; o comportamento normal de consolidação das demais ferramentas foi preservado.
- Cancelar, sair da seção de ferramentas, aceitar seleção de outra ferramenta/objeto, abrir exclusão, resetar, remover a query, trocar cliente/imagem/matriz ou desmontar invalida os pedidos não materializados. A preparação de navegação cancela a fila **antes** de aguardar o autosave corrente, impedindo alocar outra linha durante a saída.
- Erro definitivo, conflito, incerteza ou verificação pendente cancelam a fila; o editor/recibo enviado continua no mecanismo de recuperação existente. Não há replay dos pedidos descartados após retry/GET posterior. Essa política é específica dos pedidos sucessivos da Etapa 4; a intenção inicial de calibração segue a política própria descrita na Etapa 3.
- A fila é transitória, ligada à instância/contexto. Reabrir a imagem conserva os objetos salvos e sua ordem; não reconstrói cliques antigos. Abrir controles não gera duplicatas. Nenhum aviso rotineiro de gravação foi acrescentado.

### Arquivos e limites

- `hooks/use-image-distance.ts`: prepara a geometria/ID/rótulo e admite um candidato já capturado; separa permissão de solicitar e de alocar o editor. Contexto inclui a matriz original.
- `hooks/use-distance-save-actions.ts`: entrada única, FIFO transitória, flush pelo autosave e cancelamento. Não modifica o writer.
- `hooks/use-measurement-autosave.ts`: expõe o flush já existente; os callers das outras famílias mantêm seu ciclo.
- `components/case-image-workspace.tsx`: encaminha criação inicial/abertura vazia/nova linha para a mesma entrada, preserva seleção/edição e remove a continuação especial da guia.
- `lib/distance-editor.ts` e `lib/workspace-history.ts`: removem o estado/tratamento especial `untouched`.
- Schemas, SDK, BFF, `image-plan-saving.ts`, reconhecimento em `distance-autosave.ts`, calibração e cena/câmera não foram alterados nesta etapa.

Na entrega da Etapa 4, `placeLine()`/`centeredDistanceGeometry()` ainda permaneciam para a Etapa 5, então não autorizada. Seu reposicionamento fixo não era fallback da criação. A remoção autorizada está documentada na Etapa 5 abaixo. Pontos externos continuavam pendentes do contrato da Etapa 1, sem ampliação global de pontos.

### Validação da Etapa 4

- FIFO/coordenação: **18/18**, em `test/distance-creation-cycle.test.mjs`. Cobertura de três pedidos no mesmo evento, IDs/rótulos/revisões distintos, pontos capturados antes de mover a câmera, edição durante ACK, retorno à geometria anterior, seleção antiga, capacidade incluindo pendentes, pontos externos, gesto/offline, entrada no viewport, cancelamento, saída, matriz/imagem/QueryClient/query, desmontagem, navegação, erro, conflito e incerteza seguida de GET sem replay. Log: `tmp/distance-stage4-cycle-final.log`.
- Workspace/Paper: **46/46** distintos — 44 no recorte consolidado e 2 de calibração linha/círculo. O botão de nova distância continua habilitado durante autosave inicial; dois cliques adicionais produzem mais duas LINEs independentes através do writer real. ACK/fit antes da primeira geometria, recuperação por GET, reabertura sem duplicação, recalibração sem criação incidental e ajustes durante ACK continuam cobertos. Logs: `tmp/distance-stage4-workspace-final.log` e `tmp/distance-stage4-calibration-kinds.log`.
- Modelo de intenção, geometria/view, barreira de contrato, comandos, writer, resultados oficiais e histórico: **70/70**. Editor/agregação de drafts, exclusão, ACK, limpeza de QueryClient e nomes: **7/7** no recorte de `distance-draft.test.mjs`.
- Total distinto executado na etapa: **141/141 aprovados** (`18 + 46 + 70 + 7`), sem somar reexecuções. Não é alegação de execução integral de todos os testes do repositório. A expectativa antiga de posicionamento fixo de `distance-draft.test.mjs:214` permanece fora do recorte, conforme falha preexistente já registrada; reposicionamento será revisto na Etapa 5. A falha histórica de orçamento do BFF também não foi alterada.
- TypeScript do app, lint de todos os arquivos de produção/teste alterados nesta etapa e verificador do contrato/SDK: exit 0. Contrato continua com 27 paths, 33 operações, 73 schemas e 181 referências, checksums conferidos. Nenhuma dependência instalada.
- `git diff --check` e codificação UTF-8/links dos documentos conferidos. Há avisos React de `act` no harness de Paper e um aviso de atualização durante render no cenário de remoção da query do harness de hooks, também observado em cenários headless de contexto anteriores; os asserts passaram. Não se declara aceite global de renderização por isso.
- Sem execução clínica remota autenticada, sem gravações remotas e sem aceite visual em dispositivos. Os resultados sintéticos diferem de estimativas locais para verificar que o frontend conserva a autoridade do backend; não comprovam cálculo remoto.

Comandos principais (testes em `apps/web`, checagens na raiz):

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-creation-cycle.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-creation-placement.test.mjs test/distance-boundary-contract.test.mjs test/calibration-measure-intent.test.mjs test/distance-plan-saving.test.mjs test/distance-plan-commands.test.mjs test/distance-result.test.mjs test/workspace-history.test.mjs test/image-plan-history.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='stage 4:|calibration completion fits|older panel entry|calibration read retry|calibrated Image opens|Tools stays visible during recalibration|confirmation waits|saved distances use the recalibration|revision conflict retains the draft|discarding a conflict reloads|distance creation without|external placement candidate|workspace explains an external placement|source-pixel view bounds|last persisted LINE|distance selection is clean|distance drafts survive remount|distance creation stale actions|distance creation capacity|canceling guidance|canceling navigation preserves|save starting while the discard|a persisted save clears|uncertain save blocks|leaving Image while|an unconfirmed save keeps|Tools starts first-time|unconfirmed recalibration stays|every explicit recalibration|explicit recalibration (preserves|of a full|does not select)|line calibration handoff autosaves|an initial measure request|an initial uncertain calibration|an initial calibration conflict|a late initial calibration ACK|leaving after the calibration ACK|navigation stage 10: a delayed own' test/calibration-workspace.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='calibration (line|circle) autosaves' test/calibration-workspace.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='distance editor copies|draft aggregation|calibration, quality|acknowledgement clears|dirty distance|late successful distance|initial distance names' test/distance-draft.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false -p apps/web/tsconfig.json
node packages/api-client/scripts/verify-clinical-contract.mjs
node tmp/measurement-validation/lint-with-parser.mjs src/features/cases/hooks/use-image-distance.ts src/features/cases/hooks/use-distance-save-actions.ts src/features/cases/hooks/use-measurement-autosave.ts src/features/cases/components/case-image-workspace.tsx src/features/cases/lib/distance-editor.ts src/features/cases/lib/distance-creation-placement.ts src/features/cases/lib/workspace-history.ts test/distance-creation-cycle.test.mjs test/calibration-workspace.test.mjs
```

### Entrega da Etapa 4

- **Antes:** guia inicial especial, aceitação e callback único para conseguir criar a próxima; criação normal bloqueada pelo rascunho/gravação anterior.
- **Depois:** todas as criações usam o mesmo ciclo local/autosave; pedidos sucessivos conservam identidade e geometria em FIFO até o CAS permitir materialização; abrir/selecionar existentes conserva os objetos.
- **Referência seguida:** cada pedido de Measure cria ferramenta independente; fábrica aplica geometria; última LINE fornece direção, sem seleção ou busca de colisão.
- **Adaptação ao projeto:** materialização serial e revisão atribuída depois da confirmação anterior, com geometria capturada no pedido e cancelamento explícito da fila; backend continua a fonte de resultados.
- **Validação:** casos de coordenação, geometria/contrato, writer, histórico e workspace; TypeScript, lint e SDK. Detalhes e limites na seção anterior.
- **Backend:** registro cumulativo atualizado; nenhum campo/endpoint de fila ou `untouched` necessário. Preservar IDs, extremos, ordem e revisões; ajustes de LINE externa continuam pendentes.

Na entrega da Etapa 4, a próxima etapa era a Etapa 5. Sua execução autorizada está registrada a seguir.

## Etapa 5 — uma política para criação e posicionamento explícito (01/12/2026)

### Antes e alcance real do controle

`placeDistance()` encaminhava a `placeLine()`, que aplicava `centeredDistanceGeometry()`: pontos normalizados fixos `(0.5, 0.3)–(0.5, 0.7)`, independentes da câmera, com comprimento de 40% da altura original. Esse caminho sobrevivia à política de criação da Etapa 2.

A conferência do código mostrou que o controle “posicionar no centro” de `CaseImageDistanceToolbar` só aparece em `editing && !hasGeometry`. No fluxo ordinário, novas linhas já têm geometria; o controle atende sobretudo um rascunho incompleto recuperado. **Não foi acrescentado um botão de reset para linhas salvas**, nem um reposicionamento automático ao abrir/selecionar/confirmar objetos.

O bundle evidencia `dO → CQ.MeasuringLine → nova ferramenta`, não um comando equivalente de reposicionamento de LINE salva. A auditoria independente não encontrou uma regra específica de reset que autorize atribuir esse comportamento à referência. A decisão abaixo é identificada como adaptação local; a geometria reutilizada é a mesma regra comprovada de criação.

### Política implementada

`prepareCreate()` e `placeLine(expectedId)` passam pela mesma leitura `placementFor(objects)` no hook e pela única construção geométrica `placeDistanceInView()` em `lib/distance-creation-placement.ts`:

- Bounds efetivos da cena/câmera existente em pixels originais; centro dos bounds e comprimento total de um terço da menor dimensão.
- Sem outra LINE aplicável: base vertical compensando a rotação efetiva da view. Com outra LINE: sua direção em pixels originais +95°. O centro dessa referência não é usado.
- Mesma conversão para pontos normalizados e mesmo transporte do offset móvel da Etapa 2; não se substitui o deslocamento em cena por um ângulo ou uma margem CSS.
- Mesma recusa explícita de pontos externos; ausência, matriz incompatível ou bounds inválidos retornam `unavailable`, sem recorrer às dimensões da imagem ou aos pontos fixos antigos.

**Adaptação específica do posicionamento explícito:** exclui-se somente o ID do alvo antes de procurar a última outra LINE em `document.objects[]`. A ordem das restantes é conservada, inclusive ocultas/bloqueadas. Assim, um alvo já persistido não passa a fornecer sua própria direção e girar mais 95° a cada acionamento. Quando o alvo é o único objeto LINE, vale a orientação compensada da view. Se o contexto e as outras linhas não mudarem, repetir a ação retorna `unchanged`, sem nova sequência local, autosave ou revisão. Se uma outra linha/câmera mudar, uma nova ação explícita pode produzir outros pontos; não há vínculo permanente ou atualização automática.

Na criação ordinária, a ordem lógica/overlay/FIFO da Etapa 4 permanece intacta. A exclusão de alvo é usada **somente** ao reaplicar posição ao editor nomeado; ela não redefine a escolha da referência para criar outra linha e não reordena o documento.

### Identidade, barreira e persistência

`placeLine(expectedId)` exige o ID capturado pelo caller. Uma ação antiga não pode reposicionar outro editor que passou a estar ativo. Confere contexto/matriz, permissão atual, revisão do editor, alvo editável e locks de recuperação/exclusão. O resultado tipado é `placed`, `unchanged`, `blocked`, `unavailable` ou `integration-required`.

Somente `placed` encaminha a geometria ao `changeGeometry()` existente e agenda o autosave no workspace. São preservados ID, rótulo, sessão, referência de cancelamento e metadados locais do editor. Não há UUID novo, outro objeto, fit, segundo canvas/câmera ou gravação direta. Um create incompleto continua create; o reset de um editor de objeto salvo é um update desse mesmo ID. As outras LINEs e ferramentas permanecem intactas.

Um candidato externo não altera geometria anterior, seleção, autosave, histórico clínico ou plano. A mensagem de reposicionamento informa que a medida atual foi preservada; a mensagem de criação continua informando que não foi criada outra medida. Não há fila/retry de reposicionamento rejeitado e não se recorta, desloca ou encurta o segmento para fazê-lo caber.

Ao verificar a integração com o writer, um teste identificou uma janela anterior à publicação do lock: `submitting.current` já estava ativo numa submissão manual, mas o ajuste local ainda podia passar. O guard de `localAdjustmentPlan()` agora recusa esse caso, incluindo o posicionamento. A exceção de autosave próprio reconhecido continua válida; o teste complementar confirma que uma submissão automática permite registrar o ajuste mais novo mesmo antes da publicação do recibo. ACKs continuam passando pelo reconhecimento existente e não substituem essa geometria nova.

### Caminhos retirados e preservados

- Removidos função/export/imports de `centeredDistanceGeometry()` e os pontos fixos de 40% do editor. O teste antigo que ainda esperava uma geometria horizontal fixa foi substituído por um caso com view explícita, ausência de fallback e independência dos pontos retornados; a falha histórica desse teste deixa de estar pendente.
- `placeDistanceAtReference`, `fitSegment`, busca de colisões/rotações/deslocamentos e comprimento de 40% já tinham saído da criação na Etapa 2; a busca final confirma que não reapareceram no source ativo.
- `untouched`, `acceptGuideForNewDistance` e `nextDistanceAfterGuide` já tinham saído do ciclo na Etapa 4 e continuam ausentes do caminho clínico. Registros antigos acima são evidência histórica, não indicação de comportamento atual.
- `distance-placement.ts` foi preservado: contém `distanceIntersections` para a ilustração estática de `hero-rebrand/hero-product-tpa.ts`. Não é construção de medida clínica nem fallback de posicionamento. Cruzamentos clínicos continuam no Paper existente.
- Writer, reconhecimento de ACK, schemas/SDK/BFF, câmera, alças, gestos, calibração e ferramentas de ângulo/círculo/TPA/TPLO não foram modificados nesta etapa. As verificações se concentram na integração dos caminhos de distância.

### Validação da Etapa 5

- **Modelo, geometria, contrato, editor, writer, resultados e histórico: 105/105**, em `tmp/distance-stage5-model-final.log`. Inclui 32 casos do harness de ciclo (18 da Etapa 4 e 14 de posicionamento/integração novos), 8 de editor/draft e 65 dos demais harnesses. O antigo teste de geometria fixa agora foi atualizado e executado, sem exclusão.
- **Workspace com Paper: 51/51**, em `tmp/distance-stage5-workspace-final.log`. Inclui os três novos cenários do controle de posicionamento: compatível com autosave pelo mesmo ID, externo com mensagem específica e nenhuma gravação, e cena indisponível sem fallback. Os asserts verificam manutenção do mesmo canvas/câmera, independência de objetos existentes e resultados oficiais sintéticos. Inclui ainda os casos pertinentes das Etapas 2–4, ACK/fit inicial, calibração linha/círculo, escala/recuperação/contexto, cliques sucessivos e ajustes durante ACK.
- **Total distinto: 156/156 aprovados** (`105 + 51`); reexecuções dirigidas não foram somadas. Isso é um recorte pertinente à Etapa 5, não execução integral do repositório nem antecipação da rodada final da Etapa 6.
- Os novos testes do hook verificam rascunho incompleto, ID/rótulo/sessão, ausência de UUID/HTTP no posicionamento local, repetição sem nova rotação/seq, exclusão do próprio alvo, referência oculta/bloqueada, rotação efetiva incluindo reflexo, offset iOS/Android, view/matriz/bounds inválidos, pontos externos sem mutação, alvo antigo, leitura restrita, conflito/exclusão, autosave e ACK anterior. A janela pré-publicação é coberta tanto no bloqueio da submissão manual quanto na permissão da submissão automática própria.
- TypeScript do app, lint dos arquivos de produção/teste alterados e verificação do SDK/contrato: exit 0. Contrato com 27 paths, 33 operações, 73 schemas e 181 referências resolvidas; checksums conferidos. Traduções `pt-BR`/`en`, UTF-8/BOM, links/fences e `git diff --check` verificados. Nenhuma dependência instalada.
- Busca do source ativo confirmou ausência de `centeredDistanceGeometry`, `placeDistanceAtReference`, `fitSegment`, `placementConflicts`, `acceptGuideForNewDistance`, `nextDistanceAfterGuide` e do comprimento fixo de 40% nos módulos de distância. O helper estático foi preservado.
- Permanecem avisos headless de React `act` e de atualização durante render em testes de troca/remoção de contexto/query já registrados anteriormente; os asserts passaram. Não há aceite global de renderização por essa execução. A falha histórica de orçamento do BFF continua fora deste escopo.
- Nenhum transporte sintético desta etapa comprova cálculo ou integração clínica remota. Não houve gravações remotas. O aceite visual/dispositivos continua com o usuário; a Etapa 6 permanece não autorizada.

Comandos principais (testes a partir de `apps/web`; checagens a partir da raiz):

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/distance-creation-cycle.test.mjs test/distance-draft.test.mjs test/distance-creation-placement.test.mjs test/distance-boundary-contract.test.mjs test/distance-plan-saving.test.mjs test/distance-plan-commands.test.mjs test/distance-result.test.mjs test/workspace-history.test.mjs test/image-plan-history.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='stage 5 workspace:|stage 4:|calibration completion fits|older panel entry|calibration read retry|calibrated Image opens|Tools stays visible during recalibration|confirmation waits|saved distances use the recalibration|revision conflict retains the draft|discarding a conflict reloads|distance creation without|external placement candidate|workspace explains an external placement|source-pixel view bounds|last persisted LINE|distance selection is clean|distance drafts survive remount|distance creation stale actions|distance creation capacity|distance saving stale click|distance saving blocks discard|canceling guidance|canceling navigation preserves|save starting while the discard|a persisted save clears|uncertain save blocks|leaving Image while|an unconfirmed save keeps|Tools starts first-time|unconfirmed recalibration stays|every explicit recalibration|calibration (line|circle) autosaves|explicit recalibration (preserves|of a full|does not select)|line calibration handoff autosaves|an initial measure request|an initial uncertain calibration|an initial calibration conflict|a late initial calibration ACK|leaving after the calibration ACK|navigation stage 10: a delayed own' test/calibration-workspace.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false -p apps/web/tsconfig.json
node packages/api-client/scripts/verify-clinical-contract.mjs
node tmp/measurement-validation/lint-with-parser.mjs src/features/cases/hooks/use-image-distance.ts src/features/cases/lib/distance-editor.ts src/features/cases/lib/distance-creation-placement.ts src/features/cases/components/case-image-workspace.tsx test/distance-draft.test.mjs test/distance-creation-cycle.test.mjs test/calibration-workspace.test.mjs
```

### Entrega da Etapa 5

- **Antes:** posicionamento explícito usava centro obrigatório da imagem e comprimento fixo, divergindo da criação por bounds.
- **Depois:** criação e posicionamento explícito reutilizam uma implementação geométrica; reset local preserva identidade, é idempotente no mesmo contexto e trata candidatos externos sem alterações silenciosas.
- **Referência seguida:** centro/comprimento/orientação/offset de `dO` e uso dos pontos pela fábrica. Não há prova de um comando de reposicionamento na referência; excluir o alvo e preservar seu ID são adaptações locais documentadas.
- **Adaptação ao projeto:** controles existentes mantidos para rascunhos incompletos, sem novo botão; mesma cena, normalização, autosave e CAS, com guard para a janela anterior ao lock manual.
- **Validação:** geometria/hook, interface com Paper, concorrência e regressões pertinentes; TypeScript, lint e SDK. Resultados discriminados acima, sem declarar execução integral ou integração remota.
- **Backend:** registro cumulativo atualizado com `objects[].id/start/end`, ordem, resultados e revisão do update. Nenhum campo/endpoint de “centralizar” necessário. Pontos externos ainda dependem de LINE point específico e rollout coordenado da Etapa 1.

Na entrega da Etapa 5, a próxima etapa era a Etapa 6. Sua execução autorizada está registrada a seguir.

## Etapa 6 — revisão, regressões e entrega consolidada (01/12/2026)

### Fluxo final para manutenção

```text
Pedir medida sem escala
  → intenção local única + reserva da próxima revisão contra envio visual
  → calibração temporária → ACK/GET oficial validado → fit efetivamente aplicado
  → consumir intenção → construir LINE própria e selecionar seus controles

Abrir Distância existente → selecionar/editar conservando geometria
Abrir sem LINE/editor ou pedir Nova distância → requestCreate
  → capturar view uma vez → calcular pontos pela política única
  → externo: resultado explícito, sem objeto/UUID/fila/HTTP desse pedido
  → compatível: identidade/rótulo/geometria próprios
    → editor livre: admitir e agendar autosave
    → autosave próprio em curso: reservar pedido em FIFO + prioridade sobre envio visual
      → confirmar a geometria mais recente → admitir próxima com revisão atual
  → writer/CAS existente → resultados oficiais do backend

Recalibração explícita sem pedido → atualizar escala/resultados, sem criar LINE
Cancelamento/contexto/falha terminal da FIFO → invalidar pedidos não admitidos
  → liberar prioridade local → autosave visual volta ao ciclo existente
```

A implementação geométrica identificável é `placeDistanceInView()`. Ela recebe bounds efetivos da cena existente em pixels originais e a última LINE aplicável: centro dos bounds, comprimento `min(width,height)/3`, orientação vertical compensada por `-Paper.rotation` sem anterior e direção anterior +95° com anterior. O caller móvel usa a translação literal transportada pela transformação já documentada; não se transforma `-95` em ângulo. Normalização ocorre depois dos pontos originais. Não há busca de colisões, fit do segmento à imagem ou fallback para 40%/centro fixo.

Referência de direção é a ordem de `document.objects[]`, inclusive LINE oculta/bloqueada, com a sobreposição/FIFO local descrita na Etapa 4. Seleção não reordena objetos. Reaplicação explícita de posição ao editor usa a mesma política excluindo o alvo, preservando ID e ordem; essa exclusão é adaptação local, sem prova de um comando equivalente na referência. Não se acrescentou um botão de reset para objetos salvos.

### Correções encontradas pela revisão final

Uma revisão independente reproduziu uma perda de pedido aceito: com dois pedidos de distância, o primeiro PATCH retido e um autosave visual pendente, o ACK tornava o editor anterior limpo. O controlador visual podia iniciar `viewer-state-set` no microtask antes do efeito da FIFO, que cancelava a continuação ao observar outra família no writer. O resultado era uma LINE apesar de dois pedidos aceitos. A mesma ausência de prioridade podia avançar a revisão entre ACK de calibração e disponibilidade da cena/fit.

Foi acrescentada uma reserva local, síncrona e idempotente em **`WorkspaceViewerState` já existente** (`holdClinicalCreation`). Não é lock remoto nem outro writer. O controlador continua capturando câmera/filtros, mas `canDrain`/envio visual aguardam enquanto houver intenções de criação reservadas. `CalibrationMeasureIntent` adquire ao registrar pedido e libera ao consumir/cancelar; a FIFO adquire ao enfileirar, conserva entre owners e libera depois de instalar o último rascunho ou ao cancelar/contexto/desmontar. A retomada visual é agendada em microtask, depois da instalação síncrona do draft. Reservas independentes não se liberam mutuamente, e uma instância descartada não afeta a substituta.

Os testes reproduzem a disputa com controlador/hook/writer reais e transporte sintético: agora a ordem é `distance-create → distance-create → viewer-state-set`, com duas LINEs, visual salvo e máximo de um writer. Cancelar o tail libera o visual após o comando já enviado. A revisão independente também verificou três owners e cancelamento durante o segundo PATCH sem perda ou retenção indevida.

Foram reforçados: cancelamento explícito da calibração inicial seguido de leitura com escala oficial sem criação residual; reserva entre ACK/fit e cena indisponível com autosave visual pendente; ausência de draft/PATCH antes do ACK; comparação completa de direção (seno **e** cosseno).

Duas expectativas antigas de testes foram alinhadas ao código ativo, preservando entregas anteriores: o BFF já admite 64 KiB para `distance-create/update` (teste antigo esperava 4 KiB); a interação já admite todo segmento de comprimento positivo, inclusive subpixel (teste antigo impunha mínimo de dois pixels). Foram testadas as fronteiras reais de bytes UTF-8, limites específicos de outras famílias e recusa de pontos coincidentes. Nenhum desses limites/regras de produção foi alterado para fazer o teste passar.

### Matriz de cobertura mínima

| Cenário | Evidência local executada | Limite da prova |
| --- | --- | --- |
| Primeira linha sem anterior | `distance-creation-placement`, workspace de conclusão/fit: centro, um terço, rotação compensada e extremos contra Paper | Sem comparação visual remota |
| Anterior deslocada/inclinada | Quatro direções e matriz não quadrada, +95°, centro atual independente, anterior intacta | Geometria determinística local |
| Várias linhas / seleção antiga | Ordem, hidden/locked, seleção e editor de objeto antigo nos harnesses de política/ciclo | Serviço ainda deve garantir ordem |
| Zoom, pan, rotação, espelho | Reader comparado à câmera/Paper reais, resize e RAF pendente; regressões de câmera/gestos | Dispositivos ficam com o usuário |
| Confirmação da calibração | PUT retido sem draft/PATCH; ACK oficial e fit antes dos extremos; GET de resposta perdida | Transporte sintético |
| Cancelamento da calibração | Token e UI explícita; leitura posterior com escala não restaura pedido; saída/contexto/conflito | Sem replay clínico remoto |
| Gravação em andamento | Pedidos rápidos, ajustes durante ACK, retorno à geometria anterior, pre-publicação e writer único | Admissão visual serial é adaptação CAS |
| Concorrência visual | FIFO e scale/fit mantêm prioridade; liberação/cancelamento devolvem envio visual | Reserva só da sessão frontend |
| Troca de imagem/contexto | Imagem, matriz, QueryClient, query removida, desmontagem e navegação; nenhum efeito tardio na nova imagem | Recuperação clínica continua isolada pelo writer |
| Pontos externos | Candidato exato, barreiras antes de UUID/editor/HTTP, mensagem e ausência de retry/clipping; leitura antiga continua recusando externo | Integração externa ainda bloqueada |
| Reabertura | IDs/extremos/ordem em GET sintético e QueryClient novo; última LINE oculta continua referência | Round-trip autenticado pendente |
| Backend oficial | Valores retornados deliberadamente diferentes da estimativa local; comando não aceita resultado forjado | Não comprova cálculo do serviço |

### Resultado das verificações

- Rodada ampliada inicial: **588 testes, 552 aprovados e 36 falhas**. Duas eram as expectativas antigas corrigidas acima; as outras 34 pertencem a `tplo-confirmation.test.mjs`, que não fornece `window.requestAnimationFrame` ao harness antigo. O erro ocorre na montagem do hook de câmera, antes da criação de distância. O harness e `use-viewer-camera.ts` estão sem diferenças em relação ao HEAD; não foram reestruturados nem se alterou TPLO para corrigir essa infraestrutura fora do escopo. Log: `tmp/distance-stage6-regressions-initial.log`.
- Rodada final de **41 arquivos de módulos: 559/559 aprovados**, incluindo distância, calibração, contratos/BFF, writer, histórico, câmera, gestos, Paper, raster e módulos de ângulo/círculo/TPA/TPLO pertinentes. Somente o harness TPLO antigo identificado acima foi retirado desta rodada final; sua falha permanece registrada. Log: `tmp/distance-stage6-regressions-final.log`.
- Workspace/Paper no recorte final: **64/64 aprovados**, incluindo os três novos casos de UI, fluxo das Etapas 2–5, autosave visual, navegação, histórico e reset. Log: `tmp/distance-stage6-workspace-final.log`.
- Total distinto aprovado nos recortes finais: **623/623 (`559 + 64`)**. Não é execução integral nem alegação de suíte global verde: os 34 casos do harness TPLO antigo permanecem falhando na rodada ampliada inicial. Reexecuções dirigidas/probes não foram somados.
- TypeScript do app (`--noEmit --incremental false`), lint de todos os arquivos TS/TSX e harnesses alterados pelas etapas, verificador do SDK/contrato e `git diff --check`: exit 0. JSON, UTF-8/BOM, links/fences e ausência dos caminhos antigos conferidos. Contrato fixado continua com 27 paths, 33 operações, 73 schemas e 181 referências/checksums válidos. Nenhuma dependência instalada, build/deploy/commit ou gravação clínica remota executada.
- Persistem avisos React headless de `act` e de atualização durante render nos cenários de remoção/troca de contexto já descritos. Os testes aprovados não são aceite global de renderização. O guia Next instalado solicitado pelo AGENTS não está em `next/dist/docs`; o README instalado foi consultado e não foram alteradas APIs de Next nesta etapa.
- O manifesto `docs/testing/distance-creation-final-evidence-2026-12-01.json` e os logs em `tmp/` são relatórios locais, não versionados. As contagens desta seção registram a rodada de 01/12/2026, não a validação do código atual.

Os testes de módulos usam o comando padrão Node já adotado nas etapas (`--experimental-transform-types --test --test-concurrency=1`); os arquivos e o filtro completo do workspace estão no manifesto. TypeScript, lint e verificador usam os mesmos comandos das Etapas 4/5, agora incluindo `workspace-viewer-state`, seus testes e os testes BFF/interação atualizados.

### Entrega da Etapa 6 e pendências finais

- **Antes:** as Etapas 2–5 estavam verificadas por recortes, mas a disputa de envio visual com intenções clínicas não tinha reprodução e duas expectativas de teste ainda estavam antigas.
- **Depois:** corrida reproduzida e corrigida por reserva no controlador existente; cancelamento/ACK/fit/ciclo e regressões ampliadas executados, com matriz de evidência e documentação final. Objetos, valores oficiais, CAS, câmera e ferramentas existentes preservados.
- **Referência seguida:** regras geométricas e `Measure → checkScale → calibração quando necessária → criação independente → seleção/controles`. Não se copiou protocolo remoto nem se atribuiu à referência nossa reserva/FIFO/reset.
- **Adaptação ao projeto:** um editor/writer por imagem, admissão visual serial, intenção local de medir e prioridade temporária sobre envio visual; câmera/filtros continuam capturados. Offset móvel e reset mantêm as adaptações declaradas nas etapas anteriores.
- **Validação:** 623 testes finais aprovados, checagens estáticas/contrato aprovadas, 34 falhas preexistentes do harness TPLO registradas. Testes visuais e iOS/Android continuam com o usuário. Sem confirmação clínica remota autenticada.
- **Backend:** [pacote cumulativo final](./backend-distance-external-points.md) pronto para encaminhamento, com `PlanLine.start/end.x/y` externo específico, rollout de contrato/leitores, ordem/IDs, cálculo oficial e CAS/ACK. A reserva da Etapa 6 não exige campo ou endpoint novo.

O trabalho frontend autorizado nas seis etapas está entregue. **Fidelidade completa permanece pendente** nos pontos externos e nas verificações visuais/remotas. Liberar só a escrita do backend não basta: leitores, histórico e interação específica de distância precisam aceitar a representação antes da ativação. Não se ampliou o schema global nem se ocultou essa limitação.
