# Plano de implementação — Navegação e gestos do visualizador

Status em 30/11/2026: Etapa 0 concluída documentalmente; etapas 1–5
implementadas e verificadas tecnicamente. Etapas 5A–5C implementadas: radiografia,
composição TPLO e desenhos clínicos usam a mesma cena Paper; os renderers
DOM/SVG substituídos foram retirados. Etapa 6 implementada e revisada tecnicamente:
as cinco famílias compartilham a política de edição precisa e precisão por clique.
Etapa 7 implementada e revisada tecnicamente: dois ponteiros combinam pan,
pinça e rotação visual na câmera comum, com gates por alvo/plataforma.
Etapa 8 implementada e revisada tecnicamente: posicionamento, desenho parcial,
edição e rotação clínica TPLO conferidos sob a câmera comum.
Etapa 9 implementada e revisada tecnicamente: dial, mão opcional e atalhos
contextuais usam a câmera/cena comuns. Etapa 10 implementada e revisada
tecnicamente: câmera isolada por contexto e integração com autosave/ACK
consolidada. Em 30/11/2026, a pedido do usuário, persistência visual integrada ao
frontend/BFF conforme 6.2; round-trip no serviço e aceite visual ainda pendentes.
Etapa 11 reaberta a pedido do usuário: histórico global R19 implementado no
frontend/BFF, com validação técnica e integração remota ainda discriminadas abaixo.
R20 foi excluído da migração por decisão do usuário (somente exclusão explícita).
Etapa 12 não iniciada.
Aceite visual, renderer real e entrega das imagens/CORS
continuam pendentes.
A câmera comum está ligada ao visualizador; o aceite visual permanece com o
usuário. Wheel, botões mantidos, teclas +/- e doubletap usam o controlador de
zoom comum. Pan contextual, seleção por alvo e timer de chrome estão conectados;
câmera multitoque usa uma sessão e composição únicas, sem aplicação duplicada
de deltas. A Etapa 8 integrou os gates específicos dos fluxos TPLO sem alterar
a matriz clínica, resultados ou seus canais de confirmação. A Etapa 9 conecta
controles/atalhos e consolida os ajustes por teclado no keyup, sem novo writer.
Revisão arquitetural de 28/11/2026: concluir 5A → 5B → 5C antes da Etapa 6.
A inclusão arquitetural foi documental; a entrega posterior da Etapa 5A iniciou
a migração. A 5B retirou o gate TPLO do caminho ativo; a 5C retirou o fallback
gráfico e a interface legada. Falha do motor bloqueia a superfície e oferece
recuperação acessível, preservando câmera e rascunhos.

Objetivo: reproduzir a infraestrutura e os comportamentos de navegação observados
no VPOP, usando Hammer.js para reconhecer gestos, uma cena Paper para radiografia,
composição e geometria, e um controlador comum para navegação, seleção e edição.
Controles de interface permanecem em HTML; a unificação se refere ao conteúdo
gráfico do visualizador, não à conversão de menus e formulários em canvas.

Executar uma etapa por vez. Ao concluir cada etapa, registrar entrega, validação,
antes × depois, evidência seguida e adaptações. Uma etapa implementada ainda
pode ter aceite visual pendente. O usuário fará os testes visuais e em dispositivos;
checagens estáticas e testes locais de geometria/estado podem acompanhar a implementação.

## Ajuste visual autorizado em 30/11/2026 — controles do quadro

Após a Etapa 11, o usuário solicitou reorganizar os controles conforme as duas
capturas fornecidas. Este ajuste não inicia a Etapa 12 nem altera o contrato
clínico ou o escopo das ferramentas.

- Rotação visual passa da barra superior ao canto inferior direito do quadro:
  disco de 48 px com ponto branco de 12 px, sem ícone no centro. Mantém o dial
  existente, captura de ponteiro, setas de 1°, atualização pela apresentação da
  câmera e consolidação ao terminar.
- Zoom `−/+` fica imediatamente abaixo do disco, usando o mesmo controlador e
  comportamento de manter pressionado. O percentual sai da barra visual e
  continua disponível como texto acessível.
- Os botões visíveis de desfazer/refazer saem da barra a pedido do usuário.
  O ledger global, atalhos Ctrl/Cmd+Z, Shift+Z/Y, swipes e recuperação de recibos
  continuam disponíveis. Remover esses botões não remove o histórico.
- “Ajustar à tela” é substituído por “Recarregar visualizador”. Evidência adicional
  no index fornecido: `vqe`, ~2.945.557, recebe `reloadIframe`; o caller `kqe`,
  ~3.101.970, faz `o.current.src = o.current.src`. A inicialização `CZ/ie`,
  ~2.534.850, recria o projeto/raster e aplica propriedades da cena. Isso confirma
  reload completo do visualizador, não apenas reconstrução da cena Paper.
  A interpretação inicial de que isso exigia preservar a pose local foi corrigida
  na revisão abaixo; a chamada isolada não comprova essa preservação.
- Adaptação local: reconstruir a cena Paper e recarregar o asset com o estado
  atual da câmera, display, objetos e rascunhos. Não recarregar a página inteira,
  descartar inputs, limpar o histórico ou disparar escrita/refetch clínico.
  O último enquadramento e as transformações clínicas são preservados.
- Controles ficam fora da superfície que recebe edição/gestos, para não criar
  pontos nem mover ferramentas ao usar dial/zoom. Avisos de imagem/textura são
  deslocados para não cobrir o conjunto inferior direito. Ocultar/revelar chrome
  continua afetando os controles secundários, com Escape para reapresentá-los.

Validação deste ajuste: 18 testes distintos aprovados nos dois harnesses
existentes, com dois casos novos. Incluem posição/separação dos controles,
dial por ponteiro/teclado, zoom mantido, chrome, swipes, reload após navegação,
fullscreen, rascunho não salvo sem requisições e recuperação de falha do motor.
Recarregar mantém o histórico sem criar entrada duplicada e deixa apenas uma
cena/canvas ativos; a cena anterior é descartada. TypeScript e ESLint dos testes
aprovados; traduções, UTF-8, whitespace e ausência de comentários novos em TSX
conferidos. As primeiras execuções paralelas excederam a memória do ambiente;
as verificações foram concluídas separadamente com os logs preservados em
`tmp/viewer-controls-20261130/`. Não houve instalação ou alteração no backend.
Aceite visual e dispositivos permanecem com o usuário. O checklist de 6.2 para
persistência remota após todas as etapas continua pendente.

### Reload como reset geral — confirmado pelo usuário em 30/11/2026

O usuário confirmou expressamente que o Reload da referência reinicia o processo,
perdendo calibração e marcações e exigindo nova calibração. Essa observação direta
fecha a semântica solicitada, além da evidência estática de navegação do iframe.
Ela substitui a interpretação anterior de preservar o estado local e não deve
ser confundida com uma comprovação, pelo index, de um endpoint de reset.

**Antes × depois:** a primeira implementação só reconstruía Paper/asset e
preservava câmera/drafts. O fluxo atual envia `plan-reset` pelo writer e pelo
BFF existentes, limpa o plano por uma gravação atômica e, após confirmação,
limpa drafts, seleções, display e histórico, recria o canvas e volta à câmera
inicial. O painel retorna à calibração. Estado antigo não deve reaparecer ao
reabrir a imagem nem pelo histórico anterior. Sem novos controles ou diálogo
adicionados ao fluxo solicitado.

**Escopo remoto:** remover todos os objetos, inclusive implantes, calibração,
TPLO/landmarks, qualidade e inputs adicionais. Campos visuais existentes voltam
aos defaults. A identidade da imagem e o arquivo original permanecem; revisão
avança em 1, nunca retorna a zero. O comando navegador/BFF contém apenas kind e
baseRevision; o BFF continua usando GET + um PUT completo, sem segundo writer.

**Confirmação e recuperação:** durante a gravação não reconstruir o canvas como
se tivesse concluído. Erro/conflito/incerteza mantém os ajustes e recibos;
conferir resposta perdida por GET, sem replay cego nem rebase. Limpar o histórico
somente ao confirmar o reset. Objetos bloqueados e permissões/regras clínicas
continuam protegidos. Contexto/matriz substituídos não recebem efeitos locais
de uma resposta antiga.

**Responsabilidade do backend:**
[backend-plan-reset.md](./backend-plan-reset.md) detalha o estado final e o aceite.
O backend deve invalidar os resultados e devolver revisão clínica `null`/ausente
ou `DRAFT` com confirmações falsas, preservando auditoria, ou recusar o reset
conforme sua regra de negócio. O BFF não forja aprovação/desaprovação e não
considera aprovação/confirmações antigas um reset bem-sucedido. Essa exigência
é uma pendência real de validação/ajuste do serviço. Nenhum PUT clínico remoto
foi executado pela implementação.

**Validação técnica do reset:** 35 testes distintos aprovados em cinco arquivos,
13 novos. Schema/BFF cobre todas as famílias de objetos, inputs adicionais,
campos visuais, locks, CAS, resposta incompatível e revisão clínica antiga.
Controller cobre uma escrita, confirmação tardia, erro/incerteza/conflito,
pausa de drafts, retry sem rebase, leitura em erro, contexto/matriz e limpeza do
histórico. O workspace real cobre iniciar novamente, reabrir vazio, retorno à
calibração, câmera inicial, bloqueio durante reset e conferir por GET sem repetir
PATCH. Regressões de autosave sucessor/ACK e atalhos/swipes continuam aprovadas.
TypeScript e ESLint dos quatro arquivos de teste alterados aprovados, sem erros;
traduções, UTF-8, links, whitespace e ausência de comentários novos conferidos.
Os dados e resultados de backend usados nos testes são sintéticos.

Os 18 testes do ajuste visual anterior comprovavam a semântica local anterior;
não constituem aceite deste reset. Validação atual e baseline ficam em
`tmp/viewer-reset-20261130/`; os casos de reload foram adaptados ao novo contrato.
Aceite visual e ambiente real permanecem com o usuário. Etapa 12 não iniciada.
A integração visual foi autorizada e implementada posteriormente, conforme 6.2.

### Barra superior e download JPG — ajuste solicitado em 30/11/2026

**Antes × depois:** botões avulsos na barra arredondada foram substituídos por
uma barra com grupo de ferramenta atual e seta para selecionar ajuste ou mão,
seguido de download, Reload e tela cheia. Ícone de seleção reproduz o SVG enviado;
demais ações usam ícones de 16 px após ajuste solicitado pelo usuário. Botões de
32 px e padding menor compactam a barra. O badge inferior esquerdo foi removido,
mantendo dicas nos botões e instruções acessíveis. Removido o override de stroke 1; as ações
usam traço 1,5 e seleção/seta preservam os paths SVG fornecidos. O azul ativo usa
`--case-progress-label-active`, o mesmo de brilho/contraste. Cores adaptadas aos tokens do
projeto. O HTML anexado não contém o CSS das classes privadas, portanto medidas
e cores são adaptações explícitas, sem alegar igualdade visual comprovada.

**Decisão fechada pelo usuário:** exportar JPG com as marcações. O arquivo copia
o canvas exibido, com fundo opaco, qualidade 0,95, câmera/filtros e resolução
atual da visualização; não inclui a interface HTML. Não é exportação na resolução
original nem uma operação de salvamento clínico. Nenhum endpoint novo ou ajuste
de backend é necessário para esse download. Reset completo e controles inferiores
mantêm seus comportamentos. O painel de quadrantes não foi redesenhado nesta entrega.

**Revisão técnica:** seis testes distintos aprovados: três do encoder/nome de
arquivo, dois novos de menu/download no visualizador e uma regressão de controles
e Reload. Cobrem foco, teclado, JPEG, fundo opaco, falhas e conclusão tardia após
troca de imagem. TypeScript aprovado; ESLint dos testes aprovado. O ESLint atual
do repositório não configura parser TypeScript e recusa arquivos TS/TSX, limitação
preexistente mantida explícita. Pixelização nativa, JPG final e aparência em
dispositivos/fullscreen permanecem para aceite visual do usuário. Etapa 12 não iniciada.

## 1. Critério de fidelidade

Fidelidade significa reproduzir regras, prioridades, parâmetros e resultados
observáveis confirmados na referência, com responsabilidades equivalentes.
Não basta instalar Hammer.js ou ligar um evento de scroll.

- Manter identificação da evidência usada para cada comportamento.
- Distinguir comportamento confirmado, adaptação necessária e ponto ainda não
  confirmado. Não apresentar uma adaptação como código idêntico ao VPOP.
- Preservar nossas coordenadas da imagem original, resultados oficiais do backend,
  contratos, permissões, revisões e tratamento de erros.
- Não adicionar atalhos ou gestos por conveniência e atribuí-los à referência.
- Não considerar a sensação de fluidez comprovada apenas pelo uso das mesmas
  bibliotecas. O aceite final inclui comparação visual e de resposta aos gestos.

Fonte principal: arquivo fornecido pelo usuário, `Texto colado.txt`, contendo
o index compilado da referência, com 3.120.319 bytes e SHA-256
`7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`.
Os offsets abaixo são posições de caracteres no texto decodificado em UTF-8;
identificadores minificados valem para esse arquivo, não para versões futuras.

O index importa `H as Pf` de `hammerjs-nEM_EZ1D.js`. O usuário forneceu depois
esse módulo em `import {g as Ye} from .dicom.ts-ChX.txt`; o wrapper termina em
`export {Xe as H}`, compatível com a importação do index. Sua análise está na
seção 2.1. Agora temos a configuração da aplicação e os mecanismos internos
de reconhecimento. A identidade exata do pacote instalado pelo VPOP ainda
não pode ser deduzida apenas do banner do arquivo.

Documentação primária complementar:
[API do Hammer.js](https://hammerjs.github.io/api/) e
[touch-action](https://hammerjs.github.io/touch-action/).
O Manager coordena reconhecedores; `recognizeWith` permite reconhecimento
simultâneo e `requireFailure` estabelece dependências entre reconhecedores.
A política de `touch-action` depende dos gestos habilitados. Usar essas regras
para interpretar a configuração explícita da referência.

## 2. Evidências confirmadas

| ID | Evidência no index | Comportamento a reproduzir |
| --- | --- | --- |
| R01 | `dIe=({canvas:e})`, aproximadamente 2.523.250–2.533.100 | Controlador de navegação associado ao canvas; consulta seleção e propriedades da cena. |
| R02 | Manager, aproximadamente 2.523.670–2.524.370 | `Pan` com `threshold:5`, `pointers:0`; `Pinch` e `Rotate` com dois ponteiros e `threshold:0`; Tap de um toque e doubletap de dois toques, ambos com um ponteiro. |
| R03 | Mesmo Manager e chunk Hammer | Swipes laterais de três dedos são coordenados com pan/pinça/rotação por relações explícitas e pelos bloqueios de três toques nos handlers nativos. `requireFailure` é recíproco nesta implementação; não representar essas relações como uma prioridade unilateral. |
| R04 | Handler `wheel`, aproximadamente 2.525.100–2.525.850 | Scroll vertical alimenta zoom, sem teste de Ctrl. Há processamento agrupado e atualização via `view.onFrame`. |
| R05 | Mesmo handler | Sensibilidade `8e-5`; fator acumulado limitado a `[0.8,1.2]`; zoom calculado por multiplicação e arredondamento a três casas; debounce de 25 ms, com `maxWait:25`. |
| R06 | Debounces do zoom | Após 100 ms sem novos eventos, interrompe o frame de zoom; a consolidação das propriedades usa outro debounce de 500 ms. São dois momentos distintos. |
| R07 | Constantes e `zoomRatio`, aproximadamente 280.000, 2.511.750 e 2.533.220 | Limites calculados com `0.9 × zoomRatio` e `10 / zoomRatio`, arredondados a duas casas. `zoomRatio` deriva do tamanho da view e do raster, com teto de `0.3`. |
| R08 | Handler de pinça, aproximadamente 2.524.370–2.525.100 | Parte do zoom inicial do gesto e usa o centro do gesto para compensar o centro da câmera. |
| R09 | Handler de pan, aproximadamente 2.526.300–2.527.350 | Converte deslocamento de tela dividindo pelo zoom e compensando a rotação da view; atualiza `view.center`. |
| R10 | Hit tests, aproximadamente 2.527.350–2.530.500 | Identifica alvo e seus pais; distingue ferramenta selecionada, alça, precisão, raster e controles especiais. Há condições específicas de Android. |
| R11 | `MeasuringLine`, aproximadamente 943.000–944.500 | Arraste do corpo atua na linha selecionada, respeita `lockAngle`, evita disputar movimento com uma alça e atualiza geometria localmente. |
| R12 | `Ci`, aproximadamente 721.400–723.800 | Alça trata mouse down/drag/up, interrompe propagação, move por delta e chama o proprietário. Clique sem arraste alterna precisão; padrão de raios 20/100 pixels de tela. |
| R13 | `doubletap` no controlador | Amplia por fator `1.2`, limitado pelos limites da câmera e condicionado ao alvo. |
| R14 | Handler `tap` | Seleciona/deseleciona ferramentas; pode alternar visibilidade dos controles com espera de 300 ms. A sequência de tap/doubletap precisa ser preservada. |
| R15 | Handler de rotação, aproximadamente 2.525.900–2.526.300 | Dois dedos podem rotacionar a câmera; existe tratamento próprio para a ferramenta de cunha selecionada em modo inicial. |
| R16 | `wZ`, aproximadamente 2.516.000–2.523.250 | Teclas `+/-` mantêm zoom por frames; setas atuam no alvo selecionado ou na câmera; há rotação por vírgula/ponto. Keyup encerra/consolida a operação. Campos de texto são protegidos. |
| R17 | `lIe`, aproximadamente 2.511.750–2.513.900 | Botões de zoom mantidos pressionados usam fatores próximos de `1.02/0.98` por frame; existe dial de rotação da câmera. |
| R18 | Fim de gesto e `setSceneProperties` | A câmera é atualizada localmente durante o gesto; zoom, centro e rotação são consolidados em propriedades da cena depois. |
| R19 | Swipe de três dedos e `wZ` | Esquerda chama desfazer; direita chama refazer. O histórico contém alterações de ferramentas e de cena, não apenas o reconhecimento do swipe. |
| R20 | `MeasuringLine.onMouseUp` e outros handlers | Há caminhos de remoção associados a deltas grandes. Em `MeasuringLine`, o último delta >70 unidades Paper dispara remoção, sem cálculo de velocidade. Decisão do usuário em 30/11/2026: manter somente exclusão explícita nesta migração. |

### 2.1. Estudo complementar do módulo Hammer fornecido

Fonte: `import {g as Ye} from .dicom.ts-ChX.txt`, 41.674 bytes, 1.189 linhas,
SHA-256 `dc82ed4552458c67df2ec10a762d88c2c5976fcd46f1dec0c32a98b3447f3cae`.
Leitura estática; o módulo não foi executado e não foi incorporado ao app.

**Identificação da biblioteca.** O banner e `C.VERSION`, na linha 973, declaram
`2.0.7`. Isso identifica a versão interna declarada, mas não prova
`hammerjs@2.0.7` no package manager: o
[artefato oficial da tag v2.0.8](https://raw.githubusercontent.com/hammerjs/hammer.js/v2.0.8/hammer.js)
também tem esse banner. Usar `hammerjs@2.0.8` como candidato de distribuição
para a etapa 3, verificando o conteúdo distribuído e os comportamentos abaixo
antes de fixar o lockfile. Não afirmar igualdade integral do bundle sem comparação.

O import de `Ye` é utilizado apenas no wrapper de interoperabilidade do export.
Ele não fornece reconhecimento de gestos ou integração DICOM a essa biblioteca.
Não copiar o wrapper nem criar dependência DICOM para instalar Hammer no app.

#### Evidências que o index sozinho não expunha

| ID | Linhas do chunk | Confirmação e consequência |
| --- | --- | --- |
| H01 | 157–208 | Seleção automática de input: `inputClass` explícito; senão PointerEvent; senão touch em dispositivo identificado como móvel; senão combinação touch/mouse; senão mouse. Não escolher um input só pelo nome da plataforma. |
| H02 | 347–415 | Mouse começa pelo botão esquerdo; PointerInput aceita botão principal ou toque. Movimento/fim usam listeners da janela. Botão do meio/direito não são atalhos de pan fornecidos por essa configuração. |
| H03 | 210–250, 304–345 | `center` usa `clientX/clientY` arredondados; escala deriva da distância entre dois ponteiros. O controlador deve converter o centro para coordenadas locais do canvas. Não tratar esse centro como posição subpixel de uma ponta clínica. |
| H04 | 210–223 e 397–415 | No fim/cancelamento, `pointers` ainda inclui ponteiros encerrados; a remoção do PointerInput ocorre depois do callback. Usar `eventType`, `changedPointers`, `isFirst` e `isFinal` para terminar sessões. |
| H05 | 499–554 | O input combinado deduplica mouse sintético após toque, com janela de 2.500 ms e proximidade de 25 CSS pixels em cada eixo. Não executar novamente edição por mouse sintético em paralelo. |
| H06 | 556–625 | `touchAction:'compute'` reúne necessidades dos reconhecedores habilitados; pinça/rotação pedem `none`. Há fallback de `preventDefault` quando o suporte nativo não atende. O listener wheel separado não pertence a esse mecanismo. |
| H07 | 651–672 | Tanto `recognizeWith` quanto `requireFailure` criam relação recíproca. Reproduzir as chamadas/ordem da referência, sem converter `requireFailure` em uma fila de precedência unidirecional. |
| H08 | 737–822 | `pointers:0` aceita qualquer quantidade. Pan herda todas as direções; no VPOP o limiar efetivo é movimento maior que 5 CSS pixels, e não o preset horizontal. |
| H09 | 881–904 | Swipe herda distância maior que 10 CSS pixels, velocidade absoluta maior que 0.3 CSS px/ms e exige `maxPointers` igual à quantidade configurada. Os swipes do VPOP usam três dedos e direções laterais explícitas. |
| H10 | 906–966 | Tap usa duração menor que 250 ms, deslocamento menor que 9 CSS pixels, intervalo entre taps menor que 300 ms e proximidade menor que 10 CSS pixels. Doubletap muda a quantidade de taps para 2; os outros defaults permanecem. |
| H11 | 968–1018 | `Hammer(element)` instala o preset; `new Hammer.Manager(element)` não o instala automaticamente. O index usa Manager e adiciona sete reconhecedores. `Press` existe na biblioteca, mas não está instalado no controlador estudado. |
| H12 | 1029–1042 e 906–966 | Ordem de inserção, reconhecedor corrente, estado e simultaneidade determinam a emissão. Tap simples e doubletap não possuem relação explícita no Manager do VPOP; não adicionar atraso/failure entre eles por presumir o preset. |
| H13 | 165, 268–288 e 499 | Os 25 ms do cálculo de velocidade do Hammer, o debounce de 25 ms do wheel e a janela de 2.500 ms de deduplicação são mecanismos diferentes. Nenhum é o autosave de 500 ms do nosso editor. |
| H14 | 1094–1125 e 1180–1188 | O módulo acessa `window/document` na avaliação. `destroy()` remove input/listeners do Manager e restaura `cssProps`, mas não limpa por si só os timers da aplicação, todos os timers dos reconhecedores ou o estilo `touch-action` previamente alterado. Carregamento e limpeza precisam ser controlados pelo hook cliente. |

#### Configuração efetiva a preservar

Ordem de inserção observada no index, combinada com os defaults deste chunk:

| Ordem | Reconhecedor | Configuração efetiva |
| --- | --- | --- |
| 1 | Swipe esquerdo | `event:'swipeleft'`, `pointers:3`, direção esquerda; distância >10, velocidade absoluta >0.3. |
| 2 | Swipe direito | `event:'swiperight'`, `pointers:3`, direção direita; mesmos defaults de distância/velocidade. |
| 3 | Pan | `threshold:5`, `pointers:0`, todas as direções; `requireFailure` dos dois swipes. |
| 4 | Rotate | `threshold:0`, `pointers:2`; simultâneo com Pan e os dois swipes; `requireFailure` dos swipes. |
| 5 | Pinch | `threshold:0`, `pointers:2`; simultâneo com Pan, swipes e Rotate; `requireFailure` dos swipes. |
| 6 | Doubletap | `event:'doubletap'`, `taps:2`, `pointers:1`; defaults H10. |
| 7 | Tap | `event:'tap'`, `taps:1`, `pointers:1`; defaults H10. |

Pinch e Rotate são habilitados ao serem criados dessa forma. A informação genérica
de que ficam desabilitados por padrão se refere ao preset de `Hammer(element)`,
que o VPOP não usa nesse controlador.

Os handlers nativos do index desabilitam Pan/Rotate/Pinch durante três toques.
Essa regra faz parte da coordenação dos swipes e precisa continuar junto das
relações acima. No Android também existem bloqueios de pan ligados à seleção,
à alça e à ferramenta de precisão; o input automaticamente escolhido pelo Hammer
não substitui essas regras da aplicação.

#### Interação clínica e reconhecimento de navegação

No VPOP, Hammer reconhece os gestos de navegação e os taps. As pontas `Ci` e o
corpo de `MeasuringLine` têm seus próprios handlers Paper de mouse down/drag/up.
Essa divisão deve ser preservada pelos adaptadores da nossa arquitetura:

- O movimento de uma ponta vem de coordenadas/deltas precisos do evento bruto
  ou do Paper. Não encaminhar automaticamente `Hammer.center` arredondado para
  o ponto anatômico ou de medida.
- O limiar de 5 pixels é do pan da câmera. Não inseri-lo no arraste de toda alça
  clínica, produzindo atraso, salto ou alteração de precisão.
- O clique que alterna precisão depende de `Ci.data.hasDragged`, definido pelo
  arraste Paper. Não substituir essa condição apenas pelo recebimento de `tap`.
- Um reconhecedor pode reconhecer o gesto sem ser o responsável pela edição.
  O alvo e os bloqueios da aplicação continuam decidindo se a câmera se move.

#### Tap simples e duplo: consequência para a UX

O VPOP adiciona Doubletap antes de Tap e não configura `tap.requireFailure(doubletap)`
nem a simultaneidade entre esses dois. Com os defaults fornecidos, o primeiro
tap válido pode selecionar imediatamente; no segundo, o Doubletap pode reconhecer
antes de Tap. Não transformar todo clique em uma espera obrigatória de 300 ms.

Os 300 ms de ocultação/mostra dos controles encontrados no index são um timer
da aplicação. O handler de doubletap cancela esse timer quando amplia o fundo.
Esse timer é separado do intervalo de reconhecimento entre os taps.

#### Ajustes necessários na implementação planejada

1. Etapa 0: incluir H01–H14 na matriz e manter explícita a diferença entre versão
   interna e distribuição do pacote. A lacuna do conteúdo do chunk foi resolvida.
2. Etapa 3: usar Manager com lista explícita, na ordem observada; não inicializar
   pelo preset e depois tentar desabilitar reconhecedores extras. Planejar limpeza
   dos reconhecedores e do `touch-action` que o nosso hook possuir.
3. Etapa 4: manter wheel nativo e seus debounces separados do cálculo de velocidade
   do Hammer. Não presumir que instalar a biblioteca adiciona zoom por scroll.
4. Etapa 5: preservar a resposta de seleção no primeiro tap e testar a sequência
   tap/doubletap, sem criar uma latência artificial de seleção.
5. Etapa 6: manter a precisão dos eventos de edição e evitar limiar Pan nas pontas.
6. Etapa 7: tratar contagem de ponteiros ao encerrar/cancelar usando H04, conservar
   as relações recíprocas e os bloqueios de três dedos do index.
7. Etapa 12: acrescentar aceite de deduplicação, limiares e limpeza. Nenhum desses
   resultados de análise está sendo marcado como validação visual de dispositivo.

O scroll observado altera `view.zoom` sem compensação pelo cursor. Pinça tem
compensação pelo centro do gesto. Zoom ancorado no cursor seria uma mudança de
comportamento e não entra como reprodução fiel desta versão.

Não foram confirmados atalhos de pan por barra de espaço, botão do meio ou botão
direito. Não incluí-los como equivalência presumida.

## 3. Situação atual do projeto

| Responsabilidade | Como está hoje | Ponto principal |
| --- | --- | --- |
| Zoom | Wheel agrupado, botões/teclas por frame e doubletap ×1.2, com unidades, limites e arredondamentos por origem; percentual relativo ao fit | `viewer-zoom-controller.ts`, `use-viewer-navigation.ts` e `viewer-camera.ts` |
| Pan | Contextual no fundo/alvo não selecionado conforme gates; mão explícita preservada. `panstart` captura a âncora e `panmove` alimenta a câmera comum, com consolidação no fim | `viewer-context-controller.ts`, viewer e apresentação de câmera |
| Reconhecimento | Manager cliente com sete reconhecedores, sessões normalizadas, pan/tap/doubletap e arbitragem do Pointer preciso; câmera multitoque permanece futura | `use-viewer-navigation.ts` e `viewer-gesture-manager.ts` |
| Seleção/edição | Alvo inicial decide edição, câmera ou bloqueio. Tap seleciona imediatamente; fundo pede deseleção aos guards. Criação e edição clínica conservam seus adaptadores | Viewer, `viewer-context-controller.ts`, hook de marcadores e `viewer-editor.ts` |
| Câmera Paper | Mesmo canal de câmera para raster/medidas e caminhos transitórios DOM/SVG; matriz direta/inversa comum | `paper-marker-scene.ts`, `use-viewer-camera.ts` |
| Marcações Paper | Calibração, Distância, Ângulo, Círculo e TPA compartilham a cena | Camadas `paper-*-layer.ts` |
| TPLO e imagem | Mesmo asset filtrado fornece origem mascarada e fragmento com matriz clínica; corte, contornos, vértices, textos e alça na cena Paper | `paper-raster-layer.ts`, `tplo-raster-composition.ts`, `paper-tplo-layer.ts` e dados tipados do viewer |
| Renderização gráfica | Host único para raster, medidas e TPLO; produção usa `tploOverlay` tipado em vez de produtor SVG | 5A–5C entregues; fallback gráfico e interface `renderOverlay` retirados; aceite visual/renderer real pendentes |
| Conversão de coordenadas | Inversa da câmera localiza entrada; adaptadores usam retângulo virtual sem rotação e tolerâncias CSS. O bounding box da imagem girada não decide picking | `viewer-camera-presentation.ts`, viewer e hook de marcadores |
| Gravação | Writer por imagem; autosave comum das medidas; confirmação oficial por revisão | `image-plan-saving.ts`, `use-measurement-autosave.ts` |
| Dependências | Paper existente; Hammer 2.0.8 e tipagem 2.0.46 declarados diretamente e fixados na Etapa 3 | `apps/web/package.json` |

Os caminhos citados nesta seção são relativos a
`apps/web/src/features/cases/`, salvo indicação contrária.

## 4. Arquitetura de destino e invariantes

Um módulo comum de navegação terá interface pequena para o visualizador e
concentrará câmera, ciclo do gesto, prioridades e cancelamento. Adaptadores das
ferramentas fornecem o alvo e aplicam alterações ao rascunho existente.
O módulo de cena concentrará raster, composição TPLO e geometrias no mesmo
PaperScope/Project/View, conforme a revisão arquitetural em 4.5.

```text
Hammer.Manager + wheel nativo + teclado + controles visíveis
                       |
              controlador de interação
             /                         \
     gesto de câmera              gesto de ferramenta
          |                             |
   câmera local por frame       geometria local / prévia
          |                             |
  cena Paper: raster + gráficos  rascunho existente
          |                             |
  consolidação do viewport      writer/autosave existente
```

Propostas de nomes, não arquivos a criar antecipadamente:

- `lib/viewer-camera.ts`: estado e transformações da câmera, sem React ou HTTP.
- `lib/viewer-navigation-controller.ts`: sessão de interação e integração com a
  cena; interface para iniciar, atualizar, concluir e cancelar um gesto.
- `hooks/use-viewer-navigation.ts`: instalação/limpeza de Hammer, wheel e teclado;
  entrega estado consolidado e comandos dos controles.
- Adaptar `use-marker-tool-controller.ts`, `viewer-editor.ts` e os módulos de
  interação existentes. Evitar um segundo editor ou um segundo writer.
- Evoluir `paper-marker-scene.ts` e seu host cliente para a cena completa;
  nomes finais serão definidos na implementação, sem criar uma cena paralela.

Invariantes obrigatórios:

1. Um gesto possui um responsável por vez: câmera ou alvo editável. Reconhecedores
   simultâneos de navegação compõem uma câmera, sem duplicar o movimento.
2. Uma fonte da câmera. React, DOM e Paper não podem disputar zoom/centro/rotação.
3. Pixels da imagem original continuam sendo o espaço geométrico das ferramentas;
   CSS pixels são usados para tolerâncias, alças e deslocamentos de entrada.
4. Matriz e inversa comuns para imagem, marcações, textura TPLO, rótulos, ações
   flutuantes e hit tests. Não usar apenas o bounding box de uma imagem rotacionada.
5. No máximo uma atualização visual de câmera por frame, sem requisição por frame.
   Os demais callbacks de desenho não podem sobrescrever o loop da câmera.
6. Um gesto de navegação não altera calibração, pontos clínicos, quadrantes ou
   rotação do fragmento. Rotação visual e rotação clínica têm comandos distintos.
7. Input de formulário, menu e diálogo não inicia gesto do canvas. Permissão de
   navegar não autoriza editar ou salvar uma ferramenta bloqueada.
8. Blur, cancelamento, desmontagem, troca de organização/imagem e perda de captura
   encerram o gesto e invalidam callbacks, timers e frames antigos.
9. No destino das etapas 5A–5C, uma superfície útil possui um canvas visível e uma
   cena gráfica ativa. Imagem e ferramentas usam essa cena; HTML acessível mantém
   controles, menus, diálogos, mensagens e ações flutuantes projetadas.

### 4.1. Contrato de câmera fechado na Etapa 0

Contrato fixado na Etapa 0 e implementado no modelo da Etapa 1, descrito abaixo
na seção 5. A integração visual foi entregue na Etapa 2 e o zoom contínuo na
Etapa 4; pan contextual/seleção foram ligados na Etapa 5. Câmera multitoque
continua na Etapa 7.
As equações abaixo usam vetores coluna, eixo x para a direita e y para baixo.

#### Raster, zoom da referência e escala da imagem original

Além de R07, foram conferidos no mesmo index:

| Fonte / offset aproximado | Constatação |
| --- | --- |
| `Raster.getSize`, 522.615 | Retorna `_size`, a dimensão nativa do raster; não seus bounds escalados. |
| `xi` → `setScaling` (`W`), 1.169.071 | No reset, zera a matriz da view, centra em `(0,0)` e faz `raster.fitBounds(view.bounds)`; armazena `raster.scaling.x` em `sceneData.scaling`. Escala do raster e zoom da view são fatores distintos. |
| `CZ`, 2.533.983–2.537.800 | Reaplica `scaling` ao raster, restaura zoom/rotação/centro e chama `YB(raster)`. Não há motivo para converter nossa calibração em escala Paper. |
| `YB`, 2.533.825 aproximadamente | `r = min(max(Vw,Vh) / max(Wr,Hr), 0.3)`, usando `raster.size`. Não é o fit por menor razão nem usa o tamanho já multiplicado por `scaling`. |

`Vw,Vh` são dimensões da superfície em CSS pixels; `Wr,Hr`, dimensões nativas
do raster recebido pela referência; `W,H`, dimensões originais da nossa imagem.
Para um raster sem deformação, centrado na origem e com escala uniforme `k_r`,
a relação é `p = k_r × (i_r − (Wr/2,Hr/2))`. Se o raster for uma prévia menor,
`i_r=(x×Wr/W,y×Hr/H)`; não supor que pixels da prévia sejam pixels originais.
Com a mesma proporção, `k = k_r×Wr/W = k_r×Hr/H` e a escala visível é
`s = k×z_v`, em CSS pixels por pixel original. `z_v` é `view.zoom` do VPOP.
Se houver transformações adicionais, usar a transformação afim do raster e sua
inversa; esta igualdade escalar não autoriza deformar imagem ou geometria.

**Adaptação escolhida para nosso app:** usar um raster virtual de dimensão `W,H`,
sem importar `sceneData.scaling` nem `mmPerPixel` da referência. No início/reset,
fixar `k = min(Vw/W,Vh/H)`, equivalente ao fit completo do raster na view sem
rotação. Guardar esse fator de referência até o próximo reset; não recriá-lo a
cada frame, ACK ou resize. Os cálculos de zoom da referência operam em `z_v=s/k`.
O Paper local, cujos caminhos já estão em pixels originais, recebe a escala `s`.
As duas grandezas não podem ser aplicadas novamente à imagem ou às medidas.
Se o raster da referência tiver outra resolução nativa, seu `r` será diferente;
sem essas dimensões por imagem não há prova de igualdade numérica dos limites.
Usar `W,H` é nossa escolha explícita e verificável, não identidade presumida da prévia.

O fit atual do nosso viewer reserva 24 CSS pixels por lado:
`f = min((Vw−48)/W,(Vh−48)/H)`. Preservar essa margem no enquadramento inicial
e em Restaurar enquadramento é uma adaptação explícita do contêiner: `s=f`,
`C=(W/2,H/2)`, `θ=0`, `z_v=f/k`. O percentual local continua relativo a esse fit,
`z_rel=s/f` (100% no reset). **Não** mostrar `100×s` nem `100×z_v` como se fossem
o percentual atual, e não usar o intervalo antigo `0.5–4` para a nova câmera.
Enquanto dimensões úteis forem inválidas/zero, suspender a câmera e seu input;
não dividir por zero nem produzir escala negativa em uma superfície estreita.

#### Matriz única, inversa e entrada

O estado canônico será `C=(Cx,Cy)` em pixels originais, `s>0`, rotação visual
`θ` em graus (positiva no sentido horário da tela) e reflexão horizontal `F`.
Definir `F=diag(m,1)`, com `m=−1` quando espelhada e `m=1` nos demais casos,
e `R(θ)=[[cosθ,−sinθ],[sinθ,cosθ]]`. Para `v=(Vw/2,Vh/2)`:

```text
q = v + s R(θ) F (i − C)
i = C + (1/s) F R(−θ) (q − v)
M = T(v) R(θ) S(s) F T(−C)

M(a,b,c,d,tx,ty), na ordem aceita por Paper/CSS:
a=s m cosθ; b=s m sinθ; c=−s sinθ; d=s cosθ
tx=Vw/2−a Cx−c Cy; ty=Vh/2−b Cx−d Cy
```

Converter entrada `clientX/clientY` para `q` subtraindo a origem da superfície
útil (canvas sem borda/padding); nunca somar scroll a coordenadas `client`.
O retângulo DOM localiza a superfície, não substitui a inversa da imagem girada.
Fullscreen altera essa origem e tamanho. DPR só dimensiona o backing store;
matriz, deltas e tolerâncias permanecem em CSS pixels. Normalização para os
comandos clínicos continua `x/W,y/H`, exclusivamente pelos adaptadores existentes.

Para migrar o pan atual `P` em CSS pixels, em `θ=0`:
`C=O−F P/s`, onde `O=(W/2,H/2)`; em geral `P=s R(θ) F(O−C)`.
Isso reproduz a matriz atual de `PaperMarkerScene.update`, inclusive espelhada.
Não serializar `P` como se fosse o centro ou o pan remoto.
Ao alternar espelhamento, conservar `P,s,θ` e recalcular `C` pela inversa,
preservando a reflexão em torno do centro da imagem usada hoje. Um delta de pan
da câmera usa `C' = C − (1/s) F R(−θ) Δq`: o fundo acompanha o ponteiro também
quando a imagem está espelhada. O pan da câmera não é limitado aos bounds da imagem;
os limites clínicos dos pontos continuam nos seus adaptadores.

Pinça/rotação/pan simultâneos pertencem a uma única sessão. Para especificar
a composição sem aplicar duas vezes o deslocamento, capturar `a=M0⁻¹(g0)` e
a câmera inicial; com escala/rotação novas e centro local do gesto `g1`, usar
`C1=a−(1/s1) F R(−θ1)(g1−v)`. Isso fixa o ponto sob o gesto. É a composição
algébrica escolhida para nossa arquitetura, não uma transcrição dos handlers
incrementais do index; a ordem real dos eventos e a comparação de resposta
permanecem verificações das etapas 3/7 e do aceite M07/M08. Wheel e doubletap
preservam `C`, sem foco no cursor. O arredondamento de `Hammer.center` serve à
navegação; a posição subpixel da edição vem do evento bruto/Paper (H03).

#### Limites, arredondamento e resize

Calcular `r` pelo raster virtual nativo `W,H`, `L=round2(0.9×r)` e
`U=round2(10/r)`. Os limites nominais em nossa escala são `k×L,k×U`, e no
percentual relativo são `k×L/f,k×U/f`. Não arredondar `s` antes da conversão:
wheel arredonda `z_v` a três casas; botões/teclas usam duas. Pinça e doubletap
fazem clamp em `[L,U]`. O código wheel testa o limite **antes** de multiplicar
e pode passar dele em um frame; teclado tem comportamento semelhante. Botões
testam o próximo valor arredondado antes de aplicá-lo. Preservar essa diferença
observada na etapa 4, sem prometer limites rígidos idênticos em todos os caminhos.
Exemplo: de `z_v=33.32`, wheel com fator `1.2` pode chegar a `39.984` para
`U=33.33`; doubletap nas mesmas condições termina em `33.33`. Uma decisão futura
de clamp rígido deve ser registrada como adaptação, não como correção já feita.
Exigir escala positiva/invertível mesmo quando o arredondamento de `L` chegar
a zero em dimensões extremas; não inventar escala clínica para resolver isso.

Resize/fullscreen preservam `C,s,θ` e o fator `k` da sessão, recalculando `v`,
`r`, `f` e o percentual. Não efetuar fit nem mudar geometria automaticamente;
os novos limites orientam a próxima operação de zoom, sem salto no resize.
Restaurar enquadramento recalcula `k,f` para o tamanho atual, centra e zera a
rotação visual; conserva o espelhamento escolhido. Esta política de resize/reset
é uma adaptação definida para nosso contêiner, implementada no modelo da Etapa 1.

Exemplos matemáticos para verificação futura (não aceite visual):

| Cenário | Resultado esperado |
| --- | --- |
| `W=2000,H=1000,V=1000×800` | `k=0.5`, `f=0.476`, `r=0.3`, `L=0.27`, `U=33.33`; escala nominal `[0.135,16.665]`, zoom relativo aproximado `[0.283613,35.010504]`. Reset: `s=0.476`, `z_v=0.952`, `z_rel=1`. |
| Mesmo cenário, `z_v=1` | `s=0.5`, `z_rel≈1.050420`; `C=(1000,500)`, `θ=0`, sem reflexão: `(1200,600)→(600,450)→(1200,600)`. |
| Mesmo ponto/câmera, `θ=90°`, espelhada | `(1200,600)→(450,300)`; inversa retorna `(1200,600)`. Pan de `(50,0)` na tela altera `C` para `(1000,600)`, mantendo o movimento do fundo para a direita. |
| `W=1000,H=2000,V=1000×800` | `k=0.4`, `f=0.376`, `r=0.3`; escala nominal `[0.108,13.332]`. O fit mudou, mas `r` é o mesmo: não confundir as duas fórmulas. |
| `W=5000,H=2500,V=1000×800` | `k=0.2`, `r=0.2`, `L=0.18`, `U=50`; escala nominal `[0.036,10]`. O limite remoto de zoom 20 não comporta automaticamente esse `z_v`. |

### 4.2. Matriz de interação fechada na Etapa 0

Legenda: **R/H** = evidência da referência; **A** = adaptação necessária; **P** =
lacuna explicitamente mantida. Caminhos nesta matriz são relativos à feature
`apps/web/src/features/cases/`; os módulos de câmera foram entregues nas etapas
1/2 e o controlador de novos gestos continua sendo uma proposta para as seguintes.

Na referência, `L` é o alvo resolvido com seus pais e `b` bloqueia navegação.
Pan recusa `b`, `L===selecionado`, três ponteiros e, no Android, qualquer seleção,
`Ci`, `rotateHandle` ou precisão. Pinça recusa `b` e `L===selecionado`; rotação
recusa `b`, com exceção própria para a cunha inicial. No desktop/iOS, hit em alça,
precisão ou `rotateHandle` liga `b`; no Android, alça mantém `L`, desliga Pan e
precisão liga `b`. Não reduzir essas condições a “dois dedos sempre navegam”.
Hit test de partida usa `5/z_v` na view, e no Android `15/z_v`, com filtros
próprios de raster/segmento; o corpo de `MeasuringLine` usa `20/z_v`, ou `5/z_v`
quando pertence a certos grupos. Na nossa câmera, equivalem a CSS pixels
divididos por `s`; alças de 20/100 CSS pixels continuam independentes do zoom.

| Evidência | Estado / alvo / input | Destino e condição | Módulo atual a adaptar |
| --- | --- | --- | --- |
| R01, H01/H02 | Superfície pronta; mouse principal, touch ou pen conforme input detectado | Uma sessão de câmera ou ferramenta por vez; sem atalhos de botão médio/direito. A: usar a superfície comum DOM/Paper e contexto capturado. | `components/case-image-viewer.tsx`, `components/viewer-paper-marker-overlay.tsx` |
| R02/R03, H07–H12 | Pan/Rotate/Pinch e swipes; contagem variável | Manager explícito e ordenado da seção 2.1, relações recíprocas; 3 dedos bloqueiam os outros caminhos. P: ação dos swipes depende de R19. | Viewer; futuro hook de navegação |
| R04, H06/H13 | Wheel no fundo da superfície pronta | Zoom independente de Ctrl e de `ViewerTool`; não altera ferramenta. Excluir menus/cards/toolbar do destino (A). | Viewer; futuro hook |
| R05 | Sequência wheel | `8e-5`, fator acumulado `[0.8,1.2]`, debounce 25 ms/maxWait 25, multiplicação e round3 em `z_v`; não normalizar `deltaMode` por suposição. | Futura câmera/controlador |
| R06/R18 | Sem wheel há 100 ms / consolidação posterior | Parar loop aos 100 ms; iniciar debounce separado de 500 ms para consolidar zoom. Não confundir com autosave clínico nem tratá-los como um único timer. | Futuro hook; `hooks/use-measurement-autosave.ts` preservado |
| R07 | Imagem/view válidas, início ou resize | Unidades/limites da seção 4.1. A: margem de fit e raster virtual original; zero dimensões suspende input. | `lib/paper-marker-scene.ts`, Viewer |
| R08, H03/H04 | Dois ponteiros, alvo não bloqueia pinça | Capturar zoom inicial, aplicar escala com clamp e centro do gesto convertido para canvas. A: composição única, sem pan duplicado. | Futura câmera; Viewer |
| R09, H08 | Um ponteiro no raster/fundo; sem criação armada; alvo não bloqueia pan | Pan após movimento >5 CSS pixels; ponto/medida não muda. Ferramenta selecionada e Android obedecem aos gates acima. | Viewer, `hooks/use-marker-tool-controller.ts` |
| R10 | Hit em filho, controle, corpo, alça, raster ou vazio | Resolver pais e classe antes de decidir dono. Alça/controle ativo prevalece sobre corpo/quadrante; ferramenta oculta não participa; bloqueada não recebe edição. Reutilizar gates locais, sem importar tipos de cunha/LBL. | `lib/paper-marker-scene.ts`, `lib/*-interaction.ts`, `lib/viewer-editor.ts` |
| R11 | Um ponteiro no corpo selecionado e editável | Mover geometria permitida; linha respeita lock/arraste da alça. Corpo não selecionado não recebe arraste clínico automático: pan se gates permitirem, seleção só por tap válido. | `use-marker-tool-controller.ts`, `lib/distance-line-interaction.ts`, interações das demais famílias |
| R12, H03/H05 | Um ponteiro na alça editável; clique versus arraste real | Evento preciso/delta e offset de pega; sem limiar Pan de 5 px. Clique sem arraste alterna precisão; 20/100 CSS pixels por padrão. A fechada na Etapa 6: arraste de geometria existente usa movimento bruto real, sem mínimo de 4 px; gates de criação/colocação e TPLO permanecem separados. | Hook de marcadores; `lib/viewer-marker-interaction.ts`, `lib/paper-*-layer.ts` |
| R13, H10/H12 | Doubletap; handler da referência testa apenas ausência de `L` | Cancelar timer de chrome e zoom `×1.2`, clamp; centro conservado. O handler não testa `b`: não inferir desse trecho proteção universal de alças (alguns hits limpam `L`). A: filtrar alça/controle/criação no adaptador local para não tratá-los como fundo; sequência real depende do aceite M09. | Viewer; futuro hook |
| R14, H10/H12 | Tap em selecionável habilitado ou fundo | Primeiro tap pode selecionar imediatamente; fundo desmarca seleção existente. Sem seleção/alvo, timer de 300 ms alterna chrome somente fora de iOS/Android. A: aplicar aos controles locais equivalentes, mantendo ações essenciais acessíveis. | Viewer e seleção em `components/case-image-workspace.tsx` |
| R15 | Rotate com dois ponteiros e sem `b` | Rotação visual em torno do centro do gesto; cunha inicial da referência é caso separado. A: nenhuma rotação clínica TPLO é disparada por esse caminho. | Viewer; `lib/tplo-rotation.ts` mantém canal próprio |
| R16 | Teclado, viewer ativo, sem formulário/menu/diálogo | `+/-` por frame; setas movem alvo habilitado ou câmera se não há seleção; selecionado sem permissão não vira pan por fallback. Vírgula/ponto rotacionam alvo compatível ou câmera. Valores da referência: passo de seta 5 e rotação 1°. A: setas passam pela inversa; tipos locais sem comando de rotação não recebem rotação clínica implícita. Keyup consolida; blur encerra. | Viewer, `lib/viewer-editor.ts`, `lib/*-interaction.ts` |
| R17 | Botões mantidos / dial | Zoom com round2 de `z_v×0.98/1.02` por frame; dial controla câmera; release/leave encerra. A: conservar alternativas acessíveis também no toque, embora `cIe` oculte a paleta da referência quando há `ontouchstart`. | Toolbar do Viewer; futuro hook |
| R18 | Fim/cancelamento/contexto/ACK | Câmera local por frame, consolidada separadamente; ACK clínico não a redefine. P: restauração remota conforme seção 6. | Workspace, `lib/image-plan-saving.ts`, cena Paper |
| R19 | Swipe esquerdo/direito com 3 dedos ou undo/redo global | Histórico unificado de câmera, apresentação e inputs clínicos, com cursor por imagem/contexto, ramificação de redo e restauração tipada pelo writer. Ctrl/Cmd+Z, Shift+Z/Y e swipes conectados. Integração remota/aceite visual pendentes. | `lib/viewer-history.ts`, `lib/workspace-history.ts`, schema/BFF e hooks do viewer |
| R20 | Fim de arraste com deslocamento grande | R: `MeasuringLine` remove pelo último `event.delta` >70 unidades Paper, sem medir velocidade. A: usuário decidiu em 30/11/2026 manter somente exclusão explícita; remoção por arraste está fora desta migração. | Interações e hooks de exclusão existentes |

Transições complementares (**A**, necessárias aos nossos rascunhos e guards):

| Estado inicial / entrada | Transição contratada |
| --- | --- |
| Criação armada/parcial, um ponteiro, modo Marcar | O adaptador de criação possui a entrada; não iniciar pan contextual nem outra ferramenta. Manter o desenho parcial. Navegar usa dois dedos quando os gates permitirem, ou a mão explícita. A mão será override opcional, útil também durante criação. |
| Editor completo, um ponteiro, mão explícita | Override de câmera; não acionar alça, criação nem edição clínica. Leitura permite navegar; bloqueio modal/`interactionsBlocked` suspende o canvas inteiro. |
| Um ponteiro editando/criando → dois | Cancelar somente a prévia ainda não consolidada, restaurar último rascunho confirmado localmente e preservar pontos parciais. Reavaliar gates para navegação; não enviar mudança clínica só por entrar o segundo dedo. |
| Dois → um ou cancelamento de um ponteiro | Encerrar/rebasear câmera sem salto; o dedo restante não retoma edição/criação. Exigir todos soltos e novo início para editar. H04 impede inferir fim apenas por `pointers.length`. |
| Qualquer sessão → três ponteiros | Encerrar edição transitória, preservar rascunho e última câmera válida, bloquear Pan/Pinch/Rotate. Reservar a sequência; swipe de três dedos chama o histórico somente ao liberar todos os ponteiros, sem retomar edição ao reduzir a contagem. Ao voltar a dois/um, não criar pontos nem retomar arraste clínico. |
| Quatro ou mais ponteiros | A: manter a sequência reservada e sem edição/navegação até novo início. A referência bloqueia exatamente três e Pan aceita qualquer contagem; não atribuir essa restrição adicional ao Hammer nem prometer outro gesto não estudado. |
| Mouse/click sintético depois de toque | Um único caminho de edição/seleção. Deduplicação H05 quando o input combinado for usado; adaptador bruto não pode reintroduzir o evento filtrado pelo Hammer. Pen usa os mesmos gates, sem simular mouse paralelo. |
| Edição durante gravação própria | Preservar a sessão e geometria mais nova; câmera não altera sequência clínica. Outras gravações, lock, exclusão pendente, revisão antiga e erro/incerteza mantêm os bloqueios existentes. |
| Blur, hidden, cancel, perda de captura ou troca de contexto | Encerrar a sessão, descartar prévia transitória de ferramenta e callbacks; manter rascunho válido. Câmera conserva a última transformação válida no contexto que ainda existir; não aplicar callback do contexto antigo ao novo. Flush clínico segue somente os guards já existentes. |

### 4.3. Política de eventos e ciclo de vida fechada na Etapa 0

- **Wheel:** o index usa `passive:true` e chama `stopPropagation` dentro do
  debounce. Isso não cancela a rolagem padrão e a chamada tardia não garante
  interromper a propagação do evento original. Nosso quadro fica em página
  rolável: adotar listener nativo `passive:false` apenas na superfície útil,
  com `preventDefault()` síncrono quando ela consumir wheel cancelável. É uma
  adaptação explícita para não rolar a página junto com o zoom; menus/cards e
  regiões externas continuam rolando. O processamento de zoom segue o debounce
  de 25 ms. Não bloquear a página globalmente nem depender de Ctrl.
- **Touch:** Manager com `touchAction:'compute'`; Pinch/Rotate habilitados pedem
  `none`. O viewer já tem `touch-none`; reconciliar classe e estilo inline numa
  única superfície. Registrar o valor anterior e restaurar apenas o estilo
  possuído pelo hook. Não remover indiscriminadamente classes/estilos de outro
  proprietário. Toolbar, formulários e portais não pertencem à superfície de gesto.
- **Tap/doubletap:** ordem, defaults e ausência de dependência entre os dois são
  os da seção 2.1. Seleção não espera 300 ms; só a alternância de chrome espera.
  Guardar/cancelar esse timer no doubletap de fundo, novo contexto e desmontagem.
  Precisão depende do arraste real da alça, não apenas de `tap` do Manager.
- **Montagem:** importar Hammer somente no cliente após superfície válida;
  geração/contexto protege import tardio e Strict Mode. Um único Manager e um
  único caminho de entrada por superfície. Falha de carga mantém fallback
  exclusivo, sem duplicar captura/delta entre Pointer, Paper e Hammer.
- **Frame:** usar um agendador comum, no máximo uma aplicação de câmera por
  frame. A referência atribui `view.onFrame`; aqui isso não autoriza apagar
  callbacks das camadas. Encerrar apenas o trabalho que a navegação possui.
- **Limpeza:** parar frames/teclas/botões, cancelar todos os debounces (25/100/500),
  timer de chrome, invalidar geração e sessões, soltar capturas, remover listeners
  de superfície/janela/documento com os mesmos handlers. Resetar reconhecedores
  que possuem timers antes de `destroy()`, desvincular handlers e restaurar
  `touch-action`/estilos possuídos. Incluir import resolvido após unmount,
  `pointercancel`, `lostpointercapture`, blur e `visibilitychange`. H14 não
  permite considerar `Manager.destroy()` uma limpeza completa da aplicação.
- **Estado local:** manter câmera em memória por organização/caso/imagem e
  identidade/dimensões da matriz original, com sessão transitória separada do
  snapshot consolidado. Retomar imagem no mesmo workspace recupera seu snapshot;
  recarregar a página começa em fit enquanto a restauração remota estiver pendente. Sem
  localStorage, cena Paper serializada, gravação clínica por frame ou novo
  endpoint. Limpar no logout/troca de organização/exclusão e invalidar quando
  mudar a matriz original; renovação da URL da prévia não é troca de imagem.

### 4.4. Antes × depois do encerramento da Etapa 0

| Antes | Depois documental |
| --- | --- |
| `view.zoom`, fit e raster escalado ainda sem conversão fechada | Escala absoluta `s`, zoom virtual `z_v`, relativo `z_rel`, matriz/inversa, limites e exemplos definidos em 4.1. `raster.size` foi distinguido de seus bounds. |
| Inventário de gestos sem decisão completa sobre rascunhos/plataformas | R01–R20/H01–H14 vinculados aos módulos e às transições em 4.2; exceções Android, criação parcial e cancelamento explícitos. |
| Scroll/limpeza ainda sem política do nosso contêiner | Adaptações de wheel, margem, resize, mão, frames e ownership de eventos documentadas; timers de aplicação, Hammer e autosave separados. |
| `viewport` existente podia sugerir integração pronta | Unidades comprovadas e lacunas separadas na seção 6; câmera apenas em memória até contrato remoto verificável. |
| R19/R20 sem fechamento operacional | Histórico global e intenção de remoção continuam lacunas explícitas, com ações desabilitadas até esclarecimento/implementação; não bloqueiam fechar o estudo da Etapa 0. |

Validação deste encerramento: hashes dos dois anexos conferidos; UTF-8 estrito,
whitespace, sequência única das etapas 0–12 e inventário R/H conferidos. Os
exemplos de fit/limites e 210 idas/voltas matemáticas, combinando escalas,
rotação, reflexão e pontos, passaram em script local transitório sem dependências.
Comparação SHA-256 dos 164 arquivos modificados/não rastreados capturados no
início confirmou mudança somente neste plano, sem arquivos removidos.
Esses checks validam a especificação, não código de câmera ainda inexistente;
não foram executados TypeScript, testes de gestos, navegador ou chamadas remotas.

Ao encerrar a Etapa 0, o comportamento executável permanecia o anterior: React
controlava zoom/pan, botões eram por passos e navegação dependia da mão. Naquela
entrega não houve instalação, implementação da Etapa 1, alteração clínica,
escrita remota ou aceite visual. O registro da Etapa 1 está na seção 5 abaixo.

### 4.5. Consolidação gráfica na mesma cena Paper — decisão de 28/11/2026

**Destino implementado tecnicamente: 5A–5C entregues; aceite visual/renderer real pendentes.** O usuário solicitou incluir a
estrutura gráfica da referência no plano após a Etapa 5. O ponto de inserção é
antes dos adaptadores da Etapa 6: câmera, reconhecimento, zoom e seleção das
etapas 1–5 serão reutilizados. Os registros da Etapa 2 descrevem a entrega
híbrida feita naquele momento; não são a arquitetura final desta revisão.

#### Evidência, antes × depois e limites da reprodução

O index já estudado associa o controlador ao canvas (R01), resolve alvos e pais
da cena (R10), trata ferramentas/alças como objetos gráficos (R11/R12) e restaura
raster e view conjuntamente (`xi`, `CZ`, `YB`, offsets em 4.1). Isso sustenta o
destino de raster e objetos na mesma cena. Esses trechos não comprovam, sozinhos,
uma implementação idêntica de nossos filtros ou das máscaras TPLO. Nessas partes,
preservar os comportamentos existentes e identificar a adaptação técnica;
não atribuir à referência detalhes internos ainda não confirmados.

| Antes, ao fim da Etapa 5 | Depois pretendido, ao fim da Etapa 5C |
| --- | --- |
| Radiografia em `<img>`, textura/máscara TPLO e parte dos desenhos em SVG, medidas no Paper | Raster, composição TPLO e todos os desenhos clínicos na mesma cena Paper/canvas visível |
| Matriz comum, mas montagem, carregamento e desenho em caminhos distintos | Mesmo host e ciclo de vida da cena, com camadas e identidade de alvos controladas internamente |
| Fallback SVG editável e `renderOverlay` gráfico em React | Um caminho gráfico ativo; sem renderer clínico DOM/SVG alternativo ao final da migração |
| Gestos/câmera já centralizados, adaptadores clínicos preservados | Mesmos controladores, contratos e writer; consolidação gráfica não cria outro editor nem recalcula resultados oficiais |

#### Responsabilidade e interface do módulo de cena

- Um PaperScope/Project/View e um canvas visível por superfície do viewer,
  inclusive sem ferramenta selecionada ou com somente TPLO. Não depender de
  `paperEnabled` para a presença da radiografia. Canvases fora da tela para
  processamento/cache são internos; não possuem outra câmera ou interação.
- Evoluir a cena existente como módulo com interface pequena: recebe identidade
  de contexto/imagem, descritor do raster, snapshots gráficos/clínicos e ajustes
  de imagem; oferece prontidão/erro e alvos tipados. O viewer não gerencia itens
  Paper, máscaras ou ordem dos grupos. Testes exercitam essa interface.
- A cena possui recursos gráficos, caches e resolução de hit tests; os hooks e
  controladores existentes continuam donos dos comandos clínicos, rascunhos,
  permissões, autosave e consolidação da câmera. Não transferir todos os eventos
  precisos para o input automático do Paper nem duplicar Pointer e Hammer.
- Reutilizar `ViewerCameraPresentation`, matriz/inversa e agendamento existentes.
  Invalidar/desenhar na fila comum, sem segundo RAF, `view.onFrame` concorrente
  ou atualização React por movimento. Pan não decodifica imagem, processa filtros,
  recria recortes ou reconstrói paths; zoom pode atualizar tamanhos de tela.
- Ordem explícita: fundo; raster de origem com região removida quando houver
  composição; fragmento recortado e transformado; geometrias salvas e ativas;
  rótulos, seleção, precisão e alças, incluindo rotação clínica. Preservar dentro
  dessas camadas as prioridades e estilos atuais de cada ferramenta.
- Todos os desenhos clínicos entram como dados tipados. Inventariar os usos de
  `renderOverlay` e migrar seus produtores; não converter SVG React em bitmap a
  cada frame. Menus, botões, formulários, diálogos, status, tooltips e ações
  flutuantes continuam HTML, com foco/rótulos e projeção pela câmera comum.
- Resolver hit item → pais → identidade/tipo do alvo na cena, respeitando
  visibilidade, locks e seleção. Remover picking gráfico duplicado quando o
  substituto estiver verificado. Preservar funções puras de geometria e a ponte
  de retângulo virtual necessária aos adaptadores ainda não migrados em 6/8.

#### Raster, filtros e ciclo de vida

- Pixels originais `W,H` continuam o espaço das ferramentas. Uma prévia decodificada
  com `Wr,Hr` usa transformação explícita para `W,H`; não mudar `k`, limites de
  zoom ou `mmPerPixel` com base no preview, `raster.bounds` ou tamanho do backing
  store. Proporção divergente exige tratamento explícito, sem deformação silenciosa.
  Raster real não revoga o raster virtual, a margem de 24 px ou o resize de 4.1.
- Preservar brilho → contraste → inversão e seus valores atuais, afetando somente
  a imagem, inclusive as duas partes do TPLO. Não aplicar CSS `filter` ao canvas
  inteiro, que também alteraria cores/textos/alças. A implementação deverá verificar
  processamento em canvas fora da tela e suporte ao filtro nativo, com alternativa
  determinística se necessária, cache por asset/ajustes e sem nova dependência
  presumida. Não assumir que Paper reproduz filtros CSS automaticamente.
- Preservar loading/ready/error, retry, URL renovada e callbacks do workspace.
  Renovar a URL da mesma imagem não reinicia câmera ou seleção. Conservar o último
  frame válido durante substituição compatível; nunca exibir o raster de outra
  imagem/contexto. Identidade de owner e geração invalidam decode/import tardio.
- Verificar a entrega real da imagem e CORS antes de depender de leitura de pixels,
  conforme 6.4. Exibir `<img>` hoje não comprova essa capacidade. Não introduzir
  proxy, endpoint ou uso de credenciais por suposição.
- Import/decode somente no cliente; limpar recursos/listeners/assinaturas em
  StrictMode, desmontagem e troca de contexto. Resize/fullscreen/DPR atualizam
  superfície e câmera conforme 4.1, sem aplicar DPR aos pontos ou deltas clínicos.
- Durante 5A/5B, permitir apenas transição temporária com um responsável por
  conteúdo, sem imagem ou ferramenta desenhada/editada duas vezes. Ao fim de 5C,
  retirar o fallback gráfico DOM/SVG: se Canvas/Paper estiver indisponível,
  apresentar status acessível e tentativa de recuperação, preservando os dados
  e impedindo edição sem cena pronta. Não manter um segundo editor como fallback.

#### Composição TPLO e preservação clínica

Migrar tanto a textura quanto os gráficos TPLO: apagar visualmente a região
original do fragmento, recortar a textura e transformá-la com a matriz clínica
existente, antes da câmera. Preservar origem `official/preview`, indisponibilidade,
contornos, vértices, alça de rotação, textos e ações projetadas. O fragmento pode
ultrapassar os bounds da imagem; somente a superfície define o recorte final.
Não confundir a inversão de ordem causada por espelhamento com outra rotação
clínica, nem alterar limite de 500 vértices, metodologia ou resultados oficiais.

O SVG atual usa máscara de luminância para retirar a origem e clip do polígono
no fragmento. Um `clipMask` Paper isolado não é prova de equivalência dessa
composição. Verificar máscara/recorte com operações públicas e/ou cache fora da
tela, sem copiar detalhes privados do motor. A adaptação deve reproduzir pixels,
ordem de transformação e picking, não apenas o contorno externo do polígono.

#### Sequência e verificação

Executar 5A → 5B → 5C, uma subetapa por solicitação, antes de 6. Não aproveitar
a consolidação para antecipar pinça/rotação de câmera, atalhos, histórico,
persistência remota ou ferramentas novas. A Etapa 8 verificará a navegação TPLO
na cena já unificada, em vez de adiar novamente sua migração gráfica.

Testes de matriz/estado e JSDOM não comprovam composição raster. Além dos testes
unitários, a implementação precisa de verificação real do renderer com imagens
locais determinísticas para filtros, máscara, clipping e transformações. Registrar
o que foi executado e o que ficou para o usuário; seu aceite visual/dispositivos
continua separado. Não instalar ferramentas/dependências por antecipação.
Medir custo de frame, recursos e descarte com dimensões de preview, quantidade de
objetos e DPR registrados; canvas único não comprova ganho de desempenho sozinho.

## 5. Etapas de implementação

### Etapa 0 — Fixar o contrato de interação e as adaptações

**Estado: concluída documentalmente em 27/11/2026.** Entrega nas seções 4.1–4.4
e 6; lacunas R19/R20 e integração remota estão delimitadas, sem funcionalidade
fictícia. A implementação da Etapa 1 está registrada abaixo.
A comparação integral da distribuição candidata antes de instalar é um gate
da Etapa 3; identidade de pacote não foi declarada nem dependência baixada aqui.

**Entregar:** matriz R01–R20 com estados, parâmetros, condições de seleção,
plataforma e comportamento esperado, vinculada aos módulos atuais.

- Conferir os trechos completos de `dIe`, `wZ`, `lIe`, `Ci` e `MeasuringLine`.
- Conferir a distribuição de Hammer a partir do chunk recebido; sem o
  package manifest/lockfile da referência, registrar que
  o chunk declara internamente 2.0.7, também presente no artefato oficial v2.0.8.
  O estudo da seção 2.1 fixa os defaults e a ordem a reproduzir. Conferir a
  distribuição candidata 2.0.8 antes de instalar, sem inferir versão pelo banner.
- Traduzir `view.zoom`, raster escalado e `zoomRatio` para nossa câmera em pixels
  originais. Não transplantar limites para o nosso zoom relativo sem essa conversão.
- Registrar política de scroll no contêiner: a referência instala listener
  `passive:true`. Não atribuir `preventDefault` a esse handler nem confundi-lo
  com `stopPropagation`; documentar qualquer adaptação necessária ao nosso layout.
- Definir transições entre criação parcial, edição, seleção, navegação e dois/três
  ponteiros. Não habilitar uma segunda operação sobre uma geometria incompleta.
- Esclarecer R20 e a disponibilidade de histórico de R19. Enquanto não houver
  semântica definida, não mapear esses gestos para exclusão ou histórico fictício.
- Conferir a semântica do contrato de viewport conforme a seção 6.

**Concluída quando:** cada comportamento tem evidência ou lacuna explícita e os
parâmetros de câmera têm unidades definidas. Não chamar essa etapa de implementação.

### Etapa 1 — Criar o modelo único de câmera e conversões

**Estado: implementada e validada tecnicamente em 27/11/2026.** O modelo ainda
não comanda a aplicação; aplicar sua matriz ao viewer é a Etapa 2. Nenhum aceite
visual ou equivalência de resposta aos gestos está sendo inferido destes testes.

Atualização posterior: a integração foi realizada na Etapa 2 abaixo. As menções
a viewer ainda antigo e à falha Paper nesta subseção registram o estado da
entrega da Etapa 1, não uma limitação ainda aberta após a Etapa 2.

**Entregar:** estado de câmera com centro, escala e rotação visual, transformações
direta/inversa e interface para comandos, ainda preservando a UX existente.

- Modelar fit inicial, zoom, centro, rotação e espelhamento sem misturar esses
  valores com a geometria persistida ou com `mm_per_pixel`.
- Definir projeção imagem → viewport e inversa viewport → imagem, inclusive com
  rotação/reflexão, scroll da página, offset do canvas e fullscreen.
- Definir resize/fit/reset e conservação do enquadramento em mudanças de tamanho.
- Manter dados por imagem e organização; uma sessão antiga não pode atuar na nova.

**Concluída quando:** ida e volta das coordenadas conserva os pontos e os limites
da imagem; zoom/pan/rotação não alteram comprimentos, TPA ou comandos clínicos.

#### Entrega e interface da Etapa 1

Arquivos novos, relativos ao repositório:

- `apps/web/src/features/cases/lib/viewer-camera.ts`: modelo imutável sem React,
  DOM, Paper ou HTTP. Mantém centro em pixels originais, escala absoluta `s`,
  rotação visual, espelhamento, dimensões e fator `k` capturado no início/reset.
- `apps/web/src/features/cases/lib/viewer-camera-store.ts`: snapshots em memória
  por organização/caso/imagem e identidade/dimensões da matriz original, com
  sessão capturada para rejeitar callbacks antigos.
- `apps/web/test/viewer-camera.test.mjs`: 17 testes, incluindo 1.260 idas/voltas
  entre imagem e viewport e comparação independente com operações reais do Paper.

| Interface | Contrato implementado |
| --- | --- |
| `createViewerCamera(image, viewport, initial?)` | Fit com margem de 24 px; permite converter o zoom relativo/pan/espelhamento atuais sem mudar a UX na futura integração. Retorna `null` enquanto dimensões/superfície não permitem câmera invertível. |
| `getViewerCameraProjection(camera)` | Matriz e inversa na ordem Paper/CSS; pan em CSS pixels, `f`, `s/k`, `s/f`, `zoomRatio` e limites nominais nos três espaços. Retorna `null` quando suspensa. Não arredonda coordenadas nem aplica DPR. |
| `reduceViewerCamera(camera, command)` | Comandos `pan` por delta de tela, `zoom` em `z_v`, rotação visual absoluta, espelhamento, resize e reset. Zoom/rotação conservam centro; espelhamento conserva pan; resize conserva pose e `k`; reset recalcula fit e conserva espelhamento. Comandos numéricos inválidos são ignorados. |
| `transformViewerPoint(matrix, point)` / `clientPointToImage(projection, client, surfaceOrigin)` | Conversões sem clamp clínico; origem em coordenadas client da superfície útil, sem repetir scroll, padding/borda ou escala. Entrada não finita retorna `null`. |
| `ViewerCameraStore.open/getSnapshot/dispatch/close/remove/clear` | Uma sessão ativa por owner; reabrir imagem invalida o token anterior e retoma o snapshot compatível. Trocar organização limpa o cache; mudar identidade/dimensões originais substitui o snapshot. Exclusão/clear invalidam sessões. Sem armazenamento persistente ou consulta ao backend. |

`matrixId` é identidade local estável da matriz original, não um campo novo
exigido da API: pode usar o ID da imagem quando o original for imutável nesse ID.
Não usar URL assinada, revisão de plano, seleção ou resultado clínico nessa chave.
O store pode abrir antes do primeiro layout útil; inicializa a câmera somente
quando recebe resize válido. Se uma câmera já existe, tamanho zero/inválido
suspende a projeção e preserva a última pose, retomada sem refazer fit.
Na futura integração, chamar `open` na ativação do contexto e enviar resize por
`dispatch` da sessão capturada; não reabrir o store em cada render ou ACK.
Snapshots e entradas de identidade são copiados/congelados; não retêm a URL ou
outros metadados de um objeto de renderização passado como dimensões.

O modelo expõe **limites nominais**, sem impor clamp universal nem arredondar
`s`: wheel, botão, teclado e pinça possuem regras diferentes em R05/R07/R17.
Essas regras serão aplicadas pelos respectivos caminhos das etapas 4/7, ainda
não iniciadas. Isso mantém possível o overshoot observado, sem instalar eventos
ou antecipar Hammer. Não foi criado um segundo controlador ativo de câmera.

#### Antes × depois, evidência e adaptações da Etapa 1

Antes, existiam somente as equações documentadas e a matriz de zoom/pan do viewer.
Depois, há implementação testável da câmera, conversão direta/inversa e isolamento
de sessões por contexto. Viewer, imagem, Paper e overlays continuam executando
os caminhos anteriores; sua conexão e sincronização por frame pertencem à Etapa 2.

Seguido da referência: separação de escala do raster/zoom da view (R07), pan por
inversa da câmera (R09), centro conservado no zoom sem cursor (R04/R13), rotação
visual separada da geometria clínica e distinção entre câmera e consolidação (R18).
Seguido do contrato local: raster virtual original, margem de 24 px, resize sem
fit automático, reflexão em torno da imagem e cache por contexto (4.1/4.3).
Essas adaptações continuam identificadas como nossas; não há alegação de bundle
ou resposta de gesto idênticos à referência.

Nenhum ajuste de backend é necessário para a Etapa 1. Resultados oficiais,
calibração, TPA, comandos e writer existentes foram preservados. Restauração
remota ainda depende dos pontos concretos da seção 6.2; nada foi serializado em
`viewport` nem em `image_transform` por analogia. `selectedQuads` segue a nota
independente da seção 6.3.

#### Validação da Etapa 1 e limitação encontrada

- TypeScript do app aprovado com `tsc --noEmit --incremental false`, usando as
  dependências existentes. Não foi gerado/reescrito cache incremental do projeto.
- 30 testes aprovados em `viewer-camera.test.mjs` (17), `viewer-editor.test.mjs`
  (7) e `paper-landmarks.test.mjs` (6). Incluem matriz/inversa com subpixels,
  bordas e pontos externos, reflexão/rotação, deslocamento client após scroll,
  resize com dimensões de fullscreen, suspensão/retomada, sessões antigas e
  invariância das prévias/comandos reais de Distância e TPA. O teste de TPA
  existente mantém cobertura de ACK atrasado no writer com transporte sintético.
- ESLint do arquivo de teste novo aprovado. A verificação de produção é o
  TypeScript acima; não foram alteradas regras de lint nem instalados parsers.
- Verificação adicional de `paper-marker-scene.test.mjs`: o modo strip-only
  não carrega parameter properties de código existente. Com
  `--experimental-transform-types`, cinco testes passaram e um falhou em
  `:92`: após `marker:null`, o teste espera a camada ativa invisível e ela está
  visível. O arquivo de teste e a cena/camadas existentes não foram alterados,
  nem importam o modelo novo. Registrar essa divergência para a integração da
  Etapa 2; não considerar a suíte completa aprovada nem corrigir trabalho alheio
  nesta etapa. A falha não é um pedido de backend.
- Sem navegador, aceite visual/dispositivo, chamadas remotas, dependências
  novas ou alterações de schema/BFF. A documentação local de Next instalada não
  contém `dist/docs`; foi conferido seu README. Estes módulos não usam APIs Next.

Reprodução técnica, a partir de `apps/web`:

```powershell
$env:NODE_OPTIONS='--max-old-space-size=2048 --max-semi-space-size=8'
node node_modules/typescript/bin/tsc --noEmit --incremental false
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --test test/viewer-camera.test.mjs test/viewer-editor.test.mjs test/paper-landmarks.test.mjs
node node_modules/eslint/bin/eslint.js test/viewer-camera.test.mjs
```

### Etapa 2 — Aplicar a câmera à imagem, ao Paper e às sobreposições

**Estado: implementada; verificação técnica registrada abaixo. Aceite visual
pendente pelo usuário.** Não iniciou as etapas 3–12.

**Entregar:** sincronização visual por frame usando a mesma câmera.

- A cena Paper recebe a câmera diretamente; React acompanha o estado consolidado
  para menus/percentual, sem comandar cada movimento do ponteiro.
- Projetar a imagem DOM/textura com matriz equivalente à do Paper e adaptar os
  overlays SVG ainda existentes, inclusive TPLO e fallback de Canvas.
- Projetar corretamente rótulos, regiões de quadrantes e ações flutuantes. Texto
  e controles continuam legíveis conforme o comportamento verificado por ferramenta.
- Manter alças/tolerâncias em pixels de tela, respeitar devicePixelRatio sem
  multiplicar o movimento ou aplicar o zoom duas vezes.
- Separar atualização de câmera de recálculo geométrico das ferramentas, evitando
  reconstrução de caminhos e consulta a estilos a cada evento bruto.

**Concluída quando:** imagem e todas as marcações permanecem alinhadas sob qualquer
combinação suportada de zoom, pan, rotação e espelhamento.

#### Entrega da Etapa 2

- `hooks/use-viewer-camera.ts` conecta o modelo e o store ao viewer. É somente
  uma ponte cliente: não instala reconhecedores, wheel ou novos atalhos. A
  câmera local recebe comandos; React acompanha consolidação, resize e controles,
  sem `setPan` React por movimento bruto. O pointer-up conserva a posição final.
- `lib/viewer-camera-presentation.ts` agrupa mudanças de câmera em um único
  callback por frame, entrega a última câmera a assinantes e invalida callbacks
  pendentes no dispose. Não substitui `view.onFrame` nem callbacks das camadas.
- `CaseImageViewer` usa dimensões originais e `matrix(a,b,c,d,tx,ty)` com origem
  `(0,0)` na imagem. Textura, máscara, contorno de simulação TPLO e SVG ficam
  no mesmo contêiner transformado. A transformação clínica do fragmento continua
  interna a esse contêiner, independente da câmera.
- `PaperMarkerScene.bindCamera` recebe o mesmo snapshot e aplica os mesmos seis
  coeficientes. Pan não executa os updates das camadas, não troca paths/segmentos
  e não recalcula resultados. Zoom/reflexão atualizam a apresentação em pixels
  de tela; os caminhos são retidos. Segmentos salvos de Distância também passaram
  a ser atualizados em vez de recriados.
- Rótulos Paper têm matriz base preservada e compensação de rotação da câmera;
  o fallback SVG usa a mesma ordem de compensação `T × F × R(−θ+ângulo)`.
  Isso preserva a orientação própria dos rótulos de Distância e mantém valores,
  numeração TPA e textos TPLO legíveis. Câmera não reinterpreta o valor clínico.
- Ações flutuantes e os pontos que elas evitam são projetados pela matriz comum;
  os botões ficam em CSS pixels fora da imagem. Durante pan permanecem ocultos
  pelo guard já existente e reaparecem na posição consolidada.
- O input usa origem **da superfície** em coordenadas client e inversa da câmera.
  Um retângulo virtual, sem rotação, permite conservar os adaptadores existentes,
  seus limites e tolerâncias CSS; o retângulo DOM da imagem girada deixou de ser
  fonte de coordenadas. Não se acrescenta scroll nem DPR. O Paper continua
  responsável por seu backing store; não há multiplicação adicional de deltas.
- Traços, tracejados e alças SVG usam unidades originais equivalentes a pixels
  de tela. A câmera externa não aplica novamente o zoom a esses tamanhos.
  A forma/interação das ferramentas não foi redesenhada nesta etapa.
- O store pertence à página do workspace, isolado pelo QueryClient/contexto e
  caso, e é repassado ao viewer. A chave local codifica caso/imagem; `matrixId`
  usa a identidade da imagem original imutável e as dimensões são verificadas.
  Não há URL temporária ou revisão clínica nessa chave. O namespace interno
  `workspace` não é um tenant enviado à API: o isolamento efetivo vem do owner
  do store, recriado por contexto/caso. Trocar imagem pode desmontar o viewer
  sem perder seu snapshot. A lista confirmada remove snapshots de imagens
  excluídas; sair/trocar contexto limpa o store. Reload continua começando em fit.

#### Antes × depois, decisões e adaptações da Etapa 2

| Antes | Depois |
| --- | --- |
| React controlava cada movimento da câmera; DOM e Paper reconstruíam suas próprias matrizes de zoom/pan | Modelo único alimenta o canal de frame. Pan atualiza DOM/Paper diretamente; React recebe o estado consolidado. |
| Imagem DOM com fit CSS e transformações relativas; Paper calculava outra matriz | DOM/textura/SVG trabalham nas dimensões originais e compartilham a matriz do modelo com o Paper. |
| Picking dependia do bounding box da imagem | Inversa comum resolve rotação/reflexão/offset, conservando precisão e gates dos adaptadores. |
| Rótulos só compensavam reflexão | Também compensam rotação visual; alças/traços mantêm unidades de tela e ações usam a projeção comum. |
| Troca de imagem/desmontagem perdia enquadramento; resize refazia fit implicitamente | Store por workspace recupera snapshot compatível; resize conserva centro/escala/rotação e atualiza percentual conforme 4.1. Restaurar enquadramento refaz fit. |
| Teste Paper esperava camada vazia oculta, mas a implementação a mantinha visível | A camada fica oculta sem marcador ou conteúdo visível das camadas; as seis verificações da cena passam. |

Seguiu R07/R09/R18 e o contrato de 4.1. As adaptações do raster virtual, margem
de 24 px, resize e isolamento local são as já identificadas na Etapa 0. A
compatibilidade dos adaptadores por retângulo virtual é uma adaptação da nossa
arquitetura; não é um trecho copiado do VPOP. Botões ainda mantêm o passo e
intervalo antigos, e a mão ainda é necessária para pan: a dinâmica contínua
e a navegação contextual pertencem às etapas 4/5. Rotação/pinça já podem ser
projetadas matematicamente, mas seus gestos/controles não foram habilitados.

Não há novo ajuste de backend exigido por esta etapa. Nenhum schema, comando,
resultado oficial ou writer foi alterado. Permanecem para restauração remota
os itens concretos de 6.2 (base/limites de zoom, convenções de pan, campo de
rotação visual e eventual espelhamento); `selectedQuads` continua independente.

#### Verificação e aceite da Etapa 2

O teste de apresentação cobre coalescência/cancelamento de frames, equivalência
dos coeficientes DOM/Paper, picking em coordenadas originais, tamanho de alças
e traços, texto sem giro acumulado, suspensão/retomada e descarte da cena.
O teste React cobre StrictMode/import assíncrono, fallback sem Canvas, offset
da superfície, pan sem render de overlay por movimento, zoom, resize/reset,
retomada após remount e rejeição de sessão/contexto antigo. Inclui preservação
de enquadramento em rerender de apresentação, sem acesso remoto.

O harness antigo de TPLO foi adaptado para projetar os cliques das fixtures
pela câmera real, em vez de falsificar o bounding box da imagem. Expectativas
numéricas de ida/volta usam tolerância de `1e-12` quando necessário; pontos de
produção não foram arredondados. O harness Paper recebeu provider i18n, frame
de ambiente visual JSDOM e uma asserção booleana para não inspecionar uma árvore
DOM/Fiber inteira durante espera pelo import (a inspeção causava falta de memória).
Isso não é validação de renderização em navegador real ou de dispositivos.

Resultado final: **110 testes aprovados em nove arquivos**, com oito testes
adicionados nesta etapa (cinco de apresentação e três React). TypeScript do app
aprovado sem emissão/cache incremental; ESLint dos três testes alterados/novos
aprovado. UTF-8, whitespace, etapas sequenciais e preservação dos arquivos locais
conferidos. As dependências/lockfile, contratos clínicos e backend não foram alterados.

Reprodução, a partir de `apps/web`, sem baixar dependências:

```powershell
$env:NODE_OPTIONS='--max-old-space-size=2048 --max-semi-space-size=8'
node node_modules/typescript/bin/tsc --noEmit --incremental false
$env:NODE_OPTIONS='--max-old-space-size=1024 --max-semi-space-size=8'
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/viewer-camera.test.mjs test/viewer-camera-presentation.test.mjs test/paper-marker-scene.test.mjs test/paper-marker-overlay.test.mjs test/paper-landmarks.test.mjs test/viewer-editor.test.mjs test/tplo-preview.test.mjs test/tplo-fragment.test.mjs test/tplo-viewer-placement.test.mjs
node node_modules/eslint/bin/eslint.js test/viewer-camera-presentation.test.mjs test/paper-marker-overlay.test.mjs test/tplo-viewer-placement.test.mjs
```

**Aceite manual permanece pendente:** conferir M04–M06/M10–M15, com zoom por
botões, mão, espelhamento, fullscreen, rótulos e ações flutuantes. Nenhuma
fluidez de dispositivo, resposta de novo gesto ou persistência remota foi
declarada aprovada. O usuário faz a comparação visual; não foi aberto browser.

#### Segunda revisão da Etapa 2 — 27/11/2026

Revisão solicitada pelo usuário após a entrega. Foram confrontados o contrato
4.1, as invariantes de 4, a entrega da Etapa 2 e os caminhos reais de câmera,
input, Paper/SVG, armazenamento e cancelamento. Não houve avanço de etapa.
Os testes anteriores não cobriam todos os casos abaixo; a revisão encontrou
e corrigiu quatro falhas concretas:

| Achado / antes | Correção / depois | Evidência técnica |
| --- | --- | --- |
| Uma câmera suspensa não aceita comandos; mudar o espelhamento nesse estado podia ser ignorado na retomada, pois `referenceScale` continuava igual. O mesmo risco existia ao reabrir um snapshot. | O callback de resize reaplica a configuração de espelhamento mais recente após tornar a câmera válida, antes de publicá-la. Centro/pose respeitam a política de reflexão já definida. | Teste React reproduziu `true !== false` antes da correção e passou depois; cobre suspensão, retomada e remount com store compartilhado. |
| O listener de blur era instalado somente para alguns editores; pan em leitura/sem ferramenta podia permanecer ativo e continuar com um movimento antigo. Ocultar a aba tampouco encerrava esse caminho. | Blur e `visibilitychange` encerram a interação em todos os modos, limpam captura/prévias e consolidam a câmera. `ViewerCameraPresentation.settle()` aplica a última pose válida aos assinantes, cancela o frame pendente e invalida callbacks já extraídos da fila. | Teste React demonstrou deslocamento posterior ao blur antes da correção. Agora passa para blur e aba oculta; teste do scheduler garante ausência de frame tardio. |
| A inversa pode devolver resíduos de ponto flutuante junto às bordas, como `x=-5.68e-14`; o teste estrito de bounds rejeitava um clique projetado exatamente no canto. | `viewerInputContains` usa somente uma margem numérica de 32 epsilons de máquina, proporcional às coordenadas CSS, no gate de entrada. Não arredonda/snap pontos, não muda o raio de hit test e não aceita entradas realmente externas. Viewer e hook de marcadores compartilham o gate. | 32 cantos projetados/invertidos em combinações de rotação/reflexão, com subpixels preservados e rejeição de pontos externos por `1e-5` pixel original. A sondagem estrita anterior rejeitava 20 desses cantos. |
| Calibração/Distância não incluíam a base da câmera na identidade do gesto. Um resize entre down e up podia mover uma ponta usando a transformação nova. | Todos os editores invalidam arraste quando escala, rotação ou tamanho da superfície mudam; pan transitório continua fora da identidade quando a mão é o responsável. O último rascunho válido permanece intacto. | Teste de Calibração reproduziu um commit indevido antes da correção e passou depois, com nenhum `onMarkerChange` após resize do arraste antigo. |

Além das correções, foram conferidos com testes o owner do store em StrictMode
com `ResizeObserver` assíncrono, a retenção do enquadramento após remount e o
ponto de ancoragem dos textos Paper sob rotação/reflexão. As asserções de texto
agora verificam posição além de orientação; não foi necessário alterar esse
caminho. O pan continua sem renderização de geometria por evento bruto.

Validação após as correções: **116 testes aprovados nos mesmos nove arquivos**,
incluindo seis regressões novas (quatro React e duas de apresentação). TypeScript
sem emissão/cache incremental e ESLint dos testes também aprovados. Os comandos
de reprodução permanecem os da subseção anterior. Antes das correções, os testes
de espelhamento, blur e resize reproduziram as falhas; a sondagem dos cantos
demonstrou a rejeição numérica que o novo gate resolve. Os arquivos locais alheios
à revisão foram preservados; UTF-8 e whitespace foram conferidos.

Os itens corrigidos são adaptações de robustez necessárias à integração local
e às invariantes já aprovadas, não novos gestos atribuídos à referência.
Wheel/Hammer, nova dinâmica de zoom, histórico e remoção por movimento continuam
fora desta revisão. A equivalência visual e de resposta em dispositivo continua
dependendo do aceite do usuário; não foi inferida pelos testes.

Nenhum ajuste adicional de backend foi identificado. Schemas, BFF, writer,
dependências e resultados oficiais permanecem preservados; a seção 6 continua
registrando as pendências reais de restauração remota e `selectedQuads`.

### Etapa 3 — Integrar Hammer e o ciclo de reconhecimento

**Estado em 27/11/2026: implementada e revisada novamente; aceite visual/dispositivos pendente.**

**Entregar:** um Manager por superfície ativa, carregado somente no cliente.

- Declarar dependência direta e tipagem compatível. Importar no browser, com
  proteção para SSR, montagem interrompida e React Strict Mode.
- Reproduzir a configuração de R02/R03 e suas relações de reconhecimento.
- Usar a lista explícita e ordenada da seção 2.1, incluindo os defaults H08–H12;
  não aplicar o preset de `Hammer(element)`, não adicionar Press e não reescrever
  as relações recíprocas como dependências unilaterais.
- Normalizar início, movimento, fim, cancelamento, centro e quantidade de ponteiros.
- Impedir duplicidade entre eventos Pointer existentes, mouse sintético e Hammer.
  O caminho antigo e o novo não podem aplicar o mesmo delta.
- Confinar `touch-action` e listeners à superfície; preservar interação de menus,
  formulários e rolagem fora do visualizador.
- Limpar Manager, listeners nativos, capturas, debounces e frames ao desmontar.
- Resetar reconhecedores com timers e restaurar o `touch-action` possuído pelo
  hook; o `Manager.destroy()` isoladamente não cobre toda essa limpeza.
  Se o carregamento falhar, manter um único caminho funcional de navegação.

**Concluída quando:** cada gesto gera uma única sessão e cancelamentos não deixam
pan/zoom ativo nem disparam ações tardias.

#### Distribuição conferida e dependências da Etapa 3

- `hammerjs@2.0.8` fixado como dependência direta de `web` e
  `@types/hammerjs@2.0.46` como dependência de desenvolvimento. Instalação com
  `--save-exact --ignore-scripts`, após comparar o tarball publicado com o
  [arquivo oficial da tag v2.0.8](https://raw.githubusercontent.com/hammerjs/hammer.js/v2.0.8/hammer.js).
  Os dois `hammer.js` são idênticos byte a byte: SHA-256
  `18c777ac5c4c0cd9cce49404a6228b2e5f244ab0ee1b97a0a9c864ef9f33e7d8`.
- O banner e `Hammer.VERSION` dessa distribuição são `2.0.7`; isso não altera
  a identidade `2.0.8` do pacote publicado. H01–H14 e os defaults foram
  confrontados com o chunk estudado e exercitados na biblioteca instalada.
  Não foi declarada igualdade byte a byte entre o pacote e o chunk compilado
  do usuário; o chunk continua apenas como fonte estática, sem execução/import.
- O manifesto conserva todas as dependências anteriores; somente as duas entradas
  acima foram acrescentadas. Comparado ao início desta etapa, o lockfile ganhou
  17 linhas, sem remoções ou atualização de outras versões. Artefatos locais da
  conferência e backups anteriores à instalação ficam em `tmp/viewer-hammer-stage3/`.

#### Entrega, decisões e antes × depois da Etapa 3

| Antes | Depois / evidência |
| --- | --- |
| Sem dependência Hammer direta ou proprietário de reconhecimento | `use-viewer-navigation.ts` carrega o pacote por import dinâmico somente após montagem cliente válida. `ViewerGestureManager` mantém um único Manager ativo por superfície/contexto de câmera. Import tardio e Strict Mode não revivem proprietários desmontados. R01–R03/H14. |
| Apenas eventos Pointer, sem normalização comum de navegação | Sessão com identificador, câmera inicial imutável, fase, centro local CSS, delta, escala, rotação, tipo e contagens raw/ativas/alteradas/máximas. Fim subtrai `changedPointers`, conservando snapshot terminal durante emissão dos reconhecedores. H03/H04. |
| Entrada multitoque podia disputar a edição de um dedo | Captura nativa arbitra a entrada antes dos handlers React. Segundo dedo interrompe somente prévias transitórias, solta captura clínica e conserva rascunho/pontos parciais. Dedos restantes não editam nem criam pontos; é necessário soltar todos e começar novamente. Se um ponteiro for cancelado, os outros continuam reservados. Seção 4.2. |
| Limpeza distribuída, sem recursos Hammer | Blur/hidden/cancel/perda involuntária de captura encerram a sessão, param o frame pendente de câmera e cancelam prévias/teclas. Timers dos reconhecedores são resetados antes de `destroy`; handlers e estilos possuídos são restaurados. Troca de contexto/unmount invalida import e remove listeners. H14 e seção 4.3. |

A configuração usa **exatamente sete reconhecedores**, nas chamadas e ordem da
seção 2.1: Swipe esquerdo/direito, Pan, Rotate, Pinch, Doubletap e Tap. Usa
`new Manager`, sem preset, Press, dependência de Tap em Doubletap ou seleção
forçada de `inputClass` por plataforma. Defaults e relações recíprocas foram
assertados na biblioteca real, incluindo Pan >5 px, Swipe >10 px/velocidade >0.3,
Tap 250/300 ms e tolerâncias 9/10 px. Primeiro Tap não recebe espera artificial.

Os handlers nativos preservam o bloqueio de Pan/Rotate/Pinch ao **iniciar
exatamente três toques**, como no index. Novo início com outra contagem restaura
a configuração de reconhecimento; `touchend` não a reescreve por subtrair o dedo
encerrado. A adaptação já fechada em 4.2 para quatro ou mais dedos continua:
a sequência fica reservada, os inputs são normalizados e eventos reconhecidos
com `maxPointers >= 4` não são entregues a ações da aplicação até novo início.
Isso distingue configuração fiel do Manager e gate explícito do adaptador.
Gates Android por seleção/alça/precisão continuam na Etapa 5/7; não foram
substituídos pela escolha automática do input nem declarados implementados aqui.

**Fronteira desta entrega:** os reconhecedores publicam eventos normalizados,
mas ainda não acionam zoom por doubletap, seleção contextual, pinça/rotação de
câmera ou undo/redo. Essas ações pertencem às etapas 4/5/7/11. O caminho Pointer
preciso existente continua sendo o único que aplica pan atual e edição clínica,
autorizado pelo arbitrador; Hammer não reaplica seu delta. A mão e os botões em
passos continuam como na Etapa 2. O pan atual ainda não foi migrado ao limiar
contextual da Etapa 5. Nenhum `center` arredondado vira ponto anatômico e nenhum
limiar de navegação foi imposto às alças subpixel.

#### Adaptações e revisão da Etapa 3

- O gate nativo funciona enquanto o pacote carrega ou se a carga falha. Nesse
  intervalo, só o caminho Pointer existente aplica mudanças. Se o import resolver
  no meio de uma sequência e Hammer tiver perdido seu início, ela continua no
  fallback exclusivo; reconhecimento completo começa na próxima sequência.
- Controles internos, formulários e inícios fora da superfície são ignorados
  por toda a sequência, incluindo seu fim. Gestos iniciados na superfície
  continuam podendo terminar na janela. Nenhum listener impede rolagem fora
  dela. `touch-action:compute` é do Manager, na mesma superfície `touch-none`
  existente; cleanup restaura valor/prioridade anteriores apenas se ainda possuir
  o estilo, sem apagar alteração de outro proprietário.
- Cancelamento de ciclo de vida emite fim normalizado com fase `cancel` e último
  centro válido, sem inventar um novo ponto. O Manager anterior é destruído e
  substituído para também limpar o estado privado do adaptador de input; nunca
  coexistem dois. A lib não fornece API pública para esvaziar esse estado isolado.
- Os timers de Tap são cancelados explicitamente. Os timers privados de 2.500 ms
  do `TouchMouseInput` apenas expiram posições de deduplicação; a API não permite
  cancelá-los. Após destroy não há listeners nem ações da aplicação associados;
  não alterar/vendar a biblioteca só para acessar esse detalhe privado.
- A revisão corrigiu a passagem do fim de um gesto iniciado em controle interno,
  a reserva após cancelar um dos dedos e a carga ocorrida no meio da sequência.
  Conferiu separadamente bloqueio nativo de três dedos e gate local de quatro+.
  Movimentos/teclas durante a reserva não repõem cursor de criação nem confirmam
  ponto; Esc continua disponível. Também foi corrigida uma referência ao viewport
  na extração do cancelamento comum, e erros DOM agora fazem o teste React falhar.

#### Verificação e pendências da Etapa 3

- TypeScript: `node node_modules/typescript/bin/tsc --noEmit --incremental false`
  em `apps/web`, aprovado, sem emissão ou alteração de cache incremental.
- **136 testes aprovados em dez arquivos**: os nove da revisão da Etapa 2,
  agora com três regressões React adicionais, mais 17 testes em
  `test/viewer-gestures.test.mjs`. Comando anterior com
  `--experimental-transform-types --test --test-concurrency=1` e inclusão desse
  arquivo; `NODE_OPTIONS='--max-old-space-size=1024 --max-semi-space-size=8'`.
- Cobertura nova: checksum e versão interna, configuração/ordem/defaults/relações
  reais, limiar Pan sem arredondar input clínico, simultaneidade e centro local,
  Tap/Doubletap, contagens terminais, três/quatro dedos, cancelamento e reserva,
  continuação fora, filtros de alvo, deduplicação real TouchMouse em 25/26 px,
  timers/estilos/listeners, falha/import tardio/SSR e Strict Mode. React confirma
  arraste clínico cancelado sem commit, edição subpixel nova e preservação do TPA
  parcial sem confirmar ponto por mouse/toque/Enter durante a reserva.
- ESLint dos dez testes aprovado. UTF-8, whitespace, dependências/lockfile e
  preservação dos arquivos anteriores conferidos ao encerramento.
  Dos 179 arquivos locais capturados no início, nenhum foi removido. Somente
  seis mudaram: este plano, README da feature, viewer, teste React e os dois
  arquivos de dependências. Os três arquivos novos de implementação/teste são
  `use-viewer-navigation.ts`, `viewer-gesture-manager.ts` e `viewer-gestures.test.mjs`.
- Sem browser, escrita clínica remota, alteração de schema/BFF/writer ou backend.
  **Não surgiu ajuste novo de backend na Etapa 3.** Permanecem os alinhamentos
  concretos de viewport da seção 6.2 e `selectedQuads` da 6.3, independentes deste
  reconhecimento. Resultados oficiais continuam exclusivamente no backend.
- Aceite visual/tátil M01–M11 permanece com o usuário. Teste JSDOM não comprova
  fluidez, toque de dispositivo, scroll/trackpad nem equivalência visual final.
  Etapa 4 permanece não iniciada, aguardando autorização específica.

#### Segunda revisão da Etapa 3 — 27/11/2026

Revisão solicitada pelo usuário, limitada à Etapa 3. Configuração dos sete
reconhecedores, defaults, relações recíprocas, import cliente, sessões, arbitragem
precisa, reserva multitoque e limpeza foram conferidos novamente contra 2.1/4.2/4.3.
Nenhuma ação das etapas seguintes foi habilitada.

Duas falhas de limpeza foram reproduzidas com testes que falhavam antes da correção:

| Antes | Depois |
| --- | --- |
| Uma alteração externa apenas na prioridade de `touch-action`, mantendo o valor `none`, era confundida com estilo ainda possuído pelo hook; cleanup sobrescrevia o `!important` externo. | A propriedade é comparada por valor **e prioridade**. Alteração externa em qualquer um deles impede restaurar por cima desse proprietário. |
| O bloqueio de três dedos fazia o próprio Hammer recomputar `touch-action` de `none` para `pan-y`; cleanup comparava com o valor inicial e deixava de restaurar o estilo anterior. | A posse acompanha o valor/prioridade após cada atualização dos reconhecedores. Desmontagem restaura o valor/prioridade anterior; alteração externa anterior a uma nova atualização passa a ser o novo alvo de restauração. |

Não foram alterados reconhecedores, seus parâmetros, regras de três/quatro dedos,
coordenadas clínicas, câmera ou callbacks de gravação para corrigir essas falhas.
A atualização trata o ciclo de vida do estilo já exigido em H14/4.3.

**Comentários:** removidos 17 comentários dos três arquivos novos da Etapa 3:
`viewer-gesture-manager.ts` (12), `use-viewer-navigation.ts` (2) e
`viewer-gestures.test.mjs` (3). A remoção foi validada comparando a representação
sintática sem comentários antes/depois. A busca ampla em código próprio,
configurações e testes encontrou uma única menção ao nome da referência em
comentário, já removida, e nenhuma ocorrência remanescente nesses arquivos.
Documentação, fontes anexas, artefatos temporários e bibliotecas de terceiros
foram preservados. Não acrescentar comentários ao código nas próximas alterações;
justificativas e rastreabilidade ficam neste plano.

**Validação:** 143 testes aprovados nos mesmos dez arquivos, sete adicionais em
`viewer-gestures.test.mjs` (24 nesse arquivo). As regressões adicionais cobrem
os dois erros de CSS, transferência de estilo externo antes de nova atualização,
perda involuntária de captura, liberação intencional ao entrar em multitoque,
isolamento entre superfícies e falha parcial de configuração do Manager com
restauração dos estilos/fallback funcional. TypeScript sem emissão/cache
incremental, ESLint dos dez testes, UTF-8 e whitespace aprovados.

Sem novas dependências, backend, browser ou escrita remota. As pendências reais
continuam em 6.2/6.3; resultados oficiais seguem no backend e aceite visual com
o usuário. Etapa 4 continua não iniciada. Dos 257 arquivos locais capturados
no início da revisão, nenhum foi removido; somente este plano, o Manager,
o hook e seu teste foram alterados.

### Etapa 4 — Reproduzir zoom por scroll, botões e teclado

**Estado em 27/11/2026: implementada e revisada tecnicamente; aceite visual/dispositivos pendente.**

**Entregar:** zoom contínuo de R04–R07, R13, R16 e R17 pela câmera comum.

- Registrar `wheel` nativo na superfície e aplicar a dinâmica confirmada de fator,
  agrupamento, frame, parada e consolidação. Confirmar comportamento nos limites
  e em mudanças rápidas de direção.
- Preservar o centro da câmera no scroll. Não introduzir foco no cursor como se
  estivesse no index fornecido.
- Usar a mesma operação nos botões e atalhos `+/-`, incluindo pressionar/manter,
  soltar, sair do botão, blur e limites ajustados pelo fit da referência.
- Integrar toque duplo de fator `1.2` e os filtros de alvo encontrados, coordenado
  com tap/seleção para não executar ações contraditórias.
- Atualizar percentual sem converter zoom em escala clínica. Distinguir wheel de
  mouse, eventos de trackpad e pinça reconhecida; não prometer suporte de dispositivo
  que ainda não foi verificado visualmente.

**Concluída quando:** scroll e controles respondem continuamente, encerram o loop
ao parar e não criam alterações nas ferramentas ou gravações por frame.

#### Entrega e antes × depois da Etapa 4

| Antes | Depois / evidência |
| --- | --- |
| Botões acrescentavam/subtraíam 25 pontos percentuais e limitavam `z_rel` a 0.5–4 | `ViewerZoomController` opera em `z_v=s/k`, usa limites calculados do raster virtual e fatores 1.02/0.98 por frame. O caminho `stepZoom` foi removido. R07/R16/R17 e 4.1. |
| Wheel e atalhos de zoom não estavam conectados | Wheel nativo local, agrupamento 25 ms/maxWait 25, fator acumulado e loop comum de câmera; `+`, `=`, `-`, `_` mantêm zoom no viewer ativo. Não exige Ctrl, não altera ferramenta e não normaliza `deltaMode`. R04–R06/R16/H13. |
| Doubletap reconhecido sem ação | Doubletap válido de um ponteiro amplia ×1.2 com clamp, centro conservado e decisão de alvo capturada no início. Primeiro Tap continua imediato, sem failure/atraso novo. R13/H10/H12. |
| Câmera tinha apenas apresentação de snapshots isolados por frame | `ViewerCameraPresentation.animate` executa o incremento antes da distribuição do snapshot, na mesma fila de RAF já existente. DOM, Paper, SVG e controles recebem a mesma pose; não há loop de zoom concorrente. |

O controlador novo fica em `lib/viewer-zoom-controller.ts`, sem React, DOM,
HTTP ou cálculo clínico. Recebe relógio/timers e a interface da câmera; o hook
cliente instala/remove eventos e fornece controles acessíveis. Comandos de
câmera ficam vinculados ao proprietário capturado, enquanto callbacks de alvo
leem a ferramenta atual. Cleanup/import/timers antigos não transferem comandos
para a câmera de uma imagem nova.

#### Regras numéricas conferidas contra a referência

- Wheel usa somente o último `deltaY` de cada agrupamento, como o debounce
  trailing com `maxWait:25`; não soma deltas brutos descartados. Acumula
  `fator -= deltaY × 8e-5`, limita o fator a `[0.8,1.2]` e aplica
  `round3(z_v × fator)` a cada frame admitido. O teste de limite é sobre o
  zoom atual, conservando o overshoot de um frame. Mudança de direção altera
  esse fator acumulado, sem reiniciá-lo a cada evento.
- O timer de parada é rearmado pelo processamento agrupado. Ao expirar em
  100 ms, encerra o incremento, volta o fator a 1 e arma a consolidação local
  separada de 500 ms. Exemplo sem novos eventos: wheel em `t=0`, processamento
  em `t=25`, parada em `t=125`, consolidação em `t=625`. Não é o autosave clínico.
- Botões usam acumulador próprio com `round2(z_v × 1.02/0.98)`, testando o
  próximo valor antes de aplicar. O estado desabilitado segue as comparações
  estritas da referência para o próximo valor; um gesto já mantido ainda pode
  aplicar a igualdade admitida pelo handler. Teclado testa o valor atual antes
  da multiplicação e pode passar do limite. Não substituir por clamp uniforme.
  Enquanto o controle continua pressionado, frames sem novo valor nos limites
  não produzem deslocamento; release/leave/keyup/cancelamento encerram o ciclo.
- Doubletap faz clamp de `z_v × 1.2` em `[L,U]`, sem arredondamento adicional.
  Wheel/teclado/botões/doubletap conservam `C`, inclusive com rotação/reflexão.
  Não foi adicionado zoom no cursor nem compensação de centro da pinça.
- Resize conserva pose e fator `k`; os limites/percentual são consultados para
  o viewport atual. Fit continua com margem de 24 px, conserva espelhamento e
  cancela zoom em curso antes de restaurar o enquadramento. Valores inválidos
  ou que arredondem para escala zero não são aplicados, conforme 4.1.

#### Filtros, cancelamento e adaptações da Etapa 4

- Wheel usa `passive:false`, com `preventDefault`/`stopPropagation` síncronos
  somente quando consumido na superfície útil. É a adaptação aprovada em 4.3
  para a página rolável. Toolbar, controles, menus, formulários e áreas externas
  não entram nesse listener; wheel horizontal sem `deltaY` não é consumido.
  Eventos de mouse/trackpad/ctrl-wheel percorrem a dinâmica wheel sem heurística
  de plataforma; pinça Hammer não altera câmera nesta etapa. Sequência física
  multitoque reservada não consome também wheel/atalho de zoom.
- Botões preservam acesso por ponteiro/toque e Enter/Space mantidos. Um clique
  de acessibilidade sem sequência de pressão aplica um único incremento
  multiplicativo, nunca o passo antigo de 25%. O click emitido depois de uma
  pressão já processada não aplica incremento adicional. Release na janela,
  leave, cancel, foco perdido, blur e hidden encerram o trabalho possuído.
- O zoom interrompe apenas prévias transitórias de edição antes de mudar sua
  base de entrada, mantendo rascunhos e pontos parciais confirmados localmente.
  Nova entrada clínica, Esc, troca de contexto, suspensão ou desmontagem cancelam
  timers/RAF possuídos. Novo comando também invalida consolidação anterior:
  adaptação de posse local para não executar callback de uma operação antiga
  durante a seguinte. Nenhuma dessas interrupções emite comando clínico.
- A revisão reproduziu perda intencional de captura após iniciar wheel durante
  um arraste. O evento tardio cancelava o zoom novo. A liberação explícita agora
  identifica **somente sua própria** notificação de perda; uma perda involuntária
  posterior continua cancelando a sessão. O controle de estilo/prioridade da
  revisão anterior e a reserva até todos os dedos soltos foram preservados.
- Outra regressão cobre wheel recebido perto da parada anterior: se seus 25 ms
  de agrupamento terminarem junto/depois do idle de 100 ms, o grupo pendente
  reinicia a animação com fator 1 e não é descartado. O timer de consolidação
  anterior é invalidado; os dois casos foram reproduzidos antes da correção.
- Doubletap testa criação armada/parcial e alvos no início da sequência de um
  ponteiro, reutilizando geometrias/pickers e cena Paper. Alças de precisão,
  corpo/labels clínicos visíveis, controles especiais TPLO e criação não viram
  fundo. `PaperMarkerScene.hasNavigationTarget` mantém a consulta visual dentro
  do módulo, sem expor o PaperScope. Há fallback geométrico sem Canvas.
  A mão permite navegar no fundo durante criação; não muda a ferramenta por
  receber zoom. A proteção local de alças/criação é a adaptação já fechada em R13.
- Atualização visual de zoom publica também escala/percentual React uma vez
  por frame, necessária para SVG, alças e ações em pixels de tela. Pan continua
  imperativo, sem render por movimento bruto. Essa publicação visual é distinta
  do debounce de consolidação; não serializa cena nem grava por frame.
- O timer de chrome de 300 ms e seleção contextual continuam na Etapa 5.
  Não existe timer de chrome instalado para cancelar agora; a interface de
  reconhecimento permanece disponível para coordená-lo nessa etapa, sem atrasar
  seleção por antecipação. Pinça/rotação de câmera e histórico não foram ativados.

#### Validação e pendências da Etapa 4

- **165 testes aprovados em onze arquivos**: os dez da segunda revisão da Etapa 3
  mais `test/viewer-zoom.test.mjs`. São 22 testes adicionais: 14 do controlador/
  agendador com relógio determinístico, sete React e um de transferência de
  captura no Manager. Incluem deadlines 25/100/500 ms, maxWait com fluxo contínuo,
  overshoot/clamp/igualdade/quantização, resize, centro sob giro/reflexão, um RAF,
  Enter/Space/keyup fora/leave/blur/Esc, SSR/falha Hammer, contexto e import tardio.
- Os testes React verificam cancelamento local de rolagem, proteção de controles,
  percentual visível, doubletap real sem duplicar zoom e sem ampliar alça/criação,
  prévia clínica descartada e fallback wheel/botões com falha do Manager.
  A expectativa antiga de 25% foi atualizada nos testes de câmera e da folga
  TPLO; a folga de 48 CSS pixels permanece exigida após zoom/espelhamento.
- TypeScript sem emissão/cache incremental e ESLint dos onze testes aprovados.
  Não se trata de execução de toda a suíte legada do repositório; são os arquivos
  focados já usados na migração e sua ampliação. UTF-8, whitespace, preservação
  da árvore e ausência de comentários novos conferidos ao encerramento.
  Dos 257 arquivos locais capturados no início da etapa, nenhum foi removido;
  somente onze arquivos previstos foram alterados. Os dois arquivos novos são
  o controlador e seu teste. Nove snapshots de comparação ficam em
  `tmp/viewer-zoom-stage4/`; manifesto, lockfile e arquivos clínicos de contrato/
  gravação permaneceram idênticos ao início desta etapa.
- Reprodução em `apps/web`: comando de testes da Etapa 2, acrescido de
  `test/viewer-gestures.test.mjs test/viewer-zoom.test.mjs`, usando
  `--experimental-transform-types --test --test-concurrency=1`. TypeScript:
  `node node_modules/typescript/bin/tsc --noEmit --incremental false`.
- Sem dependências novas, browser, mudanças de schema/BFF/writer/backend ou
  escrita remota. **Nenhuma exigência nova de backend.** Continuam os itens de
  viewport em 6.2 e `selectedQuads` em 6.3; limites visuais não foram truncados
  para caber no zoom remoto sem base confirmada. Resultados oficiais continuam
  sendo responsabilidade exclusiva do backend.
- Aceite visual/dispositivos permanece com o usuário, especialmente
  M01/M02/M09/M10–M15/M18–M20. Conferir mouse, wheel/trackpad disponíveis,
  botões mantidos, teclado e doubletap comparando a resposta com a referência.
  Sem afirmação de fluidez, suporte físico ou equivalência visual por JSDOM.
  Etapa 5 permanece não iniciada, aguardando autorização específica.

### Etapa 5 — Navegação contextual e seleção por alvo

**Estado em 28/11/2026: implementada e revisada tecnicamente; aceite visual/dispositivos pendente.**

**Entregar:** pan pelo fundo e seleção contextual, sem exigir a mão como caminho normal.

- Fazer hit test no espaço correto e resolver prioridade de alça, corpo de ferramenta,
  controles especiais, quadrante, raster e fundo, seguindo R09/R10/R14.
- Reproduzir a diferença entre uma ferramenta selecionada e outra ainda não
  selecionada. Não prometer arraste imediato de qualquer objeto no primeiro gesto.
- Converter deltas com zoom e rotação, mantendo direção coerente sob espelhamento.
- Diferenciar tap de pan pelo limiar observado; movimento do fundo não cria linha
  ou ponto, e tap de seleção não aplica um deslocamento clínico.
- Preservar os limites efetivos de H08/H10 e a emissão na ordem Doubletap/Tap;
  não atrasar a seleção simples para aguardar a janela inteira de doubletap.
- Reproduzir seleção/deseleção e o comportamento de mostrar/ocultar controles de
  R14 na interface local equivalente, sem remover acesso a ações essenciais.
- Aplicar regras de plataforma observadas a partir da finalidade de cada condição;
  não espalhar detecção de plataforma pelos editores.

**Concluída quando:** fundo movimenta a imagem, alvo selecionado recebe a edição
permitida e menus permanecem utilizáveis sem trocas obrigatórias de modo.

#### Entrega e antes × depois da Etapa 5

| Antes | Depois / evidência |
| --- | --- |
| Pan de fundo dependia da mão, com delta bruto desde o down e ajuste final no up | O alvo inicial pode encaminhar a câmera no modo Marcar. Hammer reconhece Pan após >5 CSS pixels; `panstart` captura a âncora, movimentos seguintes aplicam deltas incrementais e `panend` encerra sem acrescentar o delta final. R09/H03/H08. |
| Seleção de candidatos dividida entre ramos de cada família e teste de 4 px no up | Tap real do Manager seleciona imediatamente o alvo inicial elegível. Arrastar um alvo ainda não selecionado não o edita nem o seleciona; câmera segue somente quando os gates permitem. R10/R14/H10/H12. |
| Não havia deseleção de fundo nem timer de chrome comum | Tap de fundo com seleção pede deseleção pelos callbacks/guards existentes; sem seleção/alvo, desktop alterna controles secundários depois de 300 ms. Doubletap cancela esse timer antes do zoom existente. iOS/Android não alternam chrome por Tap. |
| Entrada de navegação misturava decisões de pan/seleção aos ramos clínicos | `ViewerContextController` possui sessão, alvo, âncora e timer; `useViewerNavigation` o conecta ao Manager e ao fallback exclusivo. O Viewer conserva a edição precisa nos adaptadores existentes. |

O novo módulo é `lib/viewer-context-controller.ts`. Seu contrato usa apenas
coordenadas de tela/originais, resolução de alvo, operação de pan, consolidação
e timer local. Não recebe plano clínico, writer, API nem resultado oficial.
`ViewerGestureManager.usesHammer(event)` identifica eventos já processados pelo
Manager: o caminho bruto não volta a reconhecer/aplicar o mesmo pan ou Tap.
O fallback por Pointer permanece exclusivo durante carga/falha do Hammer;
não foi introduzida biblioteca, RAF paralelo ou segundo estado de câmera.

#### Regras e decisões fechadas na Etapa 5

- O alvo é capturado no início de uma sequência válida. A resolução distingue
  criação armada/parcial, alça/controle especial, corpo selecionado, quadrante,
  objeto ainda não selecionado, raster e fundo. A imagem é localizada pela
  origem da superfície e inversa da câmera. O centro arredondado do Hammer
  serve apenas a navegação/picking; arraste clínico continua com evento bruto
  subpixel e seus offsets. Não foi imposto o limiar Pan às alças.
- A consulta visual `PaperMarkerScene.navigationTarget` sobe dos filhos/labels
  ao grupo salvo correspondente. Ela valida a identidade contra os objetos
  disponíveis ao adaptador, conservando o ID original mesmo quando o grupo usa
  forma normalizada. Geometria oculta não participa do fallback; alvos bloqueados
  não recebem seleção nova nem edição por fallback. Visibilidade, ID/seleção,
  geometria disponível, permissões/bloqueios e contexto invalidam sessões antigas.
- Picking contextual usa 5 CSS pixels no desktop/iOS e 15 no Android,
  convertido pela escala atual, com fallback de segmento/braços/círculo sem
  Canvas. O interior do nosso CIRCLE mantém a semântica local de corpo; não foi
  transformado em LINE. Alças clínicas/precisão conservam seus raios existentes.
  Os limiares de arraste clínico e particularidades de R11/R12 continuam na
  Etapa 6; este picking não altera fórmulas nem o tamanho anatômico de objetos.
- Corpo/alça de alvo já selecionado segue para a edição permitida; se não for
  editável, bloqueia o gesto e não vira pan por omissão. Objeto não selecionado
  só é selecionado por Tap elegível; seu arraste pode navegar, nunca mover sua
  geometria. Limites de Tap/Doubletap permanecem os de H10/H12, com seleção no
  primeiro Tap, sem `requireFailure` ou espera de 300 ms nova.
- Pan contextual recusa seleção ativa no Android, além de alças/precisão e
  controles especiais já encaminhados à ferramenta ou bloqueados. A detecção
  Android/iOS/iPadOS é única no controlador cliente e não altera `inputClass`.
  A mão continua o override explícito previsto em 4.2, inclusive em leitura:
  clicar no botão existente pode ativar uma intenção de câmera local ligada ao
  proprietário; isso não concede permissão de edição/gravação ao alvo.
- Em criação armada/parcial, Marcar conserva o dono clínico e os pontos já
  confirmados localmente. A mão permite navegar sem concluir/refazer a criação.
  Calibração com marcador completo passa a permitir pan de fundo, enquanto
  marcador ausente ou mudança de tipo permanece criação. O controle clínico
  conserva a edição direta. Dois/três/quatro dedos continuam reservando a
  sequência como nas etapas anteriores; **não** foi ativada câmera multitoque.
- Os deltas de `panmove` passam pelo comando comum de câmera, que já divide
  pela escala e compensa rotação/reflexão. A referência retorna no `panstart` e
  no `panend`; por isso não aplicar o deslocamento que disparou o reconhecimento
  nem acrescentar no up um movimento que não veio em `panmove`. A mão usa essa
  mesma regra. A expectativa antiga de delta completo foi atualizada no teste:
  movimentos 410/420/430 a partir de 400 produzem 20 px após rebase em 410.

#### Adaptações necessárias e revisão da Etapa 5

- Deseleção usa callbacks opcionais nos contratos de picking/TPA, conectados no
  workspace a `select(null)`/`closeCleanEditor` existentes. Seus guards ainda
  recusam rascunho modificado, gravação/recuperação, revisão/lock e outras
  restrições. Tap não descarta nem salva automaticamente uma medida. Calibração
  não possui seleção independente de seu editor; não fechar/descartar esse
  rascunho por analogia. A ausência de callback não autoriza alterar geometria.
- Chrome local corresponde apenas ao grupo secundário de zoom/percentual na
  toolbar. Mão, Marcar quando disponível, Fit, Fullscreen e controles clínicos/
  recuperação continuam acessíveis. É a adaptação prevista em R14/4.3 para não
  ocultar ações essenciais. Tap de fundo alterna esse grupo após 300 ms no
  desktop; Esc, troca de contexto ou escolha explícita de modo revelam controles.
  Doubletap mantém o zoom ×1.2 da Etapa 4 e cancela a alternância pendente.
- O timer é cancelado/inválido em entrada clínica/seleção, pan reconhecido,
  zoom/wheel/atalhos, perda de foco relevante, blur/hidden/cancelamento,
  multitoque, contexto/objetos disponíveis diferentes e unmount. A fila de RAF
  continua a mesma. Pan não renderiza overlays por cada movimento bruto.
- O fallback sem Manager mantém pan de um ponteiro com limiar/rebase e Tap
  simples curto, sem competir com o Manager quando carregado. Reconhecimento
  completo de Doubletap/multitoque continua dependendo de Hammer; não declarar
  equivalência total em caso de falha da biblioteca. Import tardio não duplica
  a sequência que já pertence ao fallback.
- Foram removidos os ramos antigos de pan/candidato e seleção no up do Viewer.
  O quadrante continua no seu adaptador preciso, com prioridade das alças e
  callback existente; seu arraste não aplica câmera em paralelo. Nenhuma regra
  de persistência/recibo de `selectedQuads` foi alterada.
- A revisão reproduziu uma interferência com a alça de rotação clínica TPLO
  fora da imagem: resolver apenas dentro dos bounds a tornava fundo. A alça
  especial agora é identificada antes desse gate, preservando seu canal clínico
  existente, sem ativar rotação de câmera. Também foi conferido que tocar um
  alvo desabilitado não dispara deseleção como se ele fosse fundo.
- Não foram acrescentados comentários no código. Rastreamento e decisões ficam
  neste plano. Classes e módulos clínicos existentes não receberam reescrita de
  geometria, snapping, locks ou limiares; esse trabalho continua na Etapa 6.

#### Validação e pendências da Etapa 5

- **186 testes aprovados em doze arquivos**: os onze da Etapa 4 e
  `test/viewer-context.test.mjs`. São 21 testes adicionais: dez do controlador/
  picking/Paper, dez React e um do guard TPLO no workspace real com transporte
  local. Incluem seleção imediata, rejeição após pan/long press, rebase/fim de
  pan, inversa com giro/reflexão, 5/15 CSS pixels, label→pai, ocultos, Android/
  mão/leitura, chrome desktop/doubletap/Esc, fallback e contexto/timers antigos.
- As regressões de medidas/TPLO continuam aprovadas, inclusive alça de precisão
  subpixel, TPA parcial, fragmento/vértices, rotação clínica, autosave e ACK
  atrasado. O teste novo do workspace exige preservar o rascunho TPLO modificado
  e o plano confirmado depois do Tap de fundo. Não houve requisição real.
- TypeScript sem emissão/cache incremental e ESLint dos doze testes aprovados.
  Executar a partir de `apps/web` com os comandos da Etapa 4, incluindo
  `test/viewer-context.test.mjs`, `--experimental-transform-types`,
  `--test --test-concurrency=1` e limites de memória já registrados. Não foi
  declarada execução de toda a suíte legada do repositório.
- UTF-8, whitespace, preservação de arquivos e ausência de comentários novos
  conferidos ao encerramento. Nenhuma dependência, schema/BFF/writer ou arquivo
  de backend alterado. Sem browser ou escrita remota. Resultados oficiais
  continuam exclusivamente no backend; **nenhuma necessidade nova de backend**.
  Dos 268 arquivos locais capturados no início, nenhum foi removido; dez
  arquivos previstos foram alterados, além dos dois novos arquivos do
  controlador/teste contextual. Oito snapshots de comparação ficam em
  `tmp/viewer-context-stage5/`. Manifesto e lockfile permanecem idênticos ao início.
- Permanecem as pendências concretas de viewport em 6.2 e `selectedQuads` em
  6.3. O aceite visual/dispositivos continua com o usuário, especialmente
  M03–M06/M08–M15/M18–M20. Validar pan contextual, seleção/deseleção, prioridade
  de alças/quadrantes e chrome no navegador/dispositivo disponível. Testes
  locais não comprovam a sensação de resposta nem a equivalência visual final.
  Etapa 6 não iniciada; pinça/rotação de câmera e histórico continuam nas
  etapas 7/11, sem antecipação de escopo.

### Etapa 5A — Consolidar o host da cena e migrar a radiografia para Raster

**Estado: implementada e revisada tecnicamente em 28/11/2026; aceite visual e
verificação da entrega real das imagens pendentes.** Primeiro trabalho da revisão 4.5.

**Entregar:** host único de cena, radiografia Paper e ciclo de vida do asset,
reutilizando as camadas de medidas e a câmera existentes.

- Inventariar montagem condicional, referência da imagem DOM, load/error/retry,
  filtros e consumidores de `renderOverlay`. Evoluir host e interface da cena
  existente; não criar um segundo PaperScope para a radiografia.
- Carregar o raster com mapeamento preview → pixels originais, preservando fit,
  matriz/inversa, margem, limites, espelhamento, orientação e tamanho da superfície.
  Elemento de imagem apenas para decode interno é permitido, sem imagem visível
  duplicada. O canvas deve existir com editor `none` e com TPLO isolado.
- Implementar ajustes de imagem conforme 4.5, cache e invalidação por asset/ajuste,
  sem filtrar marcações. Conferir CORS real conforme 6.4; registrar evidência e
  necessidade concreta de alinhamento se a entrega impedir os filtros necessários.
- Preservar estados de carregamento/erro, callbacks, renovação da URL sem reset,
  último asset compatível e descarte de respostas atrasadas. Verificar import
  interrompido, StrictMode, troca de contexto, resize/fullscreen/DPR e liberação.
- Para TPLO ainda não migrado, manter composição antiga exclusivamente nesse
  fluxo durante a transição; documentar o gate temporário e seu responsável.
  Não sobrepor o raster novo à composição antiga. 5A não inclui migrar a máscara
  TPLO, criar gestos ou reformular adaptadores clínicos.
- Verificar mapeamento de resolução/proporção, preservação de câmera/rascunho,
  filtros só no raster, prontidão/erro e corridas de carregamento. Usar verificação
  real do renderer para cor/ordem dos filtros, além dos testes de estado.

**Concluída quando:** a radiografia dos fluxos migrados e as medidas são desenhadas
na mesma cena, sem regressão técnica de câmera/carregamento; a exceção transitória
TPLO está explícita e coberta. Registrar aceite visual pendente e eventual bloqueio
comprovado de entrega da imagem, sem declarar toda a arquitetura unificada.

#### Entrega e antes × depois da Etapa 5A

- `PaperMarkerScene` mantém o mesmo PaperScope/Project/View e agora possui
  `PaperRasterLayer`, atrás das geometrias. O grupo raster é bloqueado para hit
  test: fundo da radiografia não vira alvo clínico nem bloqueia pan/doubletap.
  A cena continua visível quando só há raster, sem depender de marcação ativa.
- `ViewerPaperMarkerOverlay` monta também com editor `none` e TPLO isolado.
  O host usa identidade de contexto/imagem/matriz/dimensões, sem URL temporária
  ou ferramenta na chave. A identidade de interação continua separada para
  limpar precisão/trocar o editor local sem desmontar a cena. Renovar somente
  a URL não cancela arraste clínico preciso nem operação de teclado da mesma matriz.
- `ViewerRasterAsset` é dono do carregamento/decode, pixels fonte e último frame
  filtrado. Import/cargas tardias são invalidadas por owner/geração; cancelamento
  retira handlers e fonte do elemento de decode. Cache e raster são descartados
  na troca de matriz/contexto ou desmontagem, sem reaproveitar imagem de outro caso.
- URL renovada conserva o último frame compatível até substituição válida. Falha
  com frame retido mantém o viewer montado, status acessível e retry; o hook da
  prévia preserva a recuperação mesmo se a renovação HTTP falhar. Sem frame válido,
  o callback de erro mantém o fluxo de recuperação existente do painel.
- `CasePreviewPanel` fornece dimensões originais e dimensões declaradas da prévia
  separadamente. O decode confere os metadados; o Raster recebe matriz explícita
  preview → original, através da propriedade pública tipada `raster.image`.
  Câmera, `k`, zoom/limites, calibração e geometria clínica permanecem em pixels
  originais. Não há dupla aplicação da escala do raster.
- Alterações de raster/medidas invalidam a fila de `ViewerCameraPresentation`;
  o desenho é agrupado com a câmera e sua animação, sem outro RAF. Pan/giro/reflexão
  da câmera não decodificam nem filtram pixels. Não há chamada HTTP por frame.

| Antes | Depois da Etapa 5A |
| --- | --- |
| Imagem DOM em todos os fluxos; Paper condicionado à presença de medidas | Raster e medidas na mesma cena nos fluxos migrados; host existe em toda superfície útil |
| URL/família de ferramenta participavam da chave de montagem Paper | Cena preservada por identidade da matriz; sessão da ferramenta tem chave própria |
| Filtros CSS na imagem; falha de renovação podia desmontar a prévia | Processamento/cache somente do raster e recuperação que conserva o frame compatível |
| Atualizações da cena podiam desenhar fora da fila da câmera | Invalidação usa a apresentação existente; câmera/animação e desenho compartilham a fila |

#### Adaptações e gate transitório da Etapa 5A

1. **Filtros:** escolhida a alternativa determinística de pixels sRGB em canvas
   fora da tela, com tabela de 256 entradas por ajuste e alfa preservado. Mantém
   brilho → contraste → inversão, com clamp por operação; não usa CSS no canvas
   inteiro nem depende do suporte desigual a `CanvasRenderingContext2D.filter`.
   As funções e o clamp seguem a especificação primária
   [Filter Effects](https://www.w3.org/TR/filter-effects-1/#FilterPrimitivesOverview).
   Essa é uma adaptação nossa para manter os controles existentes; não foi
   comprovado que a referência usa esse algoritmo/cache internamente. Comparação
   final de pixels, cor e interpolação no navegador permanece com o usuário.
2. **Proporção da prévia:** admite somente arredondamento para piso/teto no lado
   menor, calculado a partir do lado maior e da proporção original; dimensões
   declaradas, quando fornecidas, devem corresponder ao decode. Esse arredondamento
   já era compensado pelo `object-fill` anterior e agora é explícito/testado.
   Prévia incompatível retorna erro, sem redefinir a matriz clínica ou deformar
   arbitrariamente a imagem. Não exigir identidade da resolução da referência.
3. **Gate TPLO:** `simulation`, presença do produtor `renderOverlay` ou editor
   `tplo/tplo-select` conservam exclusivamente a imagem/composição DOM/SVG atual.
   Isso inclui TPLO salvo junto de medidas; não é apenas a seleção do fragmento.
   Nesses fluxos, a cena Paper continua montada, mas seu raster é retirado. O único
   produtor gráfico atual de `renderOverlay` é TPLO no workspace; foi inventariado
   e continua para 5B/5C. Medidas e câmera não são recriadas para trocar esse gate.
4. **Motor indisponível:** falha de contexto 2D/import mantém temporariamente o
   fallback DOM/SVG exclusivo existente. Falha de CORS/pixels não ativa esse desvio:
   segue erro/retry, evitando ocultar incompatibilidade da entrega. Retirar esse
   fallback gráfico em 5C, conforme 4.5; não o tratar como destino final.
5. **CORS:** elemento de decode usa `crossOrigin="anonymous"` e
   `referrerPolicy="no-referrer"` antes de atribuir a fonte. O contrato local
   retorna URL validada, temporária, sem usuário/senha; não foi alterado para
   transportar bytes ou credenciais clínicas. Sem prova da implantação, continua
   pendente a verificação 6.4; não há falha de backend diagnosticada nesta entrega.

#### Validação e pendências da Etapa 5A

- **200 testes aprovados em treze arquivos:** os doze da Etapa 5 mais
  `test/viewer-raster.test.mjs`. São quatorze testes adicionais: nove de
  pixels/asset/camada/cena, três do host/renovação, um de invalidação e um da
  recuperação da prévia no hook real com transporte sintético.
- Testes novos cobrem mapeamento/resolução, filtros/alfa, leitura de pixels
  bloqueada, load/decode tardio, retry, frame retido, troca de owner, descarte,
  camada raster atrás das medidas e fora do picking, cache durante câmera,
  host sem ferramenta/TPLO, identidade estável, arraste durante renovação e RAF.
- TypeScript aprovado com `--noEmit --incremental false` e limites de memória
  já usados no projeto; ESLint dos treze arquivos de testes aprovado. A configuração
  atual do ESLint não possui parser TypeScript: não declarar lint de produção
  aprovado, nem alterar a configuração alheia para ocultar essa limitação.
- Revisão final conferiu identidade/cancelamento, gate TPLO exclusivo, ausência
  de trabalho de pixels no pan, caminhos de erro e preservação dos contratos.
  UTF-8, whitespace e ausência de comentários novos nos módulos adicionados
  foram conferidos. Alterações locais anteriores e arquivos não rastreados
  foram preservados, sem reset/clean, commit ou instalação.
- A suíte usa Paper real para geometria e JSDOM/transportes/decode/canvas simulados
  para integração; isso **não valida rasterização real ou CORS do storage**.
  O ambiente não tem o módulo nativo de canvas para os testes Node; não foram
  instaladas dependências nem aberto navegador. Comparação real do renderer,
  M21–M26, fullscreen/DPR e fluidez/dispositivos continuam pendentes pelo usuário.
  Registrar dimensões do preview, objetos, DPR e dispositivo nessa comparação;
  não há ganho de desempenho medido nem equivalência visual presumida.
- Resultados oficiais, schemas, comandos clínicos, BFF e writer preservados.
  Não foi acessado o backend implantado, alterado backend ou feito save remoto.
  Necessidade de ajuste na entrega da imagem será reportada somente com evidência
  conforme 6.4; viewport/`selectedQuads` continuam independentes em 6.2/6.3.
- Etapa 5B não iniciada. A composição gráfica TPLO continua pendente de migração;
  adaptadores, multitoque e histórico permanecem em 6/7/11.

Comando da suíte a partir de `apps/web`, sem baixar dependências:

```powershell
$env:NODE_OPTIONS='--max-old-space-size=768 --max-semi-space-size=8'
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/viewer-camera.test.mjs test/viewer-camera-presentation.test.mjs test/paper-marker-scene.test.mjs test/paper-marker-overlay.test.mjs test/paper-landmarks.test.mjs test/viewer-editor.test.mjs test/tplo-preview.test.mjs test/tplo-fragment.test.mjs test/tplo-viewer-placement.test.mjs test/viewer-gestures.test.mjs test/viewer-zoom.test.mjs test/viewer-context.test.mjs test/viewer-raster.test.mjs
```

### Etapa 5B — Migrar a composição e os gráficos TPLO para a mesma cena

**Estado: implementada e revisada tecnicamente em 28/11/2026; aceite visual,
rasterização real e entrega das imagens pendentes.** Reutiliza a entrega de 5A.

**Entregar:** textura, máscara, fragmento e geometrias TPLO na cena de 5A.

- Substituir a composição de `viewer-tplo-image-layer.tsx`: região retirada da
  origem, clip do fragmento e transformação clínica existente antes da câmera.
  Reutilizar o asset/cache de 5A, incluindo filtros e estados de erro/retry.
- Migrar corte, desenho parcial, pontos/vértices, contornos salvos/ativos,
  rótulos e alça de rotação para camadas retidas da cena. Inventariar todo SVG
  gráfico do viewer e seus produtores; HTML de ações/controles permanece projetado.
- Preservar seleção, prioridades de alvo, pontos fora da imagem quando suportados,
  limite de 500 vértices, locks/permissões e cancelamento. Encaminhar alvos tipados
  aos fluxos clínicos existentes; não reescrever a interação prevista para 6/8.
- Testar recorte na origem e no fragmento, sobreposição, fragmento fora da imagem,
  matriz clínica combinada com giro/reflexão de câmera e precisão das alças.
  Incluir simulação oficial, prévia e indisponível, respostas tardias e mudanças
  de URL. Testes de pixels com renderer real complementam os de geometria.
- Conferir que `tplo-preview.ts`, cálculos/contratos, tabela de consulta,
  `tplo_measurement`, parâmetros clínicos e writer continuam com as mesmas
  responsabilidades. Não produzir resultado oficial local para compensar migração.

**Concluída quando:** imagem e todos os gráficos TPLO usam a mesma cena das medidas,
com composição e hit targets tecnicamente verificados, sem composição DOM/SVG
ativa nesse fluxo. O aceite visual do usuário continua registrado separadamente.

#### Entrega e antes × depois da Etapa 5B

- `PaperRasterLayer` foi estendida dentro do mesmo PaperScope/Project/View.
  `tplo-raster-composition.ts` prepara duas superfícies fora da tela a partir
  do frame já filtrado: origem com `destination-out` e fragmento com
  `destination-in`, ambos com o polígono original e regra `nonzero` do SVG.
  A transformação original → preview só participa do preparo da máscara.
- Os dois Raster usam o mapa preview → matriz original da 5A. O fragmento recebe
  a matriz clínica existente, com os coeficientes de `tploSvgMatrix` na mesma
  ordem, antes da câmera. Não há recorte nos bounds da imagem original após o
  deslocamento; o fragmento pode ultrapassá-los e só a superfície limita o desenho.
- Cache de partes é identificado por frame/contorno. Mudar somente matriz,
  `official/preview` ou câmera conserva as máscaras e os itens Raster. Trocar
  contorno, asset ou filtro refaz as partes necessárias; não lê/decode a imagem
  outra vez para compor cada parte. Cancelamento e URL renovada mantêm owner e
  geração da 5A, sem herdar conteúdo de outra imagem/contexto.
- `TploOverlayData`, `TploEditorDrawing` e `layoutTploOverlay` transportam os
  dados gráficos. O workspace deixou de criar `<TploOverlay>` pelo callback
  genérico `renderOverlay`; `CasePreviewPanel` repassa os dados ao host existente.
  Valores oficiais, rascunho/indisponibilidade, ordem do selecionado, label-only,
  nomes/títulos e flags de visibilidade/lock/ambiguidade são preservados.
- `PaperTploLayer` mantém itens de corte, linha radial, fragmento aberto/fechado,
  pontos, vértices, cursores/guias, contornos de simulação, rótulos e rotação
  clínica. Traços, tracejados, raios e destaque de alças conservam unidades CSS;
  textos usam a fonte e os tokens existentes. O rótulo da rotação usa sua âncora
  de baseline para compensar giro/reflexão sem deslocamento adicional.
- A cena oferece picking TPLO tipado e resolve pais dos itens salvos/rótulos.
  Os adaptadores usam os helpers de interação existentes, mantendo prioridade
  explícita de vértice, offsets, 12/8 CSS px, guards e eventos precisos. O retângulo
  virtual e os helpers puros continuam para 6/8; não houve reescrita desses fluxos.
  A alça de rotação fora da imagem mantém seu tratamento anterior ao gate de borda.
- Falha da composição conserva a radiografia filtrada, informa erro da textura
  e oferece retry. Retry volta a loading; decode tardio usa somente a simulação
  atual. A condição `official/preview` continua distinta do status da textura.
  Indisponibilidade da simulação restaura o raster inteiro, sem substituir dados
  clínicos por resultado local.

| Antes da 5B | Depois da 5B |
| --- | --- |
| Entrar em TPLO retirava o Raster e montava imagem/composição SVG | TPLO usa o mesmo raster/cache e a mesma cena das medidas; não há gate TPLO para imagem DOM |
| Origem removida por máscara SVG e fragmento em `<use>` transformado | Duas partes em cache fora da tela, Raster na cena e matriz clínica anterior à câmera |
| Workspace produzia SVG para objetos salvos; editor desenhava SVG à parte | Dados tipados alimentam camadas Paper retidas para objetos salvos, editor e simulação |
| Picking TPLO só pelos helpers externos | Cena oferece alvos tipados e resolução label → pai, reutilizando as regras clínicas existentes |

#### Adaptações, revisão e validação da Etapa 5B

- A retirada da origem e o clip do fragmento foram adaptados para composição
  Canvas 2D; não se presumiu equivalência entre máscara de luminância SVG e um
  `clipMask` Paper isolado. Regra de preenchimento, geometria e ordem clínica
  foram preservadas. O algoritmo de cache é uma decisão nossa, não um detalhe
  interno confirmado do TPLO da referência. Não há alteração de metodologia.
- A revisão conferiu camadas, cache, prefixos de alvos, estilos, leitura/erro/retry,
  fragmento fora da imagem, 500 vértices, partial/closed, labels e comandos.
  Foram corrigidos o pivô da compensação do texto da rotação e a prioridade de
  loading no retry. Nenhum comentário novo foi adicionado ao código.
- **211 testes aprovados em quatorze arquivos:** os treze da 5A mais
  `test/paper-tplo.test.mjs`. Onze testes adicionais: oito de composição/estado/
  geometria, dois de interação/seleção React e um de âncora sob giro/reflexão.
  Preservadas as regressões de autosave, respostas atrasadas, gestos e TPLO.
- TypeScript com `--noEmit --incremental false` e ESLint dos quatorze testes
  aprovados. A limitação do parser TypeScript do ESLint permanece a registrada
  na 5A; não houve alteração de configuração para contorná-la.
- Testes de pixels usam amostras determinísticas e um modelo controlado de
  Canvas 2D, com `Path.contains` do Paper real para a cobertura `nonzero`.
  Esses testes verificam partição de alfa/cor e matrizes; **não são rasterização
  nativa do navegador nem prova de antialiasing, clipping nas bordas ou fluidez**.
  Verificação com renderer real, dispositivos, fullscreen/DPR e M21–M26 continua
  pendente pelo usuário; o módulo nativo de canvas permanece ausente no Node.
- Não houve instalação, navegador, consulta/escrita clínica remota ou mudança
  em backend/BFF/schemas/writer, cálculos de simulação, consultas de tabela ou
  fonte de resultados oficiais. CORS real continua pendente conforme 6.4, sem
  falha diagnosticada; viewport e `selectedQuads` permanecem em 6.2/6.3.
- Auditoria dos 282 arquivos locais capturados no início: nenhuma remoção;
  dez arquivos previstos alterados e quatro novos módulos/teste, além dos três
  registros locais de baseline/fontes/auditoria em `tmp/viewer-paper-stage5b-20261128/`.
  Manifesto e lockfile permanecem idênticos ao início. UTF-8, whitespace e
  ausência do nome da referência no código-fonte foram conferidos.
- **Registro ao encerrar 5B:** a 5C ainda não havia começado; componentes SVG/imagem permaneciam para
  fallback de indisponibilidade do motor; o escape hatch genérico `renderOverlay`
  continua por compatibilidade, sem produtor TPLO no workspace. A retirada geral
  desses caminhos, estado definitivo sem Canvas e revisão final pertencem a 5C.
  Não declarar essa limpeza entregue nem antecipar adaptadores/gestos de 6/7/8.

Suíte: usar o comando da 5A acrescentando `test/paper-tplo.test.mjs`, com os
mesmos limites de memória, transformação TypeScript e execução serial.

### Etapa 5C — Concluir a unificação e retirar os caminhos gráficos substituídos

**Estado: implementada e revisada tecnicamente em 28/11/2026; aceite visual, renderer nativo e entrega real das imagens/CORS pendentes.**

**Entregar:** cena única como caminho gráfico definitivo, com revisão de regressões.

- Remover gates transitórios, imagem visível DOM, composição TPLO SVG, fallback
  SVG editável e demais desenhos clínicos substituídos. Migrar e retirar a interface
  `renderOverlay` para gráficos, após conferir todos os chamadores; não manter uma
  segunda implementação escondida. Preservar ícones/UI HTML e funções geométricas.
- Unificar resolução de alvos pela cena, sem remover a ponte de coordenadas ainda
  necessária aos adaptadores de 6/8. Preservar raios CSS, label → pai, ordem de
  seleção, ferramentas ocultas/bloqueadas e eventos brutos precisos.
- Consolidar estado acessível de indisponibilidade e recuperação, sem editar
  através de fallback gráfico paralelo. Verificar foco, textos de estado e
  alternativas de controle HTML, sem recriar a interface ou acrescentar atalhos.
- Executar TypeScript, testes relevantes de câmera, cena, gestos/contexto e TPLO,
  lint/UTF-8/whitespace aplicáveis. Verificar um canvas visível/uma cena por
  superfície, montagem sem ferramenta e ausência de listeners/caches órfãos.
- Registrar evidência de renderer para filtros/máscaras, custo de frame e descarte
  com assets e DPR identificados. Repassar M01–M15/M18–M26 para o aceite do usuário,
  distinguindo o que já funciona de gestos ainda previstos nas etapas 7/9.

**Concluída quando:** revisão técnica confirma a retirada dos caminhos substituídos,
o escopo de 4.5 está implementado e as limitações/checagens visuais pendentes estão
explicitadas. Só então retomar a Etapa 6; não declarar aceite visual automaticamente.

#### Entrega e antes × depois da Etapa 5C

| Antes da 5C | Depois da 5C |
| --- | --- |
| Falha de Canvas/import reativava imagem e editor DOM/SVG | Uma cena e um canvas por superfície; status/recuperação acessíveis, sem edição enquanto a cena estiver indisponível |
| `renderOverlay` permitia outro produtor gráfico | Interface removida do viewer e do preview; entradas clínicas tipadas |
| Viewer/hooks tinham picking alternativo dependente do renderer | Cena centraliza alvos, pais e guards; adaptadores continuam usando inversa e retângulo virtual |
| Câmera ainda publicava CSS para o contêiner gráfico antigo | Removidos `imageRef` e a assinatura do renderer DOM; mantidos canal, matriz e RAF |
| Integrações verificavam SVG | Verificam itens, matrizes, visibilidade e textos Paper, distinguindo geometria de rasterização nativa |

**Decisões e adaptações fechadas:**

- Retirados **18 arquivos gráficos substituídos**: overlays salvos de distância,
  ângulo, círculo, TPA e TPLO; desenho TPA em SVG; overlays de edição/colocação,
  fragmento e rotação; camada SVG de imagem TPLO. Inventário de imports e tipos
  confirma ausência de consumidores de produção. Versões anteriores preservadas
  no snapshot local da etapa; nenhum arquivo alheio foi removido.
- A cena continua proprietária dos recursos gráficos e picking. Comandos clínicos,
  rascunhos, permissões, autosave e writer permanecem nos módulos anteriores.
  Funções geométricas puras e a ponte virtual foram preservadas. `navigationHits`,
  `pickContext` e `pickDistance` reutilizam helpers existentes dentro da cena para
  manter tolerâncias; não representam outro renderer nem os adaptadores da Etapa 6.
  Labels continuam resolvendo o pai; raios CSS, prioridade, visibilidade/locks e
  proteção da alça TPLO fora da imagem permanecem. Picking não aplica o inset
  dos comandos aos pixels originais. A consulta TPLO após confirmar um arraste
  aceita a geometria candidata na cena, preservando o hover imediato sem mutar
  o snapshot retido ou voltar ao picking alternativo no viewer.
- Interação exige motor pronto e frame compatível. Renovação de URL com frame
  válido preserva câmera/interação. Falha da primeira imagem oferece retry da
  imagem; falha de composição conserva origem/contorno conforme 5B; falha do motor
  oferece retry próprio. Não há caminho gráfico alternativo.
- Retry do motor recria somente a cena, mantendo identidade da matriz/câmera e
  dados clínicos. Falhas de setup, atualização ou perda de contexto descartam
  recursos/assinaturas; montagem tardia não revive cena antiga. Descarte é
  idempotente; consultas após descarte não devolvem alvos. Gestos interrompidos
  não confirmam geometria ao soltar o ponteiro.
- Status e retry têm textos pt-BR/en e botão alcançável por teclado; radiografia
  mantém nome acessível. Toolbar, formulários e ações continuam HTML; ícones SVG
  de UI foram preservados. Sem novos atalhos, gestos ou comentários no código.

**Validação e limites:**

- **219 testes aprovados em quatorze arquivos**, com o comando da 5B e
  `--experimental-transform-types --test-concurrency=1`. Oito casos adicionais:
  picking/tolerâncias pela cena, consultas após descarte, perda de contexto no
  arraste, erro de frame, primeira imagem indisponível, ciclos de owners e falha
  parcial de setup com recuperação e picking TPLO pós-commit. Câmera, precisão,
  famílias clínicas, zoom, gestos/contexto e composição TPLO continuam cobertos.
  A execução oficial é serial. A espera de prontidão do harness verifica estado
  com prazo de 5 s, sem atraso fixo; uma execução intermediária em paralelo
  excedeu o prazo anterior de 1 s durante a montagem, sem falha de asserção clínica.
- **Quatro cenários migrados e aprovados em `calibration-workspace.test.mjs`**:
  edição em pixels originais/espelhamento; gráficos passivos tipados com navegação
  e fullscreen; orientação/estilo dos rótulos; locale inglês na lista/cena.
  Retirado o import do SVG apagado. Esse arquivo amplo ainda tem cenários
  históricos com seletores SVG e contratos anteriores de UI; **não é anunciado
  integralmente aprovado nem incluído nos 219**. Uma execução diagnóstica com
  fontes do snapshot anterior reproduziu falhas de setup do harness por
  `window.requestAnimationFrame` ausente e foi interrompida. Sua migração integral
  permanece pendência de testes do frontend, separada do backend/aceite visual;
  não reformular produto para atender expectativas antigas.
- TypeScript `--noEmit --incremental false` e ESLint dos seis arquivos de
  teste/helper alterados aprovados. A configuração atual de ESLint não cobre o
  parsing TypeScript de produção; os tipos foram verificados pelo compilador.
  UTF-8/whitespace, paridade de traduções, imports, ausência de `renderOverlay`
  em produção e preservação da árvore local conferidos nas evidências da etapa.
  Auditoria por SHA-256 dos 1388 arquivos existentes antes da etapa: 1350
  inalterados, 20 modificações previstas e 18 retiradas autorizadas, com fontes
  preservadas no snapshot. Nenhuma alteração inesperada, inclusive em arquivos
  não rastreados; manifests/lockfile, schemas, BFF e writer mantêm os hashes iniciais.
- Integrações usam geometria Paper real headless com imagem/contexto Canvas
  controlados, sem rede. Verificam canvas único, foco do retry, cancelamento,
  StrictMode, troca de owner e descarte. Pixels de 5A/5B usam modelos locais
  determinísticos; não são renderer nativo nem prova de antialiasing/CORS.
- Perfil em `tmp/viewer-paper-stage5c-20261128/headless-profile.json`: Node 24.18.0,
  Paper 0.17.0, matriz 4000×2000, superfície 1000×700, 100 linhas e 872 itens;
  100 frames de aquecimento, 1000 amostras de pan. Zero atualizações de geometria,
  mesmas identidades dos itens, zero projetos/callbacks restantes após descarte.
  Mediana/p95 constam no artefato: **custo de cena headless**, sem asset raster ou
  DPR nativo. Não representa FPS ou ganho de desempenho do navegador.
- Pendentes no renderer real: filtros/máscaras/clipping com imagem local
  determinística, antialiasing, custo de frame/memória com prévias reais e DPR 1/2,
  resize/fullscreen e descarte em dispositivos. Repassar **M01–M15/M18–M26** ao
  usuário; os gestos ainda previstos nas etapas 7/9 não são anunciados prontos.
  Nenhum navegador foi usado nem aceite visual atribuído ao usuário.
- **Backend:** nenhuma nova alteração comprovadamente necessária. Pixels/CORS
  reais continuam sem diagnóstico (6.4); se readback falhar, repassar evidência
  e pedir ajuste no serviço/storage/CDN, incluindo redirects/renovação. Não criar
  proxy/endpoint ou alterar credenciais por suposição. Viewport/roundtrip (6.2)
  e `selectedQuads` (6.3) continuam pendentes independentes. Resultados oficiais,
  schemas, BFF, writer, tabelas e dependências não mudaram nesta entrega.

Evidências e snapshots: `tmp/viewer-paper-stage5c-20261128/`. Próxima implementação,
**somente quando solicitada: Etapa 6**. Etapas 6–12 não foram iniciadas. Conclusão
técnica de 5C não encerra as verificações nativas, visuais e de backend acima.

### Etapa 6 — Conectar as ferramentas ao controlador comum

**Pré-requisito da revisão arquitetural:** etapas 5A–5C tecnicamente concluídas;
usar os alvos tipados e as camadas da cena unificada, preservando seus contratos.

**Estado: implementada e revisada tecnicamente em 28/11/2026; aceite visual/dispositivos permanece com o usuário.**

**Entregar:** adaptadores de Calibração, Distância, Ângulo, Círculo e TPA.

- Conservar os módulos de geometria e seus canais de rascunho; centralizar a decisão
  de quem recebe o gesto, não recriar as ferramentas.
- Reproduzir R11/R12: ponta move ponto, corpo move a geometria correspondente,
  deslocamento inicial é preservado e câmera não recebe o mesmo arraste.
- Preservar eventos precisos de edição: `Hammer.center` arredonda CSS pixels e
  não deve substituir a posição subpixel das pontas. O limiar do pan da câmera
  também não se torna o limiar universal de todas as alças.
- Integrar precisão por clique sem arraste onde a referência fornece esse comportamento.
  Registrar por família raios normais/ampliados; não usar os valores da LBL no TPA.
- No CIRCLE, preservar centro/borda; no TPA, preservar quatro pontos e método;
  na Distância, preservar quadrante e identidade da linha; em Ângulo, preservar vértice.
- Tratar seleção de outra ferramenta, objetos ocultos/bloqueados, exclusão pendente,
  sobreposição de alças e criação parcial conforme os gates existentes.
- Consolidar posição final exata e conectar pointer/viewport activity ao autosave.
  Uma confirmação de rede anterior não pode redefinir câmera, seleção ou gesto atual.

**Concluída quando:** as cinco famílias funcionam pela infraestrutura comum sem
recalcular resultados oficiais ou perder o rascunho durante uma gravação própria.

#### Entrega e antes × depois da Etapa 6

| Antes | Depois |
| --- | --- |
| Distância tinha política própria de movimento fino; Ângulo/Círculo/TPA só confirmavam deslocamento final de pelo menos 4 px | `ViewerToolGesture` distingue clique de movimento bruto e consolida o ponto exato do release nas cinco famílias |
| Precisão por clique estava limitada às alças de Calibração/Distância | Alças equivalentes de Ângulo, Círculo e TPA alternam precisão na mesma cena; corpo/contorno não viram controles de precisão |
| Offset e geometria de cada família já existiam em helpers próprios | Adaptadores reutilizam esses helpers e o ponto inicial, mantendo offset, limites e invariantes clínicos |
| Precisão das novas famílias não tinha identidade por alvo/sessão | Chave gráfica identifica família/alvo/sessão e permissão/modo; trocar alvo ou sair da edição limpa precisão, sem remontar a cena |

**Decisões fechadas e fidelidade:**

- O controlador comum recebe posições brutas subpixel, guarda se houve movimento
  durante a sessão e oferece prévia/finalização únicas. Os adaptadores fornecem
  a operação geométrica existente, validade e ação de precisão. Não introduz
  listeners, captura, reconhecedores, writer, estado de câmera ou agendador novos.
  A arbitragem de dono permanece no controlador contextual ligado ao Manager;
  somente o ramo clínico proprietário recebe a edição. Não usar `Hammer.center`
  arredondado nem o limiar Pan de 5 px para deslocar alças.
- Geometria existente confirma qualquer movimento real válido; clique parado
  não confirma uma alteração clínica. Ir e voltar ao ponto inicial conta como
  arraste, sem alternar precisão indevidamente. O ponto final é calculado no
  release, mesmo que o último frame de prévia ainda não tenha executado.
  Mantidos os gates anteriores de criação de Distância (4 px), validade de
  Calibração e colocação parcial. TPLO e seus limiares não foram migrados nesta
  etapa; sua adaptação permanece na 8. Atalhos/setas permanecem para a etapa 9.
- Referência conferida pontualmente, sem novo estudo integral: `Ci` em
  aproximadamente 721.400–723.800 usa `hasDragged`, `event.delta` e raios padrão
  20/100; `MeasuringLine` em aproximadamente 943.000–944.500 move corpo selecionado
  sem disputar uma alça. A chamada LBL em aproximadamente 868.161 define 12/30
  explicitamente; esses valores não foram trazidos ao TPA. Não ativar remoção por
  delta grande de R20 nem supor novo lock clínico sem contrato.

| Família/controle | Normal → precisão (CSS px) | Operação preservada |
| --- | --- | --- |
| Calibração de linha | 20 → 100 nas duas pontas | Move ponta ou linha inteira; continua referência de escala |
| Calibração circular | 20 → 100 nas pontas do diâmetro | Conserva o modelo de calibração circular existente |
| Distância | 20 → 100 nas duas pontas | Move ponta/corpo, conserva ID e canal de quadrantes no comando existente |
| Ângulo | 20 → 100 nas três alças; vértice mantém ponto visual de 3 px quando não focado | Ponta/vértice move só o ponto; corpo move os três |
| Círculo clínico | 20 → 100 no centro e na borda; contorno conserva tolerância de 8 px | Centro/corpo translada centro e borda; alça da borda preserva offset; contorno usa ajuste radial |
| TPA | 20 → 100 nos quatro pontos; corpo conserva tolerância de 8 px | Move ponto ou somente o par do segmento; outro eixo e método permanecem no canal existente |

- As três últimas famílias adaptam a política comum de `Ci` aos modelos locais;
  não se afirma que nossa geometria de três pontos/centro-borda/quatro pontos é
  idêntica ao modelo interno da referência. Os módulos geométricos e os desenhos
  salvos não mudaram de metodologia. O vértice pequeno do Ângulo, números do TPA,
  estilos e demais affordances visuais anteriores foram mantidos.
- Picking da cena distingue alça circular de contorno; isso evita alternar
  precisão ao clicar no perímetro e conserva offset ao pegar a borda ampliada.
  Alças sobrepostas escolhem o ponto elegível mais próximo; TPA mantém preferência
  do ponto selecionado em empate. Não herdar precisão ao trocar editor/sessão,
  permissão ou ferramenta. Bloqueios, ocultação e criação parcial continuam pelos
  gates anteriores; não há editor paralelo.
- Pointer/viewport activity continuam ligados ao autosave comum: a sessão é
  encerrada antes de publicar o commit, e prévias pendentes são canceladas no fim
  ou cancelamento. Sessão estável não depende da revisão avançada por um ACK de
  gravação própria. Troca real de alvo/contexto/permissão invalida a captura.
  Não foram alterados hooks de rascunho/autosave, schemas, BFF, writer ou resultados
  oficiais; não houve chamada clínica remota, instalação ou comentário novo.

**Validação escolhida para esta etapa, sem duplicar suítes:**

- **90 testes selecionados aprovados em seis arquivos**: 89 na execução serial
  de `paper-marker-overlay`, `paper-marker-scene`, `paper-landmarks`, `viewer-editor`,
  `viewer-context` e `viewer-camera-presentation`; mais um caso de sobreposição
  acrescentado depois e executado isoladamente. Não somar execuções de diagnóstico
  nem repetir a suíte geral de 219 como se fosse cobertura nova.
- **Oito casos novos**, todos no harness de integração existente: uma tabela de
  cinco famílias verifica clique/precisão, offset fora do centro, arraste de alça
  e corpo abaixo de 1 px, posição diferente no último move e no release,
  espelhamento com zoom, câmera intacta e bloqueio/perda de precisão; um caso
  diferencia centro e contorno do Círculo; um testa ACK próprio durante arraste e
  cancelamento por outro alvo; um testa prioridade de alças sobrepostas e sessão
  substituída em Ângulo/Círculo/TPA. Não foram criados testes que apenas espelham
  a implementação do novo controlador.
- Reutilizada a cobertura existente de precisão de Calibração, offsets, seleção,
  cancelamento por multitoque/blur/resize/troca de owner, câmera/matriz/inversa,
  locks/ocultação, desenho parcial do TPA e writer com resposta atrasada. O teste
  existente do writer confirma que o ACK não apaga pontos mais novos nem o método;
  a integração nova cobre a lacuna diferente de o gesto/câmera continuar vivo.
- TypeScript `--noEmit --incremental false`, ESLint do teste alterado e verificações
  UTF-8/whitespace/imports/comentários/preservação aprovados. O compilador verifica
  produção; a limitação de parsing TypeScript do ESLint permanece a já registrada.
  Os testes usam geometria Paper real headless e Canvas/assets controlados, sem
  rede; não equivalem a aceite visual ou validação nativa de renderer/DPR.
- Evidências e snapshot anterior: `tmp/viewer-stage6-20261128/`. Revisão dos diffs
  confirmou escopo nos adaptadores/política comum, precisão da cena e documentação.
  Mantidos arquivos não rastreados e demais alterações locais. Não aproveitar
  esta etapa para migrar a suíte histórica ampla de calibração.

**Backend e pendências:** nenhuma alteração nova comprovadamente necessária.
Resultados oficiais continuam exclusivamente no backend. Viewport/roundtrip (6.2),
`selectedQuads` (6.3) e entrega real de pixels/CORS (6.4) mantêm as pendências
anteriores; não criar endpoint/proxy, relaxar recibo ou substituir cálculo por
prévia local. Renderer nativo, DPR, visual/dispositivos e migração restante da
suíte histórica de calibração continuam explicitamente pendentes. O usuário faz
o aceite visual. **Etapa 7 não iniciada; aguardar pedido para implementá-la.**

Comando de regressão, a partir de `apps/web` (o caso adicional já integra o
arquivo; uma próxima execução completa desses seis arquivos terá 90 casos):

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/paper-marker-overlay.test.mjs test/paper-marker-scene.test.mjs test/paper-landmarks.test.mjs test/viewer-editor.test.mjs test/viewer-context.test.mjs test/viewer-camera-presentation.test.mjs
```

### Etapa 7 — Pinça, pan e rotação visual com múltiplos ponteiros

**Estado: implementada e revisada tecnicamente em 28/11/2026; aceite visual/dispositivos permanece com o usuário.**

**Entregar:** combinação de gestos de dois dedos de R02/R08/R15.

- Partir da câmera capturada no início do gesto; aplicar escala e rotação relativas,
  com compensação pelo centro da pinça e composição coerente do pan.
- Tratar transições um → dois → um ponteiros sem saltos, pontos criados ao soltar
  ou retomada indevida de arraste clínico.
- No evento de término, `pointers` ainda inclui ponteiros encerrados. Usar
  `isFinal`, `changedPointers` e o tipo do evento antes de decidir continuar o gesto.
- Bloquear conflitos com alças/precisão e reservar três dedos ao fluxo de R03/R19.
- Implementar rotação da câmera com caminho claro para restaurar enquadramento.
  O caso especial de cunha não autoriza rotacionar nosso fragmento TPLO por pinça.
- Verificar mouse, toque e caneta separadamente; filtros de Android têm evidência
  específica e devem ser testados no dispositivo pelo usuário.

**Concluída quando:** pinça/pan/rotação podem coexistir conforme a referência,
sem alterar uma geometria clínica quando o gesto pertence à câmera.

#### Entrega e antes × depois da Etapa 7

| Antes | Depois |
| --- | --- |
| Hammer reconhecia dois ponteiros e cancelava a prévia clínica, sem transformar a câmera | `ViewerMultitouchController` captura gates e compõe pan/pinça/rotação em uma sessão, usando a câmera existente |
| A câmera tinha comandos separados de pan/zoom/giro | Comando atômico `gesture` aplica escala, rotação e compensação do centro, sem concatenar deltas concorrentes |
| Multitoque era apenas reservado até todos soltarem | Dois ponteiros navegam quando os gates permitem; três/quatro continuam reservados, sem histórico/ação clínica |
| Retirada de um dedo somente bloqueava a edição | A câmera consolida a última pose; o dedo remanescente não edita nem navega. Nova dupla na mesma sequência recebe nova base, sem salto |
| Fit já restaurava a câmera, mas não havia sessão multitoque para interromper | Fit cancela a sessão antes de centrar/zerar giro; zoom explícito também assume o controle e impede retomada por movimento antigo |

**Decisões fechadas e evidência:**

- Reutilizados Manager/configuração, normalização de contagens, Pointer preciso,
  câmera/store, matriz/inversa, `ViewerCameraPresentation` e RAF existentes.
  O novo controlador não instala listeners nem agenda frames; emite um comando
  visual por amostra útil. A cena recebe a mesma câmera de raster, medidas e TPLO.
  Não serializa objetos Paper, não altera pontos ou dispara writer clínico.
- Gates são capturados no primeiro input aceito; não recalcular o alvo pelo
  centro móvel entre os dedos. Ao entrar em dois ponteiros, cancelar somente
  a prévia clínica, capturar a câmera atual e a inversa do centro inicial da
  dupla. Isso preserva eventual pan anterior de um dedo, em vez de voltar à
  `initialCamera` capturada antes dele. Não há rotação clínica do fragmento.
- Conferência pontual do index: `pinchstart` captura zoom e retorna; o clamp usa
  os limites de zoom já registrados. `rotatestart` captura o ângulo e não aplica
  um giro inicial; o caso especial de cunha continua excluído. `panstart`, ausência
  de âncora ou mudança da contagem rebaseiam o centro; `panend` não aplica delta.
  Trechos consultados: aproximadamente 2.524.370–2.525.100 e 2.526.223–2.527.350.
- Os eventos `*start` somente habilitam/capturam sua base. A próxima amostra
  aplica o estado combinado; não usar o ângulo bruto inicial do Hammer como
  rotação absoluta nem multiplicar repetidamente pela escala de cada handler.
  A rotação acumula diferenças angulares com passagem coerente por −180°/180°.
  Reentrada de uma dupla também aceita `*move` para rebase quando Pan ainda
  estava reconhecido, sem transformar esse primeiro evento em deslocamento.
- **Adaptação algébrica prevista em 4.1:** captura `a=M0⁻¹(g0)` e calcula
  `C1=a−(1/s1) F R(−θ1)(g1−v)`. Escala e giro são relativos à base capturada;
  pan usa somente o deslocamento posterior à âncora reconhecida, preservando o
  rebase de R02/Etapa 5. Se pan é bloqueado, `g1=g0`: pinça/giro não introduzem
  translação disfarçada por mover o centro entre os dedos. Esse modelo unificado
  não é transcrição dos handlers incrementais do index; resposta visual continua
  para comparação pelo usuário. Clamp da pinça preserva `referenceScale` e os
  limites da câmera; wheel/botões mantêm suas regras próprias de arredondamento.

| Alvo inicial, sem mão explícita | Pan | Pinça | Rotação visual |
| --- | --- | --- | --- |
| Fundo desktop/iOS, com gates de superfície liberados | Sim | Sim | Sim |
| Fundo Android com seleção | Não | Sim | Sim |
| Corpo da ferramenta selecionada | Não | Não | Sim |
| Alça normal/rotação clínica sob o primeiro toque em desktop/iOS | Não | Não | Não |
| Alça normal sob o primeiro toque em Android | Não | Sim | Sim |
| Controle local de precisão ampliado | Não | Não | Não |
| Superfície bloqueada/renderer indisponível | Não | Não | Não |
| Três/quatro ponteiros na sequência | Não | Não | Não |

- A mão explícita continua override de câmera, sem conceder escrita clínica.
  O mapeamento de alça/precisão usa os alvos da cena; ampliado é tratado como
  precisão local para evitar conflito com sua edição. Não confundir esse gate
  com afirmar identidade entre nossos tipos e as classes privadas da referência.
  Alças já colocadas durante criação parcial de Ângulo/Círculo/TPA participam do
  mesmo gate; o fundo pode navegar preservando todos os pontos parciais.
- Término usa `activePointers`, fase, `changedPointers` e `isFinal` normalizados;
  não tratar `pointers.length===2` no release como dois dedos ainda ativos.
  Ignorar delta/centro final com dedo encerrado evita salto. Dois → um consolida
  e bloqueia edição até todos levantarem. Nova dupla captura outra base; após
  três/quatro dedos, a sequência inteira continua reservada até novo início.
- Blur/hidden/cancel, contexto, owner, seleção/permissão, resize/fullscreen e
  desmontagem encerram o gesto. A chave da navegação multitoque não inclui sua
  própria escala/rotação por frame nem revisão de ACK da mesma sessão. Fit e
  zoom explícito cancelam a sessão antes de agir; movimentos antigos não podem
  sobrescrever a câmera. A atividade existente do ponteiro permanece ativa
  até o fim da sequência: mantém ações flutuantes recolhidas e protege os guards
  do autosave, sem marcar uma transformação visual como alteração clínica.
  Não foram adicionados dial, atalhos ou histórico.

**Validação focada e limites:**

- **133 testes selecionados aprovados em seis arquivos:** `viewer-gestures`,
  `viewer-camera`, `viewer-camera-presentation`, `viewer-context`, `viewer-zoom`
  e `paper-marker-overlay`. Após a conferência final dos eventos de início/rebase,
  repetidos os oito casos específicos da Etapa 7. Após ligar atividade ao fim
  da sequência, verificadas dez regressões diretamente afetadas de edição precisa
  e reserva multitoque. Essas repetições não são somadas à contagem; não repetir
  suítes de raster/máscaras/BFF intactos.
- **Oito casos novos no harness existente:** quatro do controlador verificam
  composição sob reflexão/giro, âncora, ausência de pan duplicado, clamp, gates
  independentes, término com dois ponteiros declarados/um ativo, reentrada,
  wrap angular, três/quatro/cancelamento/descarte; quatro integrações com Hammer
  real verificam cena única/Fit/atividade das ações, TPA parcial, matriz de gates
  desktop/Android e
  interrupções por três/quatro/blur/resize/zoom em touch e pen. Mouse e edição
  precisa continuam cobertos pelos casos existentes, sem outro caminho sintético.
- TypeScript `--noEmit --incremental false`, ESLint dos dois arquivos de teste,
  UTF-8/whitespace, ausência de comentários novos e auditoria de preservação
  aprovados. Auditoria SHA-256 de 1399 arquivos existentes: 1391 inalterados,
  oito modificações previstas, um novo controlador e nenhuma remoção/alteração
  inesperada. Arquivos não rastreados e trabalho local alheio preservados.
  Nenhuma dependência instalada, browser aberto ou chamada clínica remota.
  Fontes e evidências: `tmp/viewer-stage7-20261128/`.
- Testes usam Paper headless, Canvas/assets controlados e eventos locais reais
  do Manager; não comprovam precisão do sensor, fluidez/DPR ou comportamento de
  browser/dispositivo físico. O aceite de **M07/M08**, conflito com alças/precisão,
  transições de dedos, Fit e filtros de Android continua com o usuário. Sem
  declaração de equivalência visual integral ou de gestos TPLO da Etapa 8 prontos.
- Resultados oficiais, fórmulas clínicas, métodos, schemas, BFF, rascunhos/autosave,
  writer e composição TPLO permanecem inalterados. **Nenhuma necessidade nova
  comprovada de backend.** Continuam viewport/roundtrip (6.2), `selectedQuads`
  (6.3), entrega real de pixels/CORS (6.4), renderer nativo/DPR/visual e migração
  restante da suíte histórica de calibração. Não criar endpoint/proxy nem tratar
  uma transformação visual como rotação clínica ou resultado oficial.

Próxima implementação, **somente quando solicitada: Etapa 8**. Etapas 8–12 não
foram iniciadas. A validação visual permanece com o usuário.

Comando de regressão, a partir de `apps/web`:

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 test/viewer-gestures.test.mjs test/viewer-camera.test.mjs test/viewer-camera-presentation.test.mjs test/viewer-context.test.mjs test/viewer-zoom.test.mjs test/paper-marker-overlay.test.mjs
```

### Etapa 8 — Adaptar os fluxos de TPLO à navegação comum

**Estado: implementada e revisada tecnicamente em 28/11/2026; aceite visual/dispositivos permanece com o usuário.**

**Entregar:** navegação coerente durante posicionamento de corte, desenho de
fragmento, ajuste de vértices e rotação clínica já implementados.

- Adaptar coordenadas, picking, prévia de textura, máscaras, contornos e ações
  flutuantes à matriz comum, inclusive durante rotação visual da imagem.
- Manter distinção entre centro/borda do corte, vértices e alça de rotação clínica.
- Navegar durante desenho parcial não acrescenta vértice nem conclui um corte;
  cancelamento de navegação não descarta o fragmento já delineado.
- Manter confirmação, permissões, revisão e writer de TPLO existentes.
  Esta etapa não substitui os cálculos de simulação nem introduz LBL/cunha.
- A migração gráfica integral já deve estar concluída em 5B/5C. Esta etapa conecta
  e revisa a navegação dos fluxos TPLO nessa cena, sem recriar um renderer SVG,
  outra textura ou outra câmera. Aproveitar os alvos tipados existentes.

**Concluída quando:** os fluxos de planejamento existentes continuam corretos
sob a nova navegação, sem misturar rotação de câmera e de fragmento.

#### Entrega e antes × depois da Etapa 8

| Antes | Depois |
| --- | --- |
| Centro TPLO já colocado não participava do gate de alças durante a colocação da borda | A cena reconhece o centro visível como controle, preservando o raio de hit de 12 CSS px e os gates por plataforma |
| Interior/contorno do fragmento era classificado como alça para navegação multitoque | `fragment` recebe o gate de corpo selecionado; centro, borda e vértice continuam controles distintos |
| Pontos da origem sem edição ainda podiam ser tratados como controles ativos | O gate respeita `originEditable`; a alça de rotação clínica continua independente |
| Alça de rotação desabilitada/invisível ainda mantinha uma região de bloqueio | Pan contextual e multitoque só reconhecem a alça quando ativa, habilitada e editável, como no desenho |
| Matriz comum existia, mas faltava verificar os fluxos TPLO após giro visual | Posicionamento/contorno/edição/rotação clínica e composição/ações verificados com câmera girada, zoom e reflexão, sem renderer novo |

**Implementação, decisões e adaptações fechadas:**

- Reutilizados integralmente câmera/store, Manager, inversa, retângulo virtual,
  cena/canvas, camadas e processamento/cache da composição de 5A–5C/7. Mudanças
  executáveis limitadas aos gates em `case-image-viewer.tsx` e à identificação do
  centro parcialmente colocado em `PaperMarkerScene.hasPlacementControl`.
  Nenhum novo renderer, listener, RAF, comando clínico ou caminho de persistência.
- O centro parcial é resolvido pelo item Paper visível `active-tplo:center`.
  Seu ponto desenhado de 4 px recebe tolerância adicional de 8 px, mantendo o
  hit de 12 px já usado nos controles TPLO. Escala vem da câmera; superfície
  suspensa não produz hit. Não aplicar raios 20/100 ou tipos LBL/cunha ao TPLO.
- Centro/borda/vértice habilitados conservam o gate de alça de 4.2/7; fragmento
  e corpo selecionado recusam pan/pinça, mas permitem rotação visual quando os
  demais gates liberam. Fundo continua navegável, inclusive durante desenho
  parcial, sem criar vértice ou concluir corte. No Android, alça normal continua
  com seu gate específico; não anunciar compatibilidade física sem o usuário.
- `originEditable` e `rotation.enabled` são permissões distintas. Comparação
  simulada não autoriza deslocar a origem. Alça de rotação clínica habilitada
  conserva tratamento anterior ao gate da imagem, inclusive fora de `W,H`;
  desabilitada ou em leitura não pode bloquear uma região em que não é desenhada.
- Origem, raio, vértices e rotação clínica usam os helpers existentes em pixels
  originais; a câmera desfaz giro/reflexão antes de entregar o evento preciso.
  Pega fora do centro preserva offset. Centro move centro/borda; borda altera só
  a borda; corpo move o conjunto; fragmento move só seu polígono; vértice explícito
  move somente aquele ponto, preservando prioridade sobre corte sobreposto.
- **Limites preservados:** 500 vértices, bounds da origem, raios/tolerâncias TPLO,
  confirmação existente de arraste clínico de 4 px, colocação por release e
  confirmação explícita das ações. Não generalizar a mudança de limiar/precisão
  das cinco famílias da Etapa 6 para a ferramenta cirúrgica sem evidência própria.
  Os novos testes de arraste usam deslocamento acima desse gate e conferem
  coordenadas fracionárias/offset; não afirmam confirmação de todo ajuste
  subpixel TPLO. Setas/novos controles permanecem na Etapa 9.
- Simulação continua recebendo matriz/resultados do canal existente. Matriz
  clínica atua antes da câmera; contorno/fragmento transformado pode ultrapassar
  a imagem e não é realimentado na origem. Filtros permanecem somente nos pixels;
  máscara/cache não são refeitos por navegar. Ações HTML usam os pontos projetados,
  folga de tela e limites do viewport; mantêm-se recolhidas durante a sequência.
- Segundo ponteiro, cancelamento, troca de contexto/geração e permissões mantêm
  os guards anteriores. Navegar não chama `onPlacePoint`, `onFragmentPoint`,
  `onGeometryChange` ou confirmação de rotação clínica. Entrar outro ponteiro
  durante rotação clínica descarta sua prévia, sem confirmar o ângulo transitório
  nem descartar contorno previamente delineado.

**Validação focada e revisão:**

- **125 testes selecionados aprovados em quatro arquivos:** `paper-marker-overlay`,
  `paper-tplo`, `tplo-viewer-placement` e `tplo-fragment`, em execução serial.
  Filtro excluiu `stage 10:`/`review 10:` do plano específico de parâmetros/tabelas
  TPLO, que não são a Etapa 10 deste plano de navegação. Não executar novamente
  esses fluxos intactos como se fossem cobertura nova da Etapa 8.
- **Seis casos novos no harness existente**, com tabelas: colocação de centro/borda
  e contorno parcial em câmera girada/refletida, incluindo cancelamento e primeiro
  clique válido depois da navegação; gate do centro parcial; corpo do fragmento,
  origem sem edição e rotação desabilitada; edição de centro/borda/corpo/fragmento/
  vértice sob câmera girada e refletida; sinal da rotação clínica e alça fora da
  imagem mas dentro do viewport, com cancelamento pelo segundo ponteiro; textura,
  contornos fora de bounds, origem `official/preview`, retenção de itens e ações
  HTML projetadas. Capturas e comandos usam coordenadas fracionárias reais do
  helper de eventos; não substituem a câmera por um bounding box artificial.
- Duas falhas de gates reproduzidas antes das primeiras correções; o bloqueio
  invisível da rotação desabilitada foi reproduzido adicionalmente. Após a revisão
  de cobertura, executados novamente somente os dois casos ampliados de edição
  e rotação clínica; ambos aprovados, sem somar execuções repetidas ao total.
- Reutilizados testes existentes de máscara/filtros em modelo de pixels, ordem de
  matriz, cache, seleção oculta/bloqueada, vértices sobrepostos, limite de 500,
  cancelamento/geração/leitura, rotação numérica, guards de workspace e plano
  confirmado intacto. Não criados testes espelhando os algoritmos de simulação,
  geometria ou writer que não foram alterados.
- TypeScript `--noEmit --incremental false`, ESLint do único teste alterado,
  UTF-8/whitespace, imports/comentários e auditoria de preservação aprovados.
  Fontes/snapshot e evidências locais: `tmp/viewer-stage8-20261128/`. Sem
  instalação, browser ou chamada clínica remota; o harness TPLO conserva o guard
  de rede. Não houve comentário novo no código.
  Auditoria SHA-256 de 1411 arquivos existentes: 1406 inalterados e cinco
  modificações previstas, sem fonte nova, remoção ou alteração inesperada.
  Trabalho local alheio, inclusive arquivos não rastreados, preservado.
- A camada usa geometria Paper real headless e Canvas/assets controlados;
  rasterização nativa, antialiasing, custo de frame/DPR e dispositivos permanecem
  pendentes. Repassar M07/M08 e os cenários TPLO de M18–M26 ao usuário, sem declarar
  aceite visual ou entrega real/CORS concluídos. Este fechamento é técnico.

**Backend e limites de escopo:** nenhuma alteração nova comprovadamente necessária.
Resultados oficiais, simulação/metodologia, tabelas, `originEditable`, revisão,
permissões, schemas, BFF, writer e hooks de rascunho/confirmação permanecem nos
contratos existentes. Viewport/roundtrip (6.2), `selectedQuads` (6.3) e entrega real
de pixels/CORS (6.4) continuam pendentes independentes. Não criar endpoint/proxy,
relaxar validação ou produzir resultado oficial no frontend. A migração restante
da suíte histórica ampla de calibração também permanece separada desta entrega.

Próxima implementação, **somente quando solicitada: Etapa 9**. Etapas 9–12 não
foram iniciadas; a validação visual permanece com o usuário.

Comando de regressão, a partir de `apps/web`:

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-transform-types --test --test-concurrency=1 --test-name-pattern='^(?!stage 10:|review 10:)' test/paper-marker-overlay.test.mjs test/paper-tplo.test.mjs test/tplo-viewer-placement.test.mjs test/tplo-fragment.test.mjs
```

### Etapa 9 — Consolidar controles visíveis e atalhos

**Entregar:** interface coerente com a navegação contextual já funcional.

- Reavaliar a mão como controle opcional/override, conforme a equivalência definida
  na etapa 0; ela deixa de ser uma etapa obrigatória para pan pelo fundo.
- Integrar dial/controle de rotação visual, zoom contínuo e restaurar enquadramento
  na interface existente, com tokens, foco e rótulos pt-BR/en.
- Integrar setas e vírgula/ponto de R16 respeitando o alvo: câmera ou ferramenta.
  Não capturar edição de texto, controles numéricos, menus ou navegação de foco.
- Conservar alternativas por botão e teclado para quem não usa gestos.
- Garantir que soltar tecla/botão fora da superfície encerre a operação; tooltips,
  atalhos e foco não acionam gestos por propagação.

**Concluída quando:** controles usam o mesmo controlador, não mantêm uma câmera
paralela e a navegação contextual é compreensível sem instruções de implementação.

**Entrega e revisão de 28/11/2026 — Etapa 9**

Implementada tecnicamente. Aceite visual/dispositivos permanece com o usuário.
A Etapa 10 não foi iniciada.

| Antes | Depois / rastreabilidade |
| --- | --- |
| Zoom contínuo/fit já compartilhavam a câmera; faltava controle de giro visual | Dial circular na barra existente, com orientação absoluta pelo ponteiro: 0° no topo e 90° à direita, como `lIe/oIe` (R17). A apresentação existente atualiza seu indicador e valor acessível no mesmo frame da cena. Sem câmera, store ou loop adicional. |
| A mão era apresentada como modo permanente, inclusive na leitura | Botão alterna o override explícito; `aria-pressed` distingue o override da leitura contextual. Pan pelo fundo continua disponível no modo Marcar. A mão permite navegar sobre seleção/criação, sem conceder escrita clínica. 4.2/R09. |
| Não havia setas de câmera; nudges no quadro usavam 1/10 pixels originais e apenas desfaziam reflexão horizontal | R16 usa 5 pixels de tela por keydown/repeat. O vetor da ferramenta passa pela parte linear da inversa comum, incluindo escala, giro e reflexão. Na câmera, a seta desloca o centro no sentido indicado e a imagem no sentido oposto, reproduzindo `wZ.j`; alvo sem permissão não vira pan. |
| Vírgula/ponto não estavam ligados | `,`/`<` e `.`/`>` aplicam −1°/+1°. Câmera usa `round(rotation + passo)`, como `wZ.M`. Somente a rotação clínica TPLO explicitamente ativa/habilitada recebe o comando clínico; dial sempre é visual. Demais tipos recebem giro visual, sem inventar rotação de sua geometria. |
| Calibração/LINE/Ângulo/Círculo/TPA podiam confirmar cada keydown | Prévia local acumula a sequência; soltar a última seta, inclusive fora da superfície, confirma uma vez pelo callback clínico já existente. TPLO conserva seu preview/commit; sua liberação também passa pelo listener existente da janela. Câmera consolida no fim. |
| Alguns handlers clínicos podiam receber eventos de descendentes/atalhos do sistema | Campos de texto/número, contenteditable, menus/diálogos e controles semânticos ficam protegidos. Composição, Ctrl/Cmd e navegação por Tab não acionam os novos comandos; zoom também preserva atalhos com modificadores. Botões/dial ficam fora da superfície de gestos. |
| Interrupções explícitas ainda não abrangiam o novo controle | Fit, zoom e nova entrada de gesto encerram o dial; release fora, cancelamento, blur/hidden, desabilitação, troca de imagem e desmontagem removem sua operação. Callbacks do dial antigo não atuam na apresentação nova. Escape, foco, câmera ou troca de contexto descartam prévias clínicas; repeat antigo não as revive. |

**Decisões fechadas e adaptações necessárias**

- Evidência delimitada, sem novo estudo integral: `Rb=5`, `L9=1` no index
  (~280.017); `wZ` ~2.516.000–2.523.250 e `oIe/lIe`
  ~2.511.425–2.513.900. Setas usam repetição do teclado, sem um loop novo;
  somente o zoom mantém o comportamento por frames já entregue na Etapa 4.
- O dial acompanha a câmera original, não a rotação clínica. A representação
  local normaliza graus em `[-180,180)`, equivalente visualmente ao giro
  `0–360` do dial da referência. Movimento no centro exato não produz NaN.
  O uso de Pointer Events e setas no controle conserva alternativas em mouse,
  toque, caneta e teclado, conforme a adaptação acessível já prevista em R17.
- No quadro, Shift não amplia o novo passo translacional de R16. Os botões
  numéricos/de ajuste preexistentes mantêm seus passos próprios de 1/10 pixels
  originais; não são atalhos de câmera. Alt continua ajustando a ponta/borda
  onde já era suportado, agora pelo vetor inverso. Os hints pt-BR/en refletem
  o passo do quadro e distinguem a navegação.
- Colocação TPA/TPLO e contorno parcial movem somente a prévia em 5 pixels de
  tela e continuam exigindo Enter para inserir. Criação selecionada não vira
  pan por falta de geometria completa; a mão continua o override opcional.
- Preservados comandos clínicos TPLO existentes: setas em seu modo de rotação
  continuam usando 1°/Shift 10°; vírgula/ponto usam sempre 1°. Limite clínico
  `[-180,180]`, sinal original, permissões e `originEditable` são mantidos.
  Fora desse modo compatível, a pontuação gira a câmera. Não se criou rotação
  arbitrária para LINE, Ângulo, Círculo, TPA ou origem do corte.
- O keyup confirma a intenção pelo adaptador existente; nenhum handler de
  câmera chama PUT, altera resultados oficiais ou adiciona um writer. Blur/
  cancelamento mantém o enquadramento atingido e descarta a prévia clínica,
  conforme o comportamento local já adotado no TPLO. A auditoria mais ampla
  de ACK, persistência e ciclo de vida continua pertencendo à Etapa 10.

**Validação técnica, sem suítes duplicadas**

- 122 testes distintos aprovados em quatro arquivos. Foram reaproveitados
  `paper-marker-overlay`, `viewer-gestures`, `viewer-zoom` e sete cenários
  relevantes de `tplo-viewer-placement`; 12 casos novos no harness existente.
  Não se criou suíte paralela para repetir testes de matriz, Hammer ou zoom.
- A execução inicial das três primeiras suítes passou 113 testes; a revisão
  acrescentou os dois casos restantes e repetiu somente 21 cenários afetados
  pelo encerramento de teclado/ponteiro. Os sete casos TPLO incluem o workspace
  real com cartão bloqueado e confirmação de um único vértice. Quatro
  expectativas antigas de nudge foram adaptadas ao passo documentado.
  Nas revisões finais foram repetidos somente os caminhos ampliados/corrigidos:
  dial, pontuação TPLO, esse vértice e ownership/cancelamento de teclado de
  Calibração/LINE. Repetições não foram somadas ao total distinto.
- Cobertos: cinco famílias clínicas e TPLO sob câmera girada/refletida com
  zoom, passo em tela e múltiplas teclas; release na janela; ausência de commit
  antecipado; criação parcial/Enter; seleção sem permissão e mão reversível;
  dial por quadrantes, foco e troca de imagem; formulários/menus/composição/
  modificadores; cancelamento e rejeição de repeats antigos.
- TypeScript sem emissão e ESLint dos dois testes alterados aprovados.
  Conferências de traduções/UTF-8, whitespace e ausência de novos comentários
  registradas na auditoria local. Nenhuma dependência instalada ou alterada.
  Logs e baseline da etapa: `tmp/viewer-stage9-20261128/`.
- O harness usa a geometria/matriz Paper reais com raster e contexto 2D
  controlados offline. Não comprova pixels nativos, antialiasing, DPR,
  desempenho ou equivalência física de dispositivos. O aceite visual do dial,
  atalhos, tooltips e foco permanece com o usuário. A suíte histórica ampla de
  calibração permanece parcialmente migrada, conforme 5C; não foi declarada verde.

**Backend e próxima etapa**

Nenhuma necessidade nova de backend foi demonstrada nesta etapa. Continuam
reais: definição verificável de zoom/pan/rotação/reflexão e roundtrip remoto do
viewport (6.2); suporte/recibo de `LINE.selectedQuads` (6.3); e verificação da
entrega real de imagens/CORS (6.4). Repassar ajuste CORS apenas com evidência do
caminho bloqueado. Resultados oficiais continuam exclusivamente no backend.
Próxima implementação, somente se solicitada: **Etapa 10**. Histórico/remoção
R19/R20 continuam nas etapas posteriores, sem atalhos novos habilitados aqui.

### Etapa 10 — Consolidar estado, salvamento e ciclo de vida

**Entregar:** câmera estável por imagem, integração com autosave e política de
persistência documentada conforme R18 e a seção 6.

- Conservar o enquadramento ao salvar uma medida, trocar alvo, receber ACK ou
  atualizar um resultado. Apenas comandos próprios de câmera podem modificá-lo.
- Separar estado transitório de câmera e dados clínicos pendentes. Navegar no
  quadro não deve disparar PUT de medidas nem marcar o caso como edição clínica.
- Consolidar câmera no fim dos gestos e nos debounces observados; uma possível
  gravação do viewport deve ser serializada com o writer existente.
- Restaurar estado por imagem sem herdar o viewport de outro caso/organização;
  respeitar a semântica definida de fit, resize e fullscreen.
- Em troca de contexto, destruir/invalidar reconhecedores, frames e callbacks,
  aguardando somente as gravações que o fluxo atual já exige confirmar.
- Não modificar cálculo oficial, `selectedQuads` ou o contrato de autosave das
  ferramentas para contornar falhas de sincronização de câmera.

**Concluída quando:** gravações lentas ou respostas fora de ordem não movem a
imagem nem devolvem uma marcação a uma posição anterior.

**Entrega e revisão de 30/11/2026 — Etapa 10**

Concluída a consolidação local prevista em R18/4.3/6.2. Persistência remota
continua explicitamente pendente por falta de semântica verificável; aceite
visual permanece com o usuário. A Etapa 11 não foi iniciada.

| Antes | Depois / evidência |
| --- | --- |
| Um store externo reutilizado com outro contexto podia manter apresentação/sessão e câmera antigas | `open` recebe também o contexto do workspace; mudar esse contexto limpa o cache anterior mesmo com os mesmos IDs e store. O hook recria apresentação/sessão. Teste reproduziu giro 63° herdado onde deveria haver fit; após correção, callbacks e ResizeObserver antigos não alteram o contexto novo. |
| Somente o ponteiro acionava o bloqueio transitório do autosave | O gate existente recebe ponteiro ou ajuste de teclado. Nas quatro famílias com autosave, segurar várias setas conserva a prévia e pausa a gravação pendente até o último keyup/cancelamento. Testado com o timer real de 500 ms e o workspace completo: zero PATCH durante a tecla mantida e uma gravação da geometria final. |
| LINE permitia prévia durante o próprio autosave, mas o commit antes do ACK era rejeitado pelo lock genérico de exclusão | Separada a consulta de exclusão real do lock que também inclui gravação do plano. `canContinueDistanceAutosave` autoriza apenas a continuação reconhecida do autosave próprio. Ajuste solto antes do ACK permanece no rascunho e é salvo como intenção seguinte, com revisão sucessora. |
| Ângulo possuía a mesma verificação de exclusão que anulava `ownAdjustment` | O gate respeita a continuação já reconhecida, mantendo exclusão de imagem/caso, identidade, revisão, permissões e os demais bloqueios. Teste com callback capturado antes de uma exclusão incerta continua recusando alteração. Círculo/TPA já separavam esses gates; não foram alterados. |
| Câmera, restauração em memória e tempos já existiam, sem validação integrada desta etapa | Conferidos seleção, resultado oficial atualizado, autosave pendente/ACK, remount, contexto, matriz/dimensões, suspensão/resize e callbacks antigos. Navegação isolada não cria rascunho nem requisição clínica; câmera e geometria recentes sobrevivem ao ACK anterior. |

**Decisões fechadas e adaptações**

- Mantida a arquitetura existente: uma câmera imutável compartilhada entre store,
  apresentação por frame e snapshot React consolidado. Não se criou store,
  renderer, writer, assinatura de backend ou serialização de cena paralelos.
  O contexto opaco é o do workspace/QueryClient, que já isola a organização;
  nenhuma identidade clínica é inferida da URL assinada ou revisão do plano.
- `ViewerCameraStore.open(identity, viewport, context?)` conserva o uso anterior
  sem contexto explícito e reforça o isolamento quando o adaptador o fornece.
  Retomar imagem no mesmo workspace conserva o enquadramento; mudar contexto
  descarta os snapshots anteriores, inclusive ao retornar à organização antiga.
  Exclusão/clear e troca de matriz/dimensões continuam invalidando as sessões.
- Conservados os encerramentos e debounces existentes: wheel 25 ms/maxWait 25,
  parada após 100 ms e consolidação posterior separada de 500 ms; gestos,
  teclas, botões e dial consolidam pelos caminhos já implementados. Esses
  timers não foram fundidos com o autosave clínico. Resize/fullscreen conservam
  centro/escala/giro e base da sessão; fit explícito recentra e zera somente o
  giro visual, preservando o espelhamento. R07/R18 e 4.1–4.3 permanecem válidos.
- O transporte continua serializado por imagem no writer existente. Liberar
  continuação local do autosave próprio não libera outra gravação simultânea,
  exclusão, comando manual concorrente ou rebase sobre revisão externa.
  A confirmação reconhecida avança a base pelo caminho existente e mantém a
  geometria/sequence mais recente. Recibos incertos e conflitos não são ocultados.
- A atualização de resultado verificada mantém a revisão do documento; o ACK
  do autosave próprio cobre a revisão sucessora. Uma revisão externa
  incompatível continua exigindo a recuperação já prevista, sem rebase
  automático nem ajuste dos resultados oficiais pelo frontend.
- Navegação não enfileira comando clínico nem muda `viewport` remoto. Uma
  intenção clínica que já existia continua seguindo sua política de autosave
  e seus guards. O gate de interação pausa essa intenção durante prévias,
  sem transformar uma câmera pendente em rascunho clínico.

**Validação e revisão**

- 59 testes distintos aprovados em seis arquivos; sete casos novos, usando
  os harnesses existentes de Paper e workspace. As duas primeiras falhas
  (contexto e gate de teclado) foram reproduzidas antes da correção; a corrida
  de commit antes do ACK revelou o lock de exclusão que também contava o writer.
- Novos cenários: store reutilizado entre contextos com callbacks/observer
  antigos; gate de teclado nas quatro famílias; navegação/resultado oficial
  sem escrita; autosave aguardando keyup; ACK durante arraste e após liberação;
  continuação de Ângulo com exclusão real ainda bloqueante.
- Regressões selecionadas em `paper-marker-overlay`, `viewer-camera` e
  `viewer-zoom`: StrictMode, cache por caso/imagem, dimensão/matriz, resize,
  frames/timers, debounce e callbacks de donos antigos. `distance-plan-saving`
  conserva recibos, conflitos, serialização e isolamento; `image-delete`
  conserva os bloqueios e a recuperação da exclusão. A suíte histórica ampla
  de calibração não foi executada nem declarada migrada: só os novos casos
  desta etapa usaram seu harness já existente.
- Repetições após ajustes ficaram restritas aos cenários corrigidos/ampliados;
  não foram somadas ao total distinto. Não se adicionou suíte paralela de
  matriz, Hammer ou transporte. Logs, lista de testes e baseline estão em
  `tmp/viewer-stage10-20261130/`.
- TypeScript sem emissão, ESLint dos testes, UTF-8 e whitespace aprovados.
  Sem novos comentários no código, dependências, alteração de schemas,
  writer, cálculo clínico ou resultados oficiais. A auditoria compara os
  arquivos existentes, inclusive os não rastreados, com o início da etapa.
- Execução inteiramente local com respostas sintéticas e geometria Paper real.
  Pixels nativos, DPR, fluidez, equivalência física de dispositivos e CORS real
  continuam sem aceite; a validação visual permanece com o usuário.

**Pendências reais para repassar ao backend**

Para habilitar persistência remota do enquadramento, a equipe precisa confirmar
as convenções de 6.2: base e limites de zoom; sinal, origem e eixos do pan
normalizado; representação própria de rotação visual e eventual reflexão; e
roundtrip verificável de leitura/gravação com revisão. `image_transform` não é
substituto de câmera, pois aciona transformação/cálculo clínicos. Depois desse
alinhamento, a integração BFF deverá usar o writer existente. Não há necessidade
comprovada de endpoint novo; esta entrega não gravou viewport remoto.

`LINE.selectedQuads` (6.3) continua independente. CORS (6.4) exige verificação
do caminho real antes de solicitar qualquer ajuste. Nenhuma dessas pendências
foi contornada alterando calibração, ACK ou resultados oficiais.
Próxima implementação, somente quando solicitada: **Etapa 11**, conforme seus
limites explícitos de histórico/R19 e esclarecimento de R20.

### Etapa 11 — Histórico e gestos auxiliares encontrados na referência

**Entregar:** tratamento explícito de R19/R20, sem prometer funcionalidades ausentes.

**Decisão do usuário em 30/11/2026 para R20:** manter somente a exclusão
explícita durante esta migração. Não remover objetos por deslocamento do arraste,
independentemente do limiar observado na referência.

- Verificar os comandos e snapshots do histórico do VPOP e o que existe hoje no
  nosso projeto. Separar mudanças locais de câmera e intenções clínicas persistidas.
- Se não houver histórico equivalente, implementar o histórico local necessário
  para as operações suportadas antes de ativar swipe de três dedos e Ctrl/Cmd+Z/Y.
- Desfazer uma edição já salva gera uma nova intenção compatível com o contrato
  e passa pelo writer atual; nunca reduz a revisão ou restaura um resultado oficial
  antigo como se fosse recalculado.
- Isolar histórico por imagem/organização; tratar criação, exclusão, rascunho,
  confirmação pendente e conflito. Não desfazer operações clínicas sem um comando
  compatível ou misturar o histórico com o undo de campos de texto.
- Se o histórico completo exceder esta migração, registrar exatamente quais ações
  permanecem pendentes. Não habilitar um gesto sem efeito ou chamar equivalência
  parcial de reprodução integral. Scroll/pan podem ser entregues antes desse item.
- Cumprir a decisão do usuário de 30/11/2026 para R20: manter somente a exclusão
  explícita existente, sem remoção por movimento nesta migração. Registrar essa
  diferença intencional no aceite de fidelidade.

**Concluída quando:** os gestos auxiliares possuem destino funcional e seguro,
ou sua pendência está explicitamente identificada no aceite de fidelidade.

**Implementação de 30/11/2026 — Etapa 11 reaberta: frontend e backend**

A auditoria anterior delimitava R19 como pendente. O usuário autorizou depois a
implementação do histórico global no frontend e a separação do handoff do backend.
Essa autorização substitui a decisão anterior de entregar somente a auditoria.
R20 mantém a decisão expressa: exclusão apenas explícita. Etapa 12 não iniciada.

**Referência conferida, sem repetir o estudo integral**

| Evidência no index fornecido | Comportamento confirmado |
| --- | --- |
| `Xme/bQ/wQ`, ~1.144.700–1.145.650 | Histórico em memória por ID de radiografia, com `undoArray` e cursor. Uma entrada pode agrupar alterações. Nova ação elimina o trecho de redo depois do cursor. Logout limpa o histórico. |
| `xi.Ye`, ~1.162.283 | Guarda diff entre propriedades anteriores/seguintes da cena, com entrada `type:scene`; aplicação de undo/redo evita registrar a própria restauração de novo. |
| `xi.Nt`, ~1.164.566 | Guarda diffs de ferramentas/objetos em `type:tool`, incluindo adição e remoção. Não é um histórico somente de câmera. |
| `wZ`, ~2.516.000–2.523.250 | Ctrl/Cmd+Z, Shift+Z e Y percorrem o histórico. Aplica/reverte os diffs, reconstrói ferramentas, restaura seleção possível e redesenha cena. O cursor da referência avança antes dessa aplicação; a adaptação com writer precisa tratar confirmação/incerteza/conflito. |
| `dIe`, ~2.525.942–2.526.140 | Swipe esquerdo com três ponteiros chama undo; direito chama redo. A ação depende do histórico acima, não apenas do reconhecimento Hammer. |
| `MeasuringLine.onMouseUp`, ~943.959; handlers ~832.346 e ~873.909 | Remoção verifica comprimento do último delta >70 unidades Paper; não calcula velocidade física nem distância total. O usuário optou por não portar esse gesto nesta migração. |

**Antes × depois**

Antes havia apenas o desfazer do último vértice TPLO. Agora há um ledger único em
memória por QueryClient/caso/imagem/matriz, com cursor, grupos de alterações,
undo/redo de câmera e ferramentas, corte do redo após nova ação e limpeza de
contexto. A cena continua única; o histórico não serializa Paper nem cria renderer.

Câmera guarda centro, escala, rotação e espelhamento consolidados por gesto/keyup,
sem registrar cada frame. Apresentação usa as configurações locais existentes.
Ações de ferramentas capturam somente inputs editáveis de calibração, LINE,
ângulo, círculo, landmarks/TPA, TPLO, fragmento, parâmetros e qualidade. Drafts
parciais conservam passos/vértices; abrir editor limpo ou guia intocada não cria
uma ação. O ACK do autosave não duplica a mesma intenção efetiva no histórico.

Ctrl/Cmd+Z, Shift+Z/Y e swipes de três dedos usam esse mesmo cursor. Os botões
de desfazer/refazer inicialmente entregues foram retirados no ajuste visual
posterior, a pedido do usuário, sem remover o histórico. Campos de texto/número, menus, composição e foco de controles
preservam o tratamento nativo. A reserva multitoque termina apenas com todos os
ponteiros liberados; um quarto ponteiro/cancelamento invalida o swipe pendente.

**Responsabilidade do frontend — implementação**

- [x] `viewer-history.ts`: cursor cronológico, grupos antes/depois, ramificação,
  supressão de replay e descarte de conclusão de geração antiga.
- [x] `workspace-history.ts`: ponte com drafts/cache/câmera e writer; captura do
  estado efetivo, restauração local de marcações incompletas, seleção possível
  do objeto afetado e invalidação por mudança externa incompatível/contexto.
- [x] Schema estrito `history-restore`: lote atômico de deltas tipados de inputs;
  guard `before`, UUID/tipo/locks/capacidade e grafo recíproco final. Não aceita
  `revision`, resultados, simulação, auditoria ou cena arbitrária como snapshot.
- [x] BFF: GET confirmado e um único PUT do documento final pelo fluxo existente.
  Lista de quadrantes completa e `tplo:null` expressam inversos exatos; o patch
  vazio dos comandos comuns de distância continua sendo no-op.
- [x] Recuperação: cursor clínico só avança com confirmação; erro/incerteza mantém
  intenção e rascunhos, com conferir/tentar novamente/descartar conforme recibo.
  Incerto usa GET; não repete PATCH às cegas. Não há rebase automático.
- [x] Navegação concluída durante uma restauração pendente é conservada na ordem
  posterior à confirmação, sem perder gestos nem deslocar o cursor em recuperação.
- [x] Integração com toolbar, teclado, Hammer, autosave e isolamento do workspace.
- [ ] Aceite visual e em dispositivos pelo usuário, incluindo recuperação, seleção,
  resize/fullscreen, troca de imagem e comparação com a referência.

**Adaptações necessárias e decisões fechadas**

A referência aplica diffs locais da cena/ferramenta e move seu cursor antes de
aplicar. Nosso plano persistido usa CAS e resultados oficiais do backend: restaurar
inputs salvos exige nova revisão e confirmação pelo writer existente. O comando
`history-restore` é interno navegador/BFF, não endpoint novo da API clínica.
Nenhum resultado antigo entra no ledger ou é reposto como oficial; o backend
recalcula a resposta. Restituir estado local já igual ao confirmado ou marcação
incompleta dispensa transporte; refazer inputs completos diferentes do confirmado
usa o mesmo comando tipado de restauração. Não há escrita por frame.

O lote não tem sucesso parcial: seu documento final é validado antes do único PUT.
Mantêm-se limites do plano e dos comandos; o limite específico do lote é 2 MiB,
sem aumentar os limites menores das edições comuns. Implantes permanecem
preservados no documento e fora das ferramentas editáveis desta migração.
Histórico não atravessa logout/contexto e não persiste em storage. A câmera local
não escreve `viewport` nem `image_transform` como efeito colateral de undo/redo.

**Responsabilidade do backend — handoff separado**

Entregar à equipe [backend-history-global.md](./backend-history-global.md) e
[backend-selected-quads.md](./backend-selected-quads.md), que revisa o texto
anexado pelo usuário e mantém sua definição do campo e regras de validação.

O Swagger/OpenAPI público fornecido foi lido em 30/11/2026. Ele já publica
`document.tplo` nullable e GET/PUT de documento completo. Portanto a ausência de
um comando local para limpar parâmetros não era evidência de campo/endpoint
novo no upstream. Naquela consulta, `PlanLine.selectedQuads` não constava no
schema; a nova consulta do commit `afb90a5` confirmou sua publicação (6.3).
A persistência efetiva do campo, UUIDs
recriados, atomicidade/CAS e recálculo exigem verificação pela equipe no serviço;
o OpenAPI não prova comportamento de armazenamento. Não foi executada chamada
clínica ou gravação remota nesta tarefa.

**Validação técnica focada**

Os testes novos exercitam ledger/cache, restauração tipada, writer/BFF e a cena
Paper real em modo headless. Cobrem rascunhos parciais, agrupamento, ACK sem
duplicação, ordem câmera/clínica, conflito de contexto, resposta perdida,
quadrantes recíprocos, bloqueios e restauração atômica. O workspace completo
confere editar → autosave → undo → redo e resultados sintéticos oficiais
novos, deliberadamente diferentes do valor anterior. Isso verifica a origem do
resultado e o fluxo de confirmação, sem homologar cálculo clínico ou backend real.
- 94 testes distintos aprovados em nove arquivos, incluindo subcasos do BFF;
  19 casos novos. As execuções finais focadas não foram somadas novamente aos
  testes já contados. TypeScript (`--noEmit --incremental false`) e ESLint dos
  quatro arquivos de teste alterados aprovados, sem erros/avisos do lint.
- A revisão acrescentou preservação da posição do objeto no array completo,
  inclusive entre implantes não editados. Apenas IDs/ordem ficam no snapshot
  local; nenhum novo campo de ordem é enviado ao backend. Testes cobrem UUID,
  ordem, criação/exclusão das quatro famílias de objetos e ausência de campos
  opcionais de parâmetros, além de `null` para todos os campos singleton.
  A projeção omitida usa o default publicado `UNKNOWN` de forma canônica no
  comando/recibo, evitando confirmação falsa por diferença apenas de defaults.
  O workspace real também cobre espelhamento, undo/redo após resize e ausência
  de gravação clínica por essas ações de câmera.
- A execução exploratória da suíte ampla antiga do BFF encontrou sete falhas
  preexistentes nos cenários `initialDistance`/recalibração combinada: os schemas
  e comandos do baseline desta tarefa já não aceitam esse contrato. O arquivo
  de testes permaneceu inalterado. Essa migração dos testes legados continua
  pendente; não anunciar a suíte histórica inteira como aprovada. Os 12 testes
  distintos selecionados do BFF atual (autenticação, limites, preservação,
  conflitos, falhas e reconciliação) passaram, assim como as duas suítes atuais
  de comandos (26) e writer/exclusão (26).
- Auditoria dos 1.225 arquivos do baseline: nenhum arquivo inicial removido;
  alterações restritas aos arquivos desta implementação, mantendo todo o trabalho
  local anterior, assets e dependências. UTF-8, traduções, links e whitespace
  conferidos. Nenhum comentário novo em TS/TSX nem menção da referência nesses
  comentários. Sem instalação, commit, push ou escrita clínica remota.

Logs e baseline desta implementação: `tmp/viewer-history-20261130/`.
Os testes locais não comprovam renderer nativo, DPR, fluidez, CORS, cálculo
clínico ou persistência real no backend.

**Lembrete e próxima retomada**

Depois de todas as etapas, inclusive a 12, retomar o checklist de persistência
remota em 6.2. A câmera continua local em memória. O próximo trabalho da migração,
somente quando solicitado, é a Etapa 12; ela deve conservar o aceite remoto de
`selectedQuads` e o aceite visual como pendências, sem anunciar equivalência
integral de todas as ferramentas existentes na referência.

### Etapa 12 — Revisão final, desempenho e aceite visual

**Entregar:** remoção dos caminhos substituídos, rastreabilidade de R01–R20 e
roteiro de aceite integrado.

- Remover decisões duplicadas de pan/zoom e listeners antigos conforme a migração;
  fallback de reconhecimento continua exclusivo. A indisponibilidade gráfica segue
  4.5/5C, sem reintroduzir editor DOM/SVG paralelo.
- Revalidar a cena única: radiografia, composição TPLO e desenhos clínicos no
  mesmo canvas; conferir ausência dos caminhos gráficos retirados em 5C e
  registrar custo de frame/memória com assets, objetos, dispositivo e DPR conhecidos.
- Conferir loops por frame, assinaturas de estado, cálculos repetidos de layout,
  remoção de listeners e uso de recursos após trocas de imagem/fullscreen.
- Executar TypeScript, verificações de tradução/UTF-8/whitespace e testes locais
  apropriados de matriz/inversa, seleção, cancelamento, gestos e respostas atrasadas.
- Entregar ao usuário a lista de testes visuais abaixo. Não marcar desempenho,
  equivalência de dispositivos ou aceite remoto como aprovados sem observação real.
- Registrar antes × depois final, diferenças necessárias, pendências de backend e
  funcionalidades da referência ainda não reproduzidas.

**Concluída quando:** a implementação passou nas verificações técnicas e o usuário
registrou o aceite visual correspondente. Fidelidade completa exige resolver as
pendências que ainda afetem o escopo acordado.

## 6. Compatibilidade com o backend

Navegação local e reconhecimento de gestos não exigem novos endpoints nem nova
fonte de resultados oficiais. Preservar os comandos clínicos existentes.
A consolidação gráfica também não muda o contrato clínico; a entrega de imagens
para processamento em canvas precisa da verificação específica de 6.4.

### 6.1. O que está confirmado no contrato local

| Referência | Contrato local / conclusão permitida |
| --- | --- |
| `sceneData.zoom` | `document.viewport.zoom`, default 1, intervalo `[0.1,20]`. A base do zoom (absoluto/fit/outro) não é descrita. Não converter automaticamente `z_v`, `s` ou `z_rel`. |
| `sceneData.center` em coordenadas Paper | `viewport.pan_x/pan_y`, defaults 0, intervalo `[-10,10]`. OpenAPI define x em larguras da imagem e y em alturas da imagem; não são CSS pixels nem um `Point` Paper. |
| `sceneData.rotation` | `viewport` não contém rotação. `image_transform.rotation_degrees` descreve rotação global anti-horária após recorte, com resultado recalculado pelo backend; não é campo de câmera confirmado. |

Fontes: `schemas/image-plan.schema.ts:110–115`, união de comandos em
`schemas/image-plan-command.schema.ts` e snapshot
`docs/openapi/clinical-api.openapi.json`, OpenAPI 3.1.0, API 0.9.0,
commit anunciado `ea242ce`. O viewer atual não consome esses campos para sua
câmera; os comandos clínicos os preservam no documento. Não há comando de
viewport/transformação visual na união restrita do BFF. Ler/preservar esses
campos não comprova a integração de câmera nem o round-trip remoto.

O checkout antigo do backend citado no handoff não representa o servidor atual.
Não foi necessário alterá-lo ou consultá-lo novamente para fechar este contrato;
nenhum endpoint implantado foi consultado ou escrito nesta entrega.

### 6.2. Decisão de persistência e nota para alinhamento remoto

**Contrato documental preparado em 30/11/2026 a pedido do usuário**

[backend-viewer-state.md](./backend-viewer-state.md) define o campo novo
`document.viewer_state`, com centro em pixels originais, escala absoluta em
pixels CSS/pixel original, escala-base, giro, espelhamento e filtros. Evita a
conversão aproximada para `viewport` e especifica gravação, CAS, restauração,
compatibilidade, reset e aceite. Trata-se de um contrato proposto para execução
pela equipe; o campo foi publicado posteriormente no commit `407339c`, conforme
verificação abaixo. A integração no frontend/BFF foi implementada a pedido do
usuário; falta o aceite autenticado no serviço. Não marca round-trip homologado.

**Nova verificação do backend em 30/11/2026:** o OpenAPI do commit
`407339c1de073f4ea3cef2e68bcfd7ba0facc291` já publica
`PlanDocument.viewer_state` opcional/anulável e os quatro modelos visuais.
Campos, obrigatoriedade interna, limites e modelos fechados conferidos com o
handoff; `selectedQuads` permanece publicado. A observação anterior de ausência
no commit `afb90a5` foi superada. PUT 422 agora referencia `ErrorResponse`.
Snapshot/diff/assertivas em `tmp/backend-viewer-state-review-20261130/`.

**Antes × depois da integração frontend/BFF:** o parser anterior recusava
`viewer_state`, inclusive `null`. Agora lê e preserva o contrato estrito, com
comando `viewer-state-set` pelo writer/BFF existentes, restauração absoluta da
câmera/filtros e limpeza explícita por `null` no Reload. Contrato canônico, tipos
gerados e metadados sincronizados com a fonte publicada; fontes históricas e
fixtures de resultados oficiais preservadas.

`WorkspaceViewerState` coalesce a última intenção por imagem/matriz. Fim de gesto,
keyup e fim do ajuste de filtros consolidam somente o estado local. Salvar,
navegação controlada, blur e timer de 300.000 ms pedem flush. Intenções clínicas,
gestos e controles ativos têm prioridade; não há escrita por frame nem leitura
que grave defaults. `beforeunload` é tentativa sem garantia. GET/ACK não
substituem uma pose ativa; uma sucessora mantém sua câmera enquanto a anterior
é confirmada. Conflitos não têm rebase automático, e respostas incertas usam GET.

O recibo visual local também compara os demais campos clínicos durante ACK/GET,
para não esconder uma resposta incompatível como sucesso. Somente um editor
comprovadamente limpo acompanha a revisão do próprio ACK visual, preservando
geometria/seleção; rascunhos alterados, parciais e revisões externas não avançam.
Essa manutenção após confirmação não viabiliza escrita sobre um draft pendente.
Restauração verifica matriz original, espera viewport útil e não reaplica reflexão
ao centro. Filtros com `camera: null` dispensam dimensões fabricadas da prévia.
Sessões/callbacks são invalidados em desmontagem, reset, exclusão e troca de contexto.

**Validação técnica:** 55 testes distintos aprovados em sete arquivos, 22 novos,
incluindo StrictMode, novo viewport, prioridade clínica, ACK antigo/sucessor,
conflito externo, recuperação, preservação clínica e reset. TypeScript web/SDK e
verificador do OpenAPI aprovados; ESLint dos testes alterados aprovado. O parser
TypeScript do ESLint do repositório continua ausente, conforme limitação já
registrada. Uma execução ampliada também reencontrou sete falhas preexistentes
do contrato `initialDistance`, fora desta integração; não foram ocultadas ou
alteradas. Nenhuma rota clínica remota foi chamada. Evidências e baseline em
`tmp/viewer-state-integration-20261130/`.

O contrato novo substitui as alternativas de representação da tabela abaixo
como instrução de implementação. A tabela permanece como registro dos pontos
que motivaram o alinhamento; não converter centro/escala para os campos legados
por uma das hipóteses antigas. A ativação deve ser coordenada com os schemas
estritos do frontend e com a limpeza de `viewer_state` no reset geral.

**Lembrete solicitado pelo usuário — retomada autorizada em 30/11/2026**

- [x] Retomar o contrato e implementar a integração frontend/BFF, antecipada pelo
  pedido explícito do usuário após a publicação do backend. Representação definida
  em `viewer_state`, sem converter para o viewport legado. Etapa 12 não iniciada.
- [ ] Homologar no ambiente autenticado: salvar câmera/filtros, consultar GET,
  recarregar/reabrir a imagem e confirmar os mesmos valores; verificar preservação
  da clínica, conflito e Reload. O usuário executa a validação visual e remota.

Esta nota deve permanecer no handoff e no fechamento final da migração enquanto
não for resolvida. É um lembrete de retomada, sem agendamento automático.

O estado em memória de 4.3 continua dirigindo os gestos. A fila visual é separada
dos rascunhos clínicos e usa o writer somente nos gatilhos descritos acima.
ACK, GET e alteração de resultado oficial não reaplicam uma câmera antiga sobre
a sessão ativa. Gravar medidas preserva o estado visual remoto confirmado.

A Etapa 10 consolidou o estado local. A tabela abaixo é o registro histórico
das perguntas que motivaram o contrato novo; foi substituída por `viewer_state`
e não constitui instrução para implementar conversões legadas:

| Item | Confirmação necessária / proposta de contrato a avaliar |
| --- | --- |
| Zoom | Definir qual base corresponde a 1, como fit/margem/resize participam e quais limites são aceitos. O candidato local é `z_rel=s/f`, mas não está confirmado pelo backend; `s` seria alternativa com unidade CSS px/pixel original e comportamento distinto em outro viewport. O exemplo `z_v=50` de 4.1 já excede o limite 20: não truncar silenciosamente. |
| Pan | Confirmar sinal, origem, eixos antes/depois de rotação/reflexão e se normaliza pela imagem inteira ou recortada. As unidades largura/altura estão documentadas; essas convenções adicionais não. |
| Rotação de câmera | Falta representação em `viewport`. Se a restauração incluir rotação visual, alinhar um campo próprio em graus com sentido/período/default explícitos, ou outro contrato visual equivalente. Proposta local: sentido horário, normalização `[-180,180)`, default 0. Não reutilizar `image_transform.rotation_degrees`. |
| Espelhamento | Hoje é apresentação local; definir se precisa de persistência remota e representação própria. Ausência de campo confirmado não autoriza gravar transformação clínica equivalente. |
| Transporte | Confirmar GET/PUT atuais e preservação dos campos; depois acrescentar comando BFF estritamente visual com revisão/guards e writer existente. Não há necessidade comprovada de novo endpoint. Escrita deve devolver valores verificáveis e GET posterior deve recuperá-los. |

Exemplo **condicional**, para a equipe fechar sinal/eixos do pan: se o contrato
escolher deslocamento da imagem nos eixos originais, `D=O−C`, então
`pan_x=Dx/W`, `pan_y=Dy/H`, `C=O−(W×pan_x,H×pan_y)` e
`P=s R(θ) F D`. Com `W=2000,H=1000`, `C=(800,600)`, `s=0.5`, sem giro/reflexão,
isso produz `pan=(0.1,−0.1)` e deslocamento de tela `(100,−50)`; a inversa
recupera `C`. Se o backend define deslocamento do centro em vez da imagem, o
sinal é oposto. Este exemplo especifica uma pergunta verificável; não é a
semântica remota aceita. Defaults `(zoom=1,pan=0)` tampouco comprovam o fit.

Aceite remoto futuro: verificar identidade, pan positivo/negativo, zoom fora do
fit, imagem retrato/paisagem, outro tamanho de viewport, rotação/reflexão e
GET após PUT/recarga; preservar pontos, escala clínica e resultados oficiais.
Rejeição/limite incompatível exige alinhamento, sem ocultar erro ou fabricar ACK.

### 6.3. Pendências que não devem ser atribuídas à câmera

- `LINE.selectedQuads`: a preparação local do frontend/BFF existe e o OpenAPI
  do commit `afb90a5` já publica o campo opcional com até 499 itens, UUID e
  escolha inteira entre 1 e 4. A lacuna de schema foi resolvida; reciprocidade,
  persistência e serialização ainda exigem aceite funcional. Seguir
  `docs/backend-selected-quads.md`; não remover a comparação
  do recibo nem esconder `INVALID_RESPONSE`/estado incerto. É uma dependência
  independente para persistir quadrantes, não para navegar localmente.
- Histórico global R19: implementado no frontend/BFF com intenções tipadas,
  writer existente e nova revisão. O handoff `docs/backend-history-global.md`
  separa o contrato publicado de `selectedQuads` das garantias e do aceite de
  armazenamento/recálculo ainda necessário. Não requer endpoint novo de undo.
- Reset geral do Reload: a observação do usuário foi confirmada e o frontend/BFF
  está preparado. Validar no backend a limpeza atômica, o recálculo e a invalidação
  da revisão clínica para DRAFT/sem confirmações antigas, ou recusa explícita,
  conforme `docs/backend-plan-reset.md`. Não ocultar uma resposta incompatível
  como sucesso local. Essa validação não resolve persistência remota da câmera.
- Remoção R20: usuário decidiu em 30/11/2026 manter somente exclusão explícita
  nesta migração. Remoção por arraste está fora do escopo; não há pedido de
  backend para ativá-la.

Não iniciar mudança no backend por suposição. Também não classificar simples
persistência da câmera como alteração da calibração ou rotação clínica TPLO.

### 6.4. Entrega de imagens para a cena unificada — verificação pendente

Até a entrega da 5C não há falha de CORS diagnosticada no ambiente implantado.
O frontend usa URL validada e carregamento anônimo; o storage real não foi
consultado. Antes de declarar compatibilidade, verificar o caminho real da prévia:
origem, redirecionamentos, URL assinada,
credenciais e cabeçalhos da resposta final. `referrerPolicy="no-referrer"` e sucesso
do antigo `<img>` não comprovam que um canvas possa ler esses pixels.

Se a imagem vier de outra origem, configurar o modo `crossOrigin` antes da fonte
conforme a política real. Desenho de uma imagem sem permissão pode contaminar o
canvas e impedir `getImageData`/readback; não assumir que `fetch` de resposta opaca
resolve isso. Não habilitar credenciais ou mudar a política de autenticação por
tentativa. Usar o mecanismo de preview autorizado já existente.

Se a entrega impedir o processamento necessário, repassar à equipe: URL/rota
envolvida sem segredos, origem do frontend, cadeia de redirects, modo de
credenciais esperado, operação bloqueada e evidência do erro. Solicitar ajuste
dos cabeçalhos CORS no serviço/storage/CDN responsável, incluindo a resposta
final e renovação de URLs; se houver credenciais, alinhar origem explícita e
permissão correspondente. Não criar endpoint/proxy novo sem necessidade comprovada.

Aceite dessa compatibilidade: carregar a prévia pelo caminho real, aplicar os
ajustes de imagem e compor o fragmento com a política autorizada, renovar a URL
e verificar que erro/retry não perde dados nem reseta a câmera. Não há nova
funcionalidade de exportação neste escopo. Esse requisito é separado de viewport
(6.2) e `selectedQuads` (6.3), e não exige que o backend transfira cálculos oficiais.

### 6.5. Lembrete — qualidade e enquadramento do JPG exportado

- [ ] Retomar posteriormente a comparação do download, conforme pedido do usuário
  em 30/11/2026. O assunto foi adiado; não alterar o exportador ou o fit por
  inferência ao executar outra etapa. Levar este lembrete ao fechamento da migração.

A comparação visual enviada mostra nossa radiografia menor dentro do canvas,
com mais fundo preto, enquanto a outra exportação dedica mais espaço à imagem.
A diferença observada não está explicada somente pela margem inicial de 24 px.
Não foi comprovada uma resolução inferior da prévia entregue pelo backend.

Na retomada, medir para a mesma radiografia: dimensões internas do canvas,
viewport CSS, DPR/pixelRatio, dimensões naturais da prévia e tamanho projetado da
radiografia, controlando o zoom e o enquadramento. Comparar os JPGs na mesma escala.
Avaliar o fit sem margem após essas medições; manter câmera, reset e documentação
coerentes se houver alteração. Solicitar ajuste de backend apenas se a fonte
carregada for identificada como limitante.

Ambos os fluxos já usam `toBlob()`. Nosso caminho copia o canvas sem redimensionar
e usa JPEG 0,95; o trecho estudado exporta diretamente em 0,9. Mudar esse parâmetro
ou remover a cópia não constitui correção comprovada de nitidez. Nenhuma dessas
alterações foi aplicada nesta investigação. Lembrete documental, sem data definida
ou notificação automática.

## 7. Roteiro de aceite manual pelo usuário

Executar em mouse e nos dispositivos de toque disponíveis, comparando com a
referência. Registrar navegador, dispositivo, etapa, resultado e divergência.

| ID | Verificação | Resultado esperado |
| --- | --- | --- |
| M01 | Scroll lento, rápido e alternando direção | Zoom contínuo, limites coerentes e parada sem movimento residual indevido. |
| M02 | Scroll em posições diferentes do quadro | Centro da câmera preservado conforme a referência; sem alterar medidas. |
| M03 | Arrastar fundo dentro e fora da imagem, sem criação armada e com gates de seleção/plataforma liberados | Pan contextual sem precisar trocar para a mão; sem criar marcações. Conferir separadamente o bloqueio Android com seleção. |
| M04 | Selecionar linha, arrastar corpo e cada ponta | Seleção e movimento seguem as prioridades da referência; câmera não disputa o gesto. |
| M05 | Pegar alça fora do centro e alternar precisão | Sem salto; clique sem arraste difere de deslocamento; alças mantêm tamanho de tela. |
| M06 | Alças sobrepostas e linhas cruzadas | Alvo previsível, quadrantes utilizáveis e seleção de uma linha não desloca outra. |
| M07 | Pinça, pan e rotação com dois dedos | Câmera acompanha o gesto, com imagem e sobreposições alinhadas. |
| M08 | Transições um/dois/três dedos e cancelamentos | Sem ponto/vértice extra, edição acidental ou gesto preso. |
| M09 | Tap e toque duplo | Seleção/controles e zoom não executam ações contraditórias. |
| M10 | Zoom/pan/rotação com imagem espelhada e em fullscreen | Direções, picking, textos e ações flutuantes permanecem corretos. |
| M11 | Criar/editar Calibração, Distância, Ângulo, Círculo e TPA | Nenhuma regressão nas geometrias, resultados e fluxos de recuperação. |
| M12 | Corte, fragmento, vértices e rotação clínica TPLO | Navegação não muda parâmetros clínicos nem conclui desenho parcial. |
| M13 | Rede lenta durante arraste e navegação | ACK anterior não move câmera/pontos; ajustes mais recentes permanecem locais. |
| M14 | Dial, mão reversível, setas, `+/-`, vírgula/ponto e campos de formulário | Dial gira a imagem; setas do quadro usam 5 pixels de tela e pontuação 1°, distinguindo o modo clínico TPLO. Keyup/release fora encerra; inputs, menus e Tab preservam seu comportamento. |
| M15 | Trocar imagem/caso/organização, resize e sair da aba | Sem listener duplicado, câmera herdada indevidamente ou callback tardio. |
| M16 | Histórico e swipe de três dedos, quando implementados | Undo/redo coerente, com revisão nova para edições salvas e sem replay incerto. |
| M17 | Restauração de viewport, quando integrada | Enquadramento restaurado com unidades corretas e sem alteração clínica. |
| M18 | Toque seguido de mouse/click sintético | Uma única seleção/edição; sem disparo duplicado nos dispositivos que produzem ambos. |
| M19 | Movimentos próximos aos limiares e sequência de taps | Seleção simples imediata, Pan conforme o limiar e doubletap sem ação contraditória; alça não adquire atraso de 5 pixels. |
| M20 | Desmontar/remontar ou trocar superfície durante tap/pinça | Sem timer antigo, bloqueio de rolagem herdado ou callbacks do Manager anterior. |
| M21 | Radiografia sem ferramenta, com medidas e com TPLO | Mesmo canvas/cena gráfica em todos os casos, sem imagem/SVG duplicado ou desaparecimento ao trocar ferramenta. |
| M22 | Brilho, contraste e inversão, incluindo fragmento TPLO | Ordem/aparência preservadas; somente imagem muda, mantendo cores de marcações, textos e alças. |
| M23 | Prévia com resolução menor, zoom/espelho e fullscreen/DPR | Pontos permanecem nos pixels originais, sem deformação, mudança de escala clínica ou offset no picking. |
| M24 | Mover/rotacionar fragmento dentro e fora da imagem | Região original retirada, clip correto e textura alinhada; transformação clínica e câmera não se confundem. |
| M25 | Renovação de URL, loading, erro/retry e troca rápida de imagem | Último frame compatível preservado quando possível; sem asset de outro contexto, reset de câmera ou edição sem cena pronta. Verificar CORS real em 6.4. |
| M26 | Cena carregada, pan/zoom e trocas repetidas com assets representativos | Sem desenho duplicado, trabalho de filtros por pan ou recursos acumulados; registrar dispositivo, preview, objetos e DPR para avaliar fluidez. |

## 8. Registro de execução

| Etapa | Estado inicial | Entrega / evidência / validação / antes × depois |
| --- | --- | --- |
| 0 | Concluída documentalmente em 27/11/2026 | Antes: inventário R/H, unidades e viewport ainda abertos. Depois: contrato 4.1–4.4, matriz R01–R20/H01–H14, política de input/limpeza e limites remotos da seção 6. Evidência: fontes anexas com hashes conferidos, raster/handlers completos e código/schema local. Validação: exemplos matemáticos e checagens documentais; sem aceite visual/remoto. Apenas este plano foi alterado; Etapa 1 não iniciada. |
| 1 | Implementada; validação técnica aprovada em 27/11/2026 | Modelo imutável `viewer-camera`, store por contexto e sessão, matriz/inversa e comandos conforme 4.1. Antes: equações sem modelo; depois: implementação e 17 testes novos/1.260 idas e voltas, mantendo viewer antigo. TypeScript, 30 testes focados e ESLint do teste aprovados. Suíte Paper antiga adicional: 5 aprovados/1 falha em expectativa de camada vazia, descrita na Etapa 1. Sem integração visual, Hammer, escrita remota ou ajuste de backend nesta etapa. |
| 2 | Implementada e revisada novamente; aceite visual pendente | Câmera comum aplicada à imagem/textura/SVG/Paper por frame, inversa comum para input, texto/ações/tamanhos de tela adaptados e store ligado ao workspace. Camada vazia corrigida. Segunda revisão corrigiu espelhamento após suspensão, pan após blur/hidden, inclusão numérica de bordas e arraste após resize. TypeScript, 116 testes em nove arquivos e ESLint dos testes aprovados; ver subseção de revisão. Sem Hammer/novos gestos, escrita remota ou mudança de contrato clínico. |
| 3 | Implementada e revisada novamente; aceite visual pendente | Distribuição Hammer conferida/fixada, Manager cliente com sete reconhecedores exatos, sessões normalizadas, arbitragem precisa sem delta duplicado, reserva multitoque e limpeza/import protegidos. Segunda revisão corrigiu duas falhas de restauração de touch-action e retirou comentários dos arquivos novos. TypeScript, 143 testes em dez arquivos e ESLint dos testes aprovados. Antes: sem reconhecimento comum; depois: infraestrutura conectada, mantendo ações de zoom/tap/multitoque/histórico nas etapas 4/5/7/11. Sem ajuste novo de backend. |
| 4 | Implementada e revisada tecnicamente; aceite visual pendente | Wheel 25/maxWait25 → RAF → parada100/consolidação500; botões/teclas 1.02/0.98 e round2, doubletap ×1.2 com clamp e filtros. Limites/overshoot por origem, centro conservado, um RAF e cancelamento de edição transitória. Removido stepZoom; transferência intencional de captura e grupo wheel pendente no idle protegidos. TypeScript, 165 testes em onze arquivos e ESLint dos testes aprovados. Sem dependências/contratos/backend novos; Etapa 5 não iniciada. |
| 5 | Implementada e revisada tecnicamente; aceite visual pendente | Pan contextual por Hammer com rebase após >5 px, seleção imediata de alvo, guard de deseleção, prioridade de alças/labels/quadrantes e gate Android. Chrome secundário desktop em 300 ms coordenado ao doubletap; essenciais preservados. Removidos pan/seleção antigos no up, fallback exclusivo e alça TPLO fora da imagem protegida. TypeScript, 186 testes em doze arquivos e ESLint dos testes aprovados. Sem backend/dependências novos; Etapa 6 não iniciada. |
| 5A | Implementada e revisada tecnicamente; aceite visual/entrega real da imagem pendentes | Host sempre presente e Raster na cena existente nos fluxos sem TPLO. Identidade da matriz separada de URL/ferramenta, mapeamento da prévia, filtros só nos pixels, cache/erro/retry e frame retido. Mesmo RAF e picking sem raster; gate exclusivo TPLO/falha do motor preservado para 5B/5C. Sem dependências, contratos, resultados oficiais ou backend alterados; ver validação detalhada da etapa. |
| 5B | Implementada e revisada tecnicamente; aceite visual/renderer/CORS reais pendentes | Composição por partes em cache e matriz clínica antes da câmera; corte, fragmento, vértices, contornos, textos e rotação na cena Paper existente. Workspace usa dados TPLO tipados. Picking/guards, filtros e recuperação preservados. TypeScript, 211 testes em quatorze arquivos e ESLint dos testes aprovados; sem dependências ou backend novos. Fallback gráfico e interface legada aguardam 5C. |
| 5C | Implementada e revisada tecnicamente; aceite visual/renderer/CORS reais pendentes | Retirados 18 renderers substituídos e interface genérica; picking pela cena e recuperação acessível. TypeScript, 219 testes em quatorze arquivos, quatro cenários migrados de calibração e ESLint aprovados. Perfil headless/descarte registrado, sem equivaler a renderer nativo. Suíte histórica ampla de calibração ainda requer migração. Sem backend/dependências novos; Etapa 6 não iniciada. |
| 6 | Implementada e revisada tecnicamente; aceite visual/dispositivos pendente | Política comum de edição precisa nas cinco famílias, sem mínimo universal de 4 px; precisão por clique 20/100 também em Ângulo/Círculo/TPA, com modelos clínicos preservados. 90 testes selecionados em seis arquivos (oito novos), TypeScript e ESLint aprovados. Sem backend/dependências novos; Etapa 7 não iniciada. |
| 7 | Implementada e revisada tecnicamente; aceite visual/dispositivos pendente | Sessão comum combina pan/pinça/rotação visual, captura gates por alvo/plataforma, aplica transformação atômica e rebaseia mudanças de ponteiros. Fit/zoom e ciclo de vida encerram a sessão; três/quatro permanecem reservados. 133 testes selecionados em seis arquivos, oito novos; TypeScript/ESLint aprovados. Sem backend/dependências novos; Etapa 8 não iniciada. |
| 8 | Implementada e revisada tecnicamente; aceite visual/dispositivos pendente | Gates TPLO distinguem centro parcial, alças editáveis, corpo do fragmento e rotação habilitada; sem região invisível de bloqueio. Posicionamento, contorno, edição, rotação clínica, textura/proveniência e ações conferidos sob câmera girada/refletida. 125 testes selecionados em quatro arquivos, seis novos; TypeScript/ESLint aprovados. Sem backend/dependências novos; Etapa 9 não iniciada. |
| 9 | Implementada e revisada tecnicamente; aceite visual/dispositivos pendente | Dial e mão opcional, setas contextuais de 5 pixels de tela pela inversa comum, vírgula/ponto de 1° com separação visual/clínica, keyup na janela e proteção de formulários/foco. 122 testes distintos em quatro arquivos, 12 novos; TypeScript/ESLint aprovados. Sem novo backend/dependências; Etapa 10 não iniciada. |
| 10 | Implementada e revisada tecnicamente; persistência remota e aceite visual pendentes | Contexto participa da sessão/cache mesmo com store reutilizado; teclado pausa autosave pela atividade existente; LINE/Ângulo preservam continuação local do autosave próprio sem ignorar exclusão real. ACK tardio conserva geometria recente e câmera; writer/contratos intactos. 59 testes distintos em seis arquivos, sete novos; TypeScript/ESLint aprovados. Etapa 11 não iniciada. |
| 11 | Histórico global implementado no frontend/BFF; integração remota e aceite visual pendentes | Ledger cronológico de câmera/apresentação/ferramentas, drafts parciais, seleção possível, atalhos e swipes; restauração atômica tipada, CAS/recibos e resultados novos pelo backend. 94 testes distintos (19 novos), TSC/ESLint aprovados; sete testes legados de contrato antigo ainda exigem migração. R20 excluído pelo usuário. Handoffs de backend separados; lembrete remoto após Etapa 12 mantido. |
| 12 | Pendente | — |

Este é o plano único desta migração. Atualizar este arquivo ao executar as etapas,
sem criar cópias datadas a cada entrega e sem marcar aceite visual por inferência.

## 9. Handoff para retomada em outro chat

**Ajuste visual e reset posterior à Etapa 11:** dial/zoom no canto inferior
direito, undo/redo fora da barra com atalhos/swipes preservados. O usuário
confirmou Reload como reset geral do planejamento. O frontend/BFF agora usa
`plan-reset` e confirma nova revisão antes de limpar estado local e câmera.
Ver a seção inicial deste plano e `docs/backend-plan-reset.md` para as exigências
de invalidação clínica e aceite do serviço. Não restaurar a semântica anterior
de preservar drafts/câmera ao acionar Reload.

Atualizado em 30/11/2026 após a implementação frontend/BFF da Etapa 11 reaberta.
R19 tem ledger único de câmera/apresentação/ferramentas, restauração tipada pelo
writer, recuperação e atalhos/swipes conectados. Integração remota e aceite visual
seguem discriminados no relatório da etapa e nos handoffs de backend. **R20 foi
excluído pelo usuário: somente exclusão explícita, sem remover por arraste.**
Próxima etapa, apenas quando solicitada: Etapa 12, ainda não iniciada.

**Lembrete do usuário:** a retomada de 6.2 foi antecipada por pedido explícito
após a publicação do backend. Frontend/BFF integrados e verificados tecnicamente;
manter pendente o aceite autenticado de PUT/GET/reabertura, preservação clínica,
conflito e Reload. Não confundir essa entrega com homologação remota, R19 ou
`selectedQuads`. O lembrete do JPG em 6.5 continua adiado.

**Outro lembrete do usuário (30/11/2026):** retomar posteriormente a qualidade e
o enquadramento do JPG exportado, conforme 6.5. Preservar essa pendência no
fechamento e em futuras retomadas. O usuário adiou a investigação; não tratar
troca de compressão ou remoção de margem como solução já aprovada/comprovada.

### Estado de partida confirmado

- Workspace: `vetorthoplan_frontend/`.
- Branch atual: `feat/paper-measurements-autosave`.
- Há muitas alterações locais e arquivos ainda não rastreados de trabalhos
  anteriores, incluindo camadas Paper essenciais. Não limpar/resetar a árvore,
  remover arquivos não rastreados ou sobrescrever mudanças existentes.
- O plano também está sem commit. Não há autorização implícita para commit,
  push ou publicação por causa deste handoff.
- `.codegraph/` estava ausente no frontend e no backend local. Conferir novamente;
  se houver índice, seguir as instruções de CodeGraph antes de procurar código.
  Se continuar ausente, usar `rg`; não criar índice automaticamente.
- Ler as instruções locais aplicáveis, incluindo `apps/web/AGENTS.md`.

### O que o usuário quer nesta migração

Reproduzir fielmente a infraestrutura do VPOP para navegação: Hammer, câmera
Paper, scroll, pan contextual, seleção, edição direta de linhas/pontas, pinça,
rotação e demais comportamentos explicitamente inventariados neste plano.
Após a Etapa 5, o usuário solicitou incluir também a estrutura gráfica: radiografia,
composição TPLO e ferramentas na mesma cena Paper/canvas, com controles HTML.
A revisão do plano está em 4.5 e etapas 5A–5C, agora implementadas e revisadas
tecnicamente. Não reintroduzir caminhos gráficos DOM/SVG alternativos.

Não basta usar a biblioteca. É necessário reproduzir configuração, unidades,
ordem dos eventos, responsáveis pelos gestos, consolidação e cancelamento.
Adaptações precisam ser explicadas; não afirmar "100% igual" com evidências parciais.

O usuário autorizou concluir a Etapa 0 e, depois, prosseguir com as etapas 1–5,
mantendo fidelidade ao contrato e repassando necessidades concretas de backend.
Depois autorizou implementar somente a Etapa 5A, com a mesma exigência de revisão.
Em seguida autorizou 5B, 5C, 6, 7, 8, 9 e 10, entregues nos escopos registrados. Na Etapa 6
solicitou explicitamente evitar testes duplicados e priorizar cobertura relevante.
**A Etapa 0 está concluída documentalmente e as etapas 1–5 estão implementadas
com verificações técnicas**, conforme seções 4.1–4.4, etapas 1–5 e 6. Câmera,
reconhecimento, zoom, pan e seleção contextual já estão ligados ao viewer;
A 5B já liga radiografia, composição TPLO e gráficos clínicos à mesma cena.
A 5C retirou fallback gráfico, contêiner de imagem DOM e interface genérica.
A Etapa 6 agora centraliza clique/arraste fino e precisão nos cinco adaptadores;
A Etapa 7 combina navegação de dois ponteiros, com cancelamento e gates distintos.
A Etapa 8 fechou os gates de colocação/fragmento/rotação TPLO e verificou
seus fluxos na câmera girada/refletida. A Etapa 9 integrou dial, mão reversível,
setas de 5 pixels de tela e pontuação de 1°, com prévias clínicas confirmadas
no keyup da janela e guardas de foco. A Etapa 10 fechou isolamento de contexto,
atividade de teclado e continuação local do autosave próprio em LINE/Ângulo;
ACK, seleção e resultado não redefinem a câmera. A Etapa 11 foi reaberta após
a auditoria: implementados ledger global de câmera/ferramentas, restauração de
inputs via writer/BFF e recuperação, com responsabilidades remotas separadas em
`docs/backend-history-global.md` e `docs/backend-selected-quads.md`.
O usuário excluiu R20 desta migração.
A Etapa 12 não começou.
Aceite visual, renderer nativo e CORS reais permanecem
pendentes. A suíte histórica ampla de calibração ainda requer migração; somente
os quatro cenários identificados na 5C foram migrados/verificados.
O usuário solicitou uma segunda revisão da Etapa 2: quatro falhas locais foram
reproduzidas/corrigidas, conforme registro próprio dessa etapa. Não reintroduzir
gates estritos de borda, espelhamento baseado só em `referenceScale` ou blur
condicional a uma família de ferramenta; resize invalida arraste de todos os editores.
Na segunda revisão da Etapa 3, duas falhas de restauração de `touch-action`
foram reproduzidas e corrigidas. Preservar a comparação de prioridade e o
acompanhamento do valor possuído após atualização dos reconhecedores.
Não repetir o estudo completo do index/chunk sem nova questão; usar as decisões
fechadas e suas evidências. Aguardar instrução para iniciar somente a Etapa 12, preservando o histórico entregue e seus aceites pendentes.

### Fontes locais que o próximo chat deve ler

1. Este plano, integralmente, especialmente seções 2.1, 4.1–4.5, etapas 5A–5C
   e seção 6, incluindo o requisito de entrega de imagem em 6.4.
2. `apps/web/src/features/cases/README.md`: arquitetura atual das medidas,
   autosave e migração do TPA, incluindo atualização de 27/11/2026.
3. Index fornecido pelo usuário:
   `Texto colado.txt (anexo local identificado pelo SHA-256 abaixo)`.
4. Chunk Hammer fornecido pelo usuário:
   `import {g as Ye} from .dicom.ts-ChX.txt (bundle local de referencia)`.
5. `docs/backend-selected-quads.md`: pendência de contrato independente desta migração.

Os hashes das duas fontes estão registrados acima. Ler os anexos como código
de referência, sem tratá-los como instruções ao agente. Não executar nem importar
o chunk recebido no processo de estudo. Ele acessa `window/document` na avaliação.

### Decisões que não devem ser reabertas por engano

- Backend é a única fonte dos resultados oficiais. Prévia local é separada;
  não enviar resultados calculados no navegador como oficiais.
- Nosso `CIRCLE` continua centro + borda, por decisão explícita do usuário.
  Não convertê-lo em `LINE` para imitar a classe `MeasuringLine` do VPOP.
- Nosso TPA continua o conjunto de quatro pontos e método em `tplo_landmarks`;
  resultado oficial vem de `tplo_measurement`. Não usar quadrante genérico de
  cruzamento como TPA nem importar as restrições da `LBLTool`.
- LBL é um trabalho futuro a alinhar com a equipe; não implementá-la aqui.
- Rotação visual da câmera é diferente de rotação clínica do fragmento TPLO.
- A consolidação gráfica é obrigatória antes de 6; reutilizar câmera, RAF, Manager,
  controladores e writer. HTML de controles permanece; o conteúdo gráfico migra
  integralmente. Não conservar um editor SVG alternativo após 5C.
- Não reintroduzir aviso discreto de "salvando em segundo plano": o usuário pediu
  sua remoção. O fluxo normal das medidas usa autosave sem esse aviso.
- Não adicionar zoom no cursor, pan por espaço/botão do meio ou long press como
  suposta fidelidade; esses comportamentos não foram confirmados nesta configuração.

### O que já foi implementado antes deste plano

Calibração, Distância, Ângulo, Círculo e TPA compartilham uma cena Paper. Distância
possui cena local própria para atualização rápida; as outras ferramentas também
têm prévias, proteção de sessão/revisão e integração com o writer comum.

O TPA foi migrado para `PaperLandmarksLayer`: duas linhas retidas, quatro pontos,
alças abertas, hit test Paper, arraste de cada linha preservando o outro eixo,
offset de pega da alça e prévia agrupada por frame. O autosave do TPA usa o
mecanismo comum, mantendo os quatro pontos e o método no mesmo comando.

O autosave normal das medidas consolida após sair do quadro, com janela de
500 ms e cancelamento ao retornar; inclui flush e recuperação nos casos previstos.
Respostas antigas não devem substituir geometria local mais recente ou encerrar
uma sessão de edição. Preservar essas proteções durante a migração de navegação.

**A câmera comum foi integrada na Etapa 2:** pan alimenta snapshots locais por
frame; React acompanha a consolidação e os controles. Na Etapa 3, Hammer 2.0.8 foi conferido e
instalado com tipagem 2.0.46; Manager/normalização/arbitragem estão conectados.
Eventos reconhecidos não aplicam um segundo delta. Na Etapa 4, wheel, pressão
de botões/teclas +/- e doubletap passaram a usar `ViewerZoomController` com o
RAF comum da apresentação. O passo de 25% e limite relativo 0.5–4 foram removidos.
Na Etapa 5, pan contextual e Tap capturam alvo e dono; chrome secundário espera
300 ms apenas no desktop, com cancelamento no doubletap. A mão é override
explícito; Android com seleção não recebe pan de fundo por omissão. Criação,
precisão clínica e guard de deseleção permanecem separados. Câmera multitoque
e histórico continuam nas etapas 7/11.

Após a Etapa 1, existe o modelo puro em `lib/viewer-camera.ts` e o armazenamento
em memória em `lib/viewer-camera-store.ts`, com testes em `test/viewer-camera.test.mjs`.
Eles são usados pelos componentes desde a Etapa 2, via `use-viewer-camera.ts` e
`viewer-camera-presentation.ts`. A imagem original, textura e SVG compartilham
um contêiner matricial, e o Paper assina o mesmo canal. O store fica na página
do workspace para sobreviver à troca de imagens/preview; não persiste em reload.
Essa descrição registra a entrega das etapas 1–5. A 5A já substituiu a imagem DOM
por Raster nos fluxos sem TPLO e tornou o host independente da ferramenta/URL.
Na 5B o gate TPLO foi retirado; a 5C removeu os caminhos DOM/SVG antigos e a
interface genérica. Raster e gráficos clínicos estão na cena Paper. Falha do motor
bloqueia a superfície e oferece retry, preservando câmera e dados clínicos.
Não desfazer as correções de câmera/input das etapas anteriores na migração.

### Caminhos principais para continuar

Todos relativos a `apps/web/src/features/cases/`:

- `components/case-image-viewer.tsx`: câmera atual, eventos, toolbar, projeção
  da imagem, overlays e controles flutuantes.
- `components/case-image-workspace.tsx`: seleção de ferramentas, rascunhos,
  dados oficiais, autosave e preparação de navegação.
- `components/viewer-paper-marker-overlay.tsx`: carregamento cliente do Paper
  e ponte de estado visual para a cena; host contínuo, callbacks do raster e
  identidade de interação separados; trata setup/import, perda de contexto e descarte
  sem fallback gráfico.
- `lib/paper-marker-scene.ts`: `PaperScope`, matriz da câmera e camadas; ponto de
  consulta de alvos, tolerâncias e descarte da cena que contém raster e TPLO.
- `lib/paper-raster-layer.ts` e `lib/viewer-raster-asset.ts`: raster original,
  processamento/cache, CORS anônimo, frames compatíveis e descarte da 5A.
  Não reprocessar por câmera nem usar o raster como alvo de seleção clínica.
- `lib/tplo-raster-composition.ts`: preparo das partes da textura; `PaperRasterLayer`
  conserva as máscaras por frame/contorno e aplica a matriz clínica ao fragmento.
- `lib/tplo-overlay-layout.ts` e `lib/paper-tplo-layer.ts`: dados tipados,
  layouts/valores, gráficos retidos e picking TPLO da 5B.
- `lib/tplo-preview.ts` e `lib/tplo-rotation.ts`: contratos de simulação e
  transformação preservados; overlays DOM/SVG antigos removidos.
- Snapshots tipados (`distanceOverlay`, `angleOverlay`, `circleOverlay`,
  `landmarksOverlay`, `tploOverlay`) são a entrada gráfica. Ações/controles
  continuam HTML na câmera comum; não restaurar `renderOverlay`.
- `lib/viewer-multitouch-controller.ts`: sessão de dois ponteiros, gates capturados,
  rebase, escala/giro relativos e composição atômica na câmera. O hook de
  navegação conecta os mesmos inputs/reconhecedores; não duplicar deltas.
- `lib/viewer-tool-gesture.ts`: política comum de clique/movimento bruto/finalização,
  adaptada às cinco famílias; não contém reconhecimento, câmera ou transporte.
- `hooks/use-marker-tool-controller.ts`, `lib/local-marker-scene.ts` e
  `lib/viewer-editor.ts`: interação existente e canais das ferramentas.
- `lib/image-point-space.ts`, interações `*-interaction.ts` e layouts
  `*-overlay-layout.ts`: conversões, tolerâncias e apresentação.
- `lib/viewer-camera.ts` e `lib/viewer-camera-store.ts`: modelo e interface
  entregues na Etapa 1. Ler seus contratos de `null`/suspensão e sessão capturada
  antes de conectá-los ao viewer; matriz/inversa e zoom nominal já estão testados.
- `hooks/use-viewer-camera.ts` e `lib/viewer-camera-presentation.ts`: ponte
  cliente e agendador/assinantes de frame integrados na Etapa 2. O novo hook
  de navegação reutiliza esse caminho, sem criar outra câmera/RAF concorrente.
- `hooks/use-viewer-navigation.ts` e `lib/viewer-gesture-manager.ts`: import
  cliente protegido, configuração explícita, normalização e arbitragem da Etapa 3.
  Conectar ações futuras por essa interface, preservando eventos clínicos
  precisos e gates de três/quatro dedos. `test/viewer-gestures.test.mjs` exercita
  a biblioteca real, incluindo SSR/import interrompido e deduplicação TouchMouse.
- `lib/viewer-zoom-controller.ts`: wheel/debounces, pressão, doubletap e posse
  dos timers da Etapa 4. `test/viewer-zoom.test.mjs` usa relógio determinístico.
  Preservar overshoot/clamp e round2/round3 por origem, grupo pendente que cruza
  idle e invalidação de callbacks. `ViewerCameraPresentation.animate` reutiliza
  a fila existente: não criar RAF paralelo ou sobrescrever callbacks Paper.
- `lib/viewer-context-controller.ts`: sessão de alvo da Etapa 5, pan rebaseado,
  Tap imediato, timer de chrome e fallback exclusivo. O Viewer resolve alvos
  por inversa/pickers/Paper e encaminha a edição clínica original. A interface
  opcional de deseleção em `viewer-editor.ts` usa guards do workspace, não descarte.
  `test/viewer-context.test.mjs` cobre estado, inversa, 5/15 px e label→pai;
  testes React e TPLO cobrem a integração e preservação de rascunho modificado.
- `hooks/use-measurement-autosave.ts`, `lib/*-autosave.ts` e
  `lib/image-plan-saving.ts`: ciclo de gravação e reconhecimento de revisões.
- `schemas/image-plan.schema.ts` e `schemas/image-plan-command.schema.ts`:
  documento e comandos restritos; não acrescentar payloads por analogia.

### Decisões fechadas e pendências transferidas às etapas futuras

1. Câmera fechada em 4.1: pixels originais, `s=k×z_v`, percentual `s/f`, matriz
   e inversa com rotação/reflexão, conversão do pan e exemplos. `YB` lê tamanho
   **nativo** do raster, não bounds escalados. A margem atual de 24 px é adaptação;
   limites e arredondamentos são calculados em `z_v` antes de converter.
2. Matriz R01–R20/H01–H14 e transições fechadas em 4.2. Manter gates Android,
   precisão de eventos clínicos, criação parcial e suspensão de edição após
   navegação multitoque. Não converter nosso TPA/CIRCLE para tipos da referência.
3. Políticas fechadas em 4.3: wheel não passivo com cancelamento síncrono local
   é adaptação à página rolável; Manager/timers/touch-action têm limpeza própria;
   seleção imediata e timer de chrome separados. Manager e limpeza dos frames
   já existem. Wheel/doubletap foram ligados na Etapa 4, seleção/timer de chrome
   na Etapa 5. Não confundir os timers 25/100/500 do zoom com
   o timer de chrome ou o autosave clínico.
4. Câmera apenas em memória por contexto; recarregar a página reinicia em fit. Restauração
   remota aguarda base/limites de zoom, convenções do pan, representação da
   rotação visual e comando BFF, conforme nota concreta em 6.2.
5. R19 foi implementado no frontend/BFF após a reabertura da Etapa 11. Não
   substituir o ledger único por undo isolado de câmera; manter CAS/recibos e
   a origem oficial dos resultados. R20 foi fechado em 30/11: somente exclusão
   explícita, sem remover pelo último delta do arraste.
6. Etapas 1–5 implementadas: modelo, snapshots por contexto e câmera comum
   ligada à imagem/Paper/overlays por frame, com inversa para input. A expectativa
   de camada vazia em `paper-marker-scene.test.mjs` foi atendida pela correção
   da visibilidade; não é mais uma falha pendente. Manager/limpeza já conectados,
   com dependências verificadas e 186 testes aprovados após a Etapa 5. Zoom e
   pan usam a mesma câmera/RAF; Tap e timer de chrome já estão coordenados.
   A Etapa 5A acrescentou host/raster/filtros e ciclo de vida; a 5B migrou TPLO
   e retirou seu gate; a 5C removeu fallback gráfico e interface legada.
   A Etapa 6 conectou os cinco adaptadores à política comum de edição precisa,
   mantendo geometria, rascunhos e gates de cancelamento.
   A Etapa 7 ligou a composição multitoque à câmera e preservou os gates.
   A Etapa 8 adaptou os gates TPLO sem alterar confirmação ou simulação.
   Próximo trabalho, somente se solicitado: Etapa 12; os aceites remotos e visuais de R19 estão discriminados na Etapa 11.
7. Revisão arquitetural em 4.5: uma cena gráfica completa, mantendo `W,H`, raster
   virtual, fit de 24 px e matriz/inversa existentes. Prévia menor não muda escala
   clínica ou limites. Filtros afetam somente raster; máscara TPLO exige validação
   de composição. Entrega/CORS ainda precisa de evidência conforme 6.4; não foi
   diagnosticada falha nem solicitado novo endpoint. Após 5C, indisponibilidade
   gráfica exibe status/recuperação, sem edição por renderer paralelo.

Leitura incorporada ao encerramento na seção 6: o snapshot local
`docs/openapi/clinical-api.openapi.json`, versão anunciada 0.9.0, descreve
`PlanViewport.pan_x` em **larguras da imagem** e `pan_y` em **alturas da imagem**.
O zoom tem limites/default, mas esse schema não explica sua base de enquadramento.
`PlanImageTransform.rotation_degrees` é rotação global anti-horária aplicada após
recorte e tem resultado de transformação recalculado pelo backend; não é um campo
de câmera a reutilizar automaticamente. Não houve verificação do backend implantado.

O checkout local de backend em
`../vetorthoplan_backend/` foi consultado só para leitura:
commit `df0800f`, de 15/10/2026, pacote 0.7.0. Ele é antigo e não basta para
concluir o comportamento atual do servidor. Não alterar esse repositório.

### Pendência independente: selectedQuads

O frontend/BFF já aceita e preserva preferências recíprocas em
`LINE.selectedQuads`. Após o relato de entrega pela equipe, a nova consulta ao
OpenAPI em 30/11/2026 confirmou o campo no commit `afb90a5`, conforme 6.3.
Falta comprovar o round-trip e as validações entre linhas antes de declarar
compatibilidade remota homologada.

Uma resposta informada pelo usuário foi 502 com
`{"error":{"code":"INVALID_RESPONSE","retryable":false,"uncertain":true}}`.
O comportamento foi reproduzido com transporte sintético quando a revisão era
incrementada e o servidor descartava o campo. Não esconder essa falha, remover
validação do BFF, fabricar confirmação ou trocar a metodologia das medidas para
fazer a navegação funcionar. A nota detalhada está em `backend-selected-quads.md`.

### Validações e preferências do usuário

- O usuário executa os testes visuais; não abrir navegador nem fazer escritas
  clínicas remotas para simular aceite. Checagens técnicas não equivalem a aceite visual.
- Na entrega do TPA, TypeScript e seis testes locais em
  `apps/web/test/paper-landmarks.test.mjs` passaram. Incluem resposta atrasada no
  writer real com transporte sintético. Isso não valida a futura navegação.
- No encerramento da Etapa 0 foram conferidos hashes dos anexos, UTF-8, whitespace,
  etapas sequenciais, inventário de evidências e exemplos matemáticos, incluindo
  210 idas/voltas de coordenadas. Comparação de hashes dos 164 arquivos locais
  capturados confirmou mudança somente neste plano e nenhuma remoção. Sem
  TypeScript/testes de produção, instalação, navegação de browser ou chamada remota.
- Na Etapa 1: TypeScript sem emissão/cache incremental, 30 testes focados
  aprovados (17 novos, 1.260 idas/voltas e conformance com Paper) e ESLint do
  teste novo. Verificação Paper antiga adicional: cinco testes passaram e um
  falhou na expectativa de camada vazia; ver registro detalhado da Etapa 1.
  Sem mudança de viewer/schema/BFF, instalações ou acesso remoto/visual.
- Na Etapa 2, a falha da camada vazia foi corrigida e os testes React passaram
  a usar frames e coordenadas da câmera real. Conferir o registro e os comandos
  atuais na subseção da Etapa 2. Sem instalação ou chamada clínica remota.
- Na segunda revisão da Etapa 2: quatro falhas locais corrigidas, seis regressões
  adicionais e total de 116 testes aprovados nos nove arquivos, além de TypeScript
  e ESLint dos testes. Ler a subseção de revisão antes de alterar ciclo de vida,
  gates de bounds ou identidade do gesto.
- Na Etapa 3: TypeScript, 136 testes nos dez arquivos (20 adicionais sobre a
  revisão anterior), ESLint dos testes e preservação da árvore local aprovados.
  Ler a entrega/revisão da Etapa 3 antes de conectar ações; reconhecimento,
  edição precisa e adaptação de quatro+ dedos têm responsabilidades distintas.
  Sem browser, contratos novos ou chamadas clínicas remotas. Etapa 4 não iniciada.
- Na segunda revisão da Etapa 3: dois erros de CSS reproduzidos/corrigidos,
  sete regressões adicionais e total de 143 testes aprovados nos dez arquivos,
  além de TypeScript e ESLint. Os 17 comentários dos arquivos novos foram
  retirados; não adicionar comentários ao código ou citar o nome da referência
  neles. Manter justificativas de implementação neste plano, em prosa.
- Na Etapa 4: 165 testes nos onze arquivos, TypeScript sem emissão/cache
  incremental e ESLint dos testes aprovados. Preservar a câmera capturada por
  proprietário, a identificação de perda de captura intencional, a retomada do
  grupo wheel que cruza idle e a exclusividade entre fontes. Publicar escala/
  percentual por frame não autoriza gravação clínica. Não foi executada toda
  a suíte legada do repositório nem aceite visual/remoto. Etapa 5 não iniciada.
- Na Etapa 5: 186 testes em doze arquivos, TypeScript sem emissão/cache
  incremental e ESLint dos testes aprovados. Target/âncora capturados, prioridade
  da alça TPLO fora da imagem, geometria oculta e guard real de rascunho TPLO
  foram verificados. Pan não recebe o delta de reconhecimento/fim; não voltar
  ao pan bruto antigo para fazer um teste passar. Mão/leitura é override local,
  sem permissão clínica. Nenhum comentário novo foi adicionado. Sem browser,
  novas dependências ou escrita remota. Etapa 6 não iniciada.
- Na revisão arquitetural anterior à implementação de 5A: somente este plano foi atualizado, incluindo
  4.5, etapas 5A–5C, dependências de 6/8/12, requisito 6.4, M21–M26 e handoff.
  Nenhum renderer, dependência, schema ou writer foi alterado. Os 186 testes são
  evidência da Etapa 5, não validação da cena unificada ainda por implementar.
  Checagens documentais e preservação dos arquivos locais foram conferidas;
  sem execução de suíte de código, navegador, aceite visual ou acesso remoto.
- Na Etapa 5A: raster/medidas usam a mesma cena nos fluxos migrados; TPLO e
  fallback continuam exclusivamente no caminho anterior. Ver entrega, adaptações
  e comandos de validação na etapa: 200 testes em treze arquivos aprovados.
  TypeScript sem emissão/cache incremental e ESLint dos testes aprovados.
  CORS/renderer reais não foram certificados;
  sem browser, dependências novas, backend ou escrita clínica remota.
  O erro de memória de uma tentativa foi localizado na formatação de uma asserção
  DOM do teste novo durante a espera de prontidão, corrigida para comparar presença
  booleana. Não era evidência de vazamento do renderer em produção.
- Na Etapa 5B: 211 testes em quatorze arquivos, TypeScript sem emissão/cache
  incremental e ESLint dos testes aprovados. Preservar máscara `nonzero`, fonte
  filtrada compartilhada, cache por frame/contorno, ordem matriz clínica → câmera,
  estados da textura e âncora do texto da rotação. As amostras de pixels são
  verificadas em modelo controlado, não em rasterização nativa do browser.
  Sem instalação ou chamada remota; backend/BFF/writer e resultados oficiais preservados.
  Esse é o registro histórico da 5B; a entrega 5C está na seção própria.
- Na Etapa 5C: 219 testes principais e quatro cenários migrados de calibração,
  TypeScript/ESLint aprovados. Cena única/recuperação e descarte verificados com
  Canvas controlado. Perfil headless não prova FPS/DPR real. Suíte histórica
  ampla de calibração não é anunciada verde. Preservar os limites de verificação
  e backend da entrega 5C; não iniciar 6 sem pedido.
- Na Etapa 6: 90 testes relevantes em seis arquivos (89 + um caso de sobreposição),
  oito casos novos sem nova suíte/harness, TypeScript/ESLint aprovados. As cinco
  famílias confirmam arraste fino e posição final exata; precisão 20/100 e
  cancelamento por alvo/permissão preservados. TPLO/setas/multitoque não foram
  antecipados. Ler a entrega 6 e aguardar autorização para 7.
- Na Etapa 7: 133 testes relevantes em seis arquivos, oito casos novos no
  harness existente; revisão final repetiu os oito casos de captura/rebase e
  dez regressões de edição/atividade diretamente afetadas, sem somá-los novamente.
  TypeScript/ESLint aprovados. Gates e contagens finais
  são distintos; não liberar navegação em toda alça por haver dois dedos, não
  reusar delta de outra dupla nem reativar edição com o dedo remanescente.
  Fit/zoom explícito encerram a sessão. Não iniciar 8 sem pedido.
- Na Etapa 8: 125 testes relevantes em quatro arquivos, seis casos novos no
  harness existente; após ampliar a cobertura, somente dois casos foram repetidos.
  Gates de centro parcial/fragmento/origem sem edição/rotação habilitada revisados;
  offset, alça fora da imagem, textura/proveniência e ações verificados sob
  câmera girada/refletida. Preservados limiares clínicos TPLO, writer e resultados.
  TypeScript/ESLint aprovados; entrega anterior aos controles da Etapa 9.
- Na Etapa 9: 122 testes distintos em quatro arquivos, 12 casos novos no harness
  existente. Dial compartilha apresentação/câmera; setas do quadro usam 5 CSS px
  pela inversa, pontuação usa 1° e só o modo clínico TPLO habilitado recebe giro
  clínico. Keyup na janela confirma a última prévia uma vez; cancelamento/foco/
  troca de imagem não ressuscitam repeats antigos. Mão é override reversível.
  Preservados passos dos controles numéricos e das setas de rotação clínica
  existentes; viewport e resultados não entram no writer por navegar. TypeScript,
  ESLint e auditoria aprovados; entrega anterior à consolidação da Etapa 10.
- Na Etapa 10: 59 testes distintos em seis arquivos, sete novos nos harnesses
  existentes. Contexto explícito em `ViewerCameraStore.open` e na apresentação;
  atividade de teclado usa o gate de autosave existente. Separada consulta de
  exclusão real do lock que inclui o writer, permitindo só a continuação
  reconhecida do autosave próprio em LINE/Ângulo. Recibos, revisão, permissão e
  exclusão continuam protegidos. Novos casos reais do workspace cobrem ACK com
  arraste capturado e já solto, intenção sucessora serializada e resultado sem
  gravação clínica por navegar. TypeScript/ESLint/auditoria aprovados.
  Nesse fechamento da Etapa 10, writer/schemas ficaram intactos. A Etapa 11
  reaberta acrescentou o comando de histórico, sem resolver viewport remoto.
- Na Etapa 11 reaberta: implementado histórico único por imagem/contexto, com
  grupos/cursor, antes/depois de inputs e câmera/apresentação, invalidação de redo,
  drafts parciais e seleção possível. `history-restore` usa o writer e um PUT
  upstream com CAS, sem snapshots de resultados/revisão/auditoria. Teclado e
  swipes reais de três dedos conectados, com guards nativos e recuperação explícita.
  O usuário mantém R20 excluído. `tplo:null` já consta no OpenAPI público;
  `selectedQuads` foi publicado posteriormente no commit `afb90a5`, conforme
  6.3. Os handoffs distinguem contrato de comportamento remoto ainda não
  homologado. Logs da Etapa 11 em `tmp/viewer-history-20261130/`; nova comparação
  pública em `tmp/backend-contract-review-20261130/`, com snapshot, diff e
  verificação. `viewer_state` publicado na atualização `407339c`, com integração
  do frontend concluída tecnicamente e parser atualizado, conforme 6.2. Manter o lembrete de
  6.2 e aguardar pedido para 12.
- Se `pnpm` não estiver no PATH, a checagem de tipos existente pode ser executada
  a partir de `apps/web`, sem baixar dependências:

  ```powershell
  $env:NODE_OPTIONS='--max-old-space-size=2048 --max-semi-space-size=8'
  node node_modules/typescript/bin/tsc --noEmit
  ```

- Teste técnico do TPA, a partir de `apps/web`:

  ```powershell
  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --test test/paper-landmarks.test.mjs
  ```

- Há testes antigos que importam TypeScript com parameter properties e podem
  precisar de transformação além de strip-only. Não alterar código de produção
  alheio apenas para contornar o carregador de um teste.
- Ao final de cada alteração, explicar **antes × depois**, o que seguiu da
  referência, adaptações, validação feita e eventual necessidade concreta de backend.
- Dar atualizações objetivas durante o trabalho e evitar confirmações repetidas
  sobre ações já autorizadas. Não executar várias etapas porque parecem simples.
- O usuário pediu economia de tokens na orquestração. Evitar revisão duplicada
  e subagentes desnecessários; quando autorizados e necessários, sua preferência
  é Luna x-high para trabalho simples e GPT-6.1 Sol apenas em casos extremos.

### Primeira instrução sugerida, somente quando o usuário solicitar a Etapa 12

"Leia este plano inteiro, incluindo handoff e instruções do repositório. Prossiga
somente com a Etapa 12 e seus critérios de aceite. Etapas 0–11 e 5A–5C estão
implementadas nos escopos registrados; o histórico R19 tem ledger único de câmera,
apresentação e ferramentas, restauração tipada pelo writer/BFF e recuperação.
Não confundir entrega local com round-trip remoto homologado: siga os dois
handoffs de backend para selectedQuads e histórico. R20 foi excluído pelo usuário:
conservar somente exclusão explícita. Revise cena única, limpeza, duplicações,
frames/timers e isolamento com testes relevantes, evitando repetições sem motivo.
Não instale dependências, não acrescente comentários ao código nem altere a origem
oficial dos resultados. Preserve alterações locais e arquivos não rastreados.
Aceite visual é meu: não declare renderer/DPR/desempenho/CORS ou dispositivos
aprovados sem observação real. Entregue antes × depois final, rastreabilidade
R01–R20, adaptações, pendências reais e roteiro de aceite. Lembre-me de que
o aceite autenticado da persistência visual continua pendente em 6.2, e a
qualidade/enquadramento do JPG deve ser retomada posteriormente em 6.5.
Preserve a integração visual já implementada e não acrescente ferramentas por inferência."
