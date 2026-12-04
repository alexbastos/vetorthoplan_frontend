# Bloco B — Cena persistente e seleção contextual

Plano de implementação para outro agente, preparado em 03/12/2026. A entrega
atual é documental. O usuário confirmou a melhoria do salvamento do Bloco A;
esta continuação deve aproveitar sua implementação e preservar sua fluidez.

## Resultado esperado

O médico deve conseguir combinar os objetos existentes na mesma radiografia:
linhas, círculos, ângulos de três pontos, referências de TPA e objetos TPLO já
suportados. Trocar de ferramenta ou selecionar outro objeto não deve ocultar
os anteriores, descartar alterações locais válidas ou exigir confirmação remota.

O menu determina o que criar; o objeto selecionado determina seus controles.
Visibilidade, seleção, criação e operação parcial são conceitos distintos.
O objetivo é reproduzir fielmente o comportamento demonstrado no código da
referência, mantendo os objetos clínicos e o backend do nosso projeto.

**Executar somente as verificações automatizadas essenciais indicadas ao final.**
O usuário fará os demais testes funcionais, visuais e em dispositivos. Não abrir
abas, automatizar o navegador ou iniciar uma bateria geral de testes.

## Fonte completa e estudo obrigatório da referência

O agente deve consultar o bundle integral, além dos estudos. Não implementar
apenas a partir do resumo deste plano nem presumir acesso ao histórico do chat.

### Código integral disponível nesta cópia de trabalho

```text
tmp/reference-scene-study/original-reference.js

Caminho absoluto:
C:\Users\Gabriel\Documents\vetorthoplan_frontend\tmp\reference-scene-study\original-reference.js

SHA-256:
7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344
```

É a cópia integral, sem alterações, do arquivo enviado pelo usuário. Origem
alternativa, caso seja necessário recuperar o arquivo nesta máquina:

```text
C:\Users\Gabriel\.codex\attachments\19416912-6cbe-45aa-9f67-1f971fc527a3\Texto colado.txt
```

`tmp/` é ignorado pelo Git. Outro clone, worktree ou computador precisa receber
essa pasta separadamente; documentos ainda não commitados também precisam
acompanhar o handoff. Se a fonte não estiver disponível, obtê-la antes de declarar
conferência ou fidelidade ao código original.

Ler nesta ordem:

1. [Estudo da cena compartilhada](./reference-shared-scene-study.md).
2. `tmp/reference-scene-study/README.md` e `manifest.json`.
3. Os trechos pertinentes no bundle completo, usando os extratos formatados
   para facilitar a leitura e conferindo a origem pelo manifesto/hash.
4. [Plano de salvamento](./workspace-saving-restructure-plan.md) e sua
   implementação atual, para preservar o Bloco A.
5. [Estudo de TPA](./tpa-reference-comparison.md), para não confundir a migração
   de seleção com a alteração do cálculo/método clínico.

O script `tmp/reference-scene-study/extract.cjs` analisa o bundle com o parser
TypeScript, sem executá-lo. Exemplo a partir da raiz do projeto:

```text
node tmp/reference-scene-study/extract.cjs q7 hi bee dIe Jc cW Wy Cd _4
```

Evitar imprimir a linha minificada inteira. Nenhum código da referência deve
ser executado ou importado no produto como parte da investigação.

### Pontos de leitura para cada responsabilidade

As posições abaixo são UTF-16 do bundle identificado pelo hash, não números de
linha do nosso repositório. Nomes e conteúdo devem ser conferidos na fonte.

| Responsabilidade | Símbolo e posição aproximada | Comportamento a confirmar |
| --- | --- | --- |
| Seleção comum | `q7` 1042399 e `hi` 1045568 | `selectedItem` singular, desmarcar anterior, destacar novo e respeitar `disableDeselect`. |
| Painel contextual | `bee` 2771116 e contêiner `Yk` 3097287 | Painel escolhido pela classe/estado do selecionado; falta de seleção pode fechar o painel sem apagar objetos. |
| Alvo do gesto | `dIe` 2523734 | Hit-test, subida até o objeto dono, exceções de alça/ângulo, clique no vazio e arbitragem com a câmera. |
| Controles comuns | `Jc` 727073 | Precisão, alças, reparenting temporário e callbacks do objeto selecionado. |
| Ordem visual | `cW` 750210 | Ordem explícita das classes e raster/fundo atrás. |
| Linha | `Wy` 932911 | Geometria permanece, enquanto alças/destaque dependem da seleção. |
| Cruzamento | `Cd` 922054 | Seleção do encontro, destaque das duas linhas, expansão e retorno ao contexto sem eliminar linhas. |
| Eixo composto | `_4` 949520 | Linha interna e ajustadores; filhos precisam resolver para o contexto correto. |
| Operação parcial | `qc` 799645, `Uh` 882909 e `Zh` 816093 | Restrições temporárias de desenho/pivô, diferentes de um bloqueio por rede. |
| Criação e estado | `CQ` 1146259, `xi` 1155954 | Criar um objeto não transforma todos os outros em invisíveis. |
| Visibilidade | `mO` 1154913 e setters das classes | Seleção, ocultar objeto e ocultar seu valor têm efeitos distintos. |

### Regra de fidelidade

Para cada comportamento alterado, registrar a função/condição da referência
que o sustenta. A meta é fidelidade completa no escopo reproduzível, não afirmar
“100% igual” a partir de aparência ou de uma leitura parcial.

Há adaptações obrigatórias: nosso `ANGLE` de três pontos, `CIRCLE`, conjunto
`tplo_landmarks` e modelo TPLO não são todos equivalentes a objetos independentes
da fábrica do VPOP. Reproduzir sua infraestrutura de seleção/visibilidade sem
converter esses objetos, seus IDs ou resultados clínicos silenciosamente.
O backend do VPOP não foi fornecido.

Também não copiar defeitos identificados no bundle, listeners inconsistentes
ou regras destrutivas de espelhamento/recalibração para justificar fidelidade.
Este bloco não altera esses fluxos.

## Base atual do nosso código

O Bloco A já possui módulos implementados que o agente deve reutilizar:

- `lib/workspace-plan-changes.ts`: projeção de inputs e alterações concluídas.
- `lib/workspace-plan-draft.ts`: `workspacePlan()` retorna o plano de trabalho,
  separado da query confirmada.
- `lib/workspace-plan-saving.ts`: writer/coordenador comum e captura de envio.
- Histórico e recuperação existentes, incluindo a proteção contra ACK antigo.

Os caminhos acima e os seguintes são relativos a
`apps/web/src/features/cases/`, salvo indicação diferente:

| Arquivo/módulo | O que precisa ser revisado neste bloco |
| --- | --- |
| `components/case-image-workspace.tsx` | `activeMeasurement`, `*Visible`, `visible*Editor`, overlays, pickers e despacho de painéis por família. |
| `components/case-image-viewer.tsx` | Resolução contextual, união do editor ativo e callbacks de seleção/arraste. |
| `components/viewer-paper-marker-overlay.tsx` | Entradas de todas as famílias no renderer comum. |
| `lib/paper-marker-scene.ts` | Identificação de donos, ordem visual e hit-test global. `navigationTarget` já existe, mas sua expressão atual só reconhece distance/angle/circle/tplo. |
| `lib/paper-distance-layer.ts` e demais `paper-*-layer.ts` | Existência de geometrias, visibilidade, seleção, alças, rótulos e cruzamentos. |
| `lib/viewer-context-controller.ts` | Pan/tap/deseleção/chrome já compartilhados; aprofundar esse módulo em vez de duplicar controladores. |
| `lib/viewer-editor.ts` e `hooks/use-marker-tool-controller.ts` | Adapter de edição ativa, ownership de gesto, isolamento entre famílias. |
| `hooks/use-image-distance.ts`, `use-image-angle.ts`, `use-image-circle.ts`, `use-image-landmarks.ts`, `use-image-tplo.ts` | Seleção de cada família e abertura do editor sobre o plano de trabalho. |
| `components/case-image-*-toolbar.tsx` e `case-image-tools-panel.tsx` | Controles contextuais e ações de criação mantendo nosso padrão visual. |
| `hooks/use-image-display-settings.ts` | Opções de apresentação existentes, preservadas independentemente da seleção. |

Na revisão que originou este plano, `distanceOverlay`, `angleOverlay`,
`circleOverlay` e `landmarksOverlay` ainda tinham condições relacionadas à
família ativa. `landmarksVisible`, por exemplo, exigia
`activeMeasurement === "landmarks"`. Revalidar no código atual antes de editar:
outros agentes podem ter feito alterações posteriores.

## Etapa B0 — Conferir evidências e fixar os comportamentos

1. Ler instruções locais, conferir o diff e preservar trabalho existente.
2. Conferir os pontos da referência indicados acima, especialmente o setter de
   seleção e o caminho tap → objeto/vazio. Produzir um mapa curto ligando
   comportamento da referência ao ponto que será alterado no nosso código.
3. Confirmar que a projeção local e o writer do Bloco A continuam sendo usados.
   Não repetir sua implementação nem trocar o contrato remoto.
4. Fixar as invariantes: objetos válidos coexistem; um foco contextual por vez;
   selecionar não grava, cria ou altera geometria; desmarcar não oculta/apaga.
5. Catalogar bloqueios reais: calibração, modal clínico, desenho parcial, gesto
   ativo e mudanças de contexto. Diferenciar esses casos de rede em andamento.

Não criar testes nem rodar uma suíte exploratória nesta etapa. O trabalho é de
leitura e delimitação. Não ampliar o escopo para uma nova biblioteca ou renderer.

## Etapa B1 — Separar seleção, criação, visibilidade e operação parcial

Estabelecer uma seleção comum do workspace, com referência ao contexto da imagem
e ao alvo. Exemplo conceitual, adaptável aos módulos existentes:

```ts
type SceneSelection =
  | { kind: "object"; family: "distance" | "angle" | "circle" | "tplo"; id: string }
  | { kind: "landmarks" }
  | { kind: "crossing"; lineIds: readonly [string, string] }
  | null;
```

- O conjunto de landmarks não possui UUID de objeto no contrato: não inventar um
  ID persistido para encaixá-lo no seletor.
- O cruzamento é uma referência derivada ao par de linhas, não um novo `ANGLE`
  clínico. A chave do par deve ser estável sem reinterpretar a ordem dos vetores
  ou mudar o significado dos quadrantes já salvos em `selectedQuads`.
- Tipo da ferramenta de criação é separado do alvo selecionado. Estado de
  câmera/mão também não deve determinar quais famílias existem na cena.
- Seleção é transitória; não entra no PUT nem cria entrada de histórico clínico.
- Evitar uma seleção global e várias seleções por família concorrentes. Adaptar
  os hooks atuais para refletirem o mesmo alvo ou tornar explícito qual dado
  legado é apenas memória de preferência, sem autoridade sobre o foco atual.
- Troca de imagem/organização/matriz, remoção do alvo ou reset invalida referências
  antigas. Um ACK não redefine a seleção só por confirmar uma revisão anterior.

Um único módulo deve concentrar transições e regras do foco. A interface deve
permitir selecionar, desmarcar e consultar o alvo sem exigir que cada painel
conheça todos os demais editores.

## Etapa B2 — Manter o conteúdo da cena independente do painel

1. Montar os dados gráficos a partir do plano de trabalho do Bloco A, incluindo
   objetos concluídos ainda não confirmados no servidor.
2. Enviar as famílias suportadas ao renderer mesmo quando outra estiver sendo
   editada. Retirar `activeMeasurement`/seção de painel como condição de existência
   de geometrias válidas. Limites do contexto ativo continuam sendo respeitados.
3. Respeitar `visible:false` e os controles de visibilidade que já existem.
   Não converter preferências locais em novos campos de backend. O estado oculto
   pelo usuário não deve ser desfeito apenas por trocar de painel.
4. Mostrar alças/precisão/destaque no alvo selecionado e, quando pertinente, nos
   objetos relacionados ao cruzamento. Evitar todas as alças abertas ao mesmo
   tempo; valores e geometrias seguem suas próprias opções de apresentação.
5. Manter também as referências válidas de TPA quando outra ferramenta for usada.
   Neste bloco, não acrescentar o arco/perpendicular nem mudar sua matemática.
6. Preservar o renderer retido, o PaperScope, a câmera e a composição TPLO.
   Não adicionar canvases por família nem reconstruir tudo ao mudar seleção.

Não basta tornar todos os grupos `visible=true`: isso pode revelar rascunhos
parciais, duplicar editor/objeto concluído ou ignorar escolhas de visibilidade.
Resolver conscientemente a representação do objeto em edição para que apareça
uma única vez na cena.

## Etapa B3 — Resolver alvos entre todas as famílias

A seleção no quadro deve funcionar mesmo que o painel ativo tenha sido aberto
por outra ferramenta. Reaproveitar `PaperMarkerScene` e o controlador contextual
existente para estabelecer um caminho comum de resolução.

- Mapear itens gráficos aos seus donos com metadados/tipos estáveis. Não depender
  apenas do texto de uma label ou de uma expressão de nomes que omite landmarks,
  cruzamentos e filhos de objetos compostos.
- Considerar apenas representações visíveis e selecionáveis no contexto atual.
  Raster/fundo, números decorativos e controles não devem gerar falsos objetos.
  Um rótulo que a referência permita selecionar deve resolver para seu dono.
- Preservar a ordem visual/hit-test do Paper e conferir as prioridades da
  referência. Não fixar arbitrariamente que uma família sempre vence todas as
  outras nem tratar como vazio um item superior que apenas auxilia outro objeto.
- Alça/precisão ativa conserva o ownership do gesto. Cruzamentos e objetos
  compostos precisam do contexto correto, sem selecionar por acidente uma linha
  interna quando o alvo era o conjunto.
- Permitir inspeção de objetos bloqueados ou em leitura apenas sem oferecer
  edição indevida. Selecionabilidade e editabilidade são permissões diferentes.
- Usar a transformação inversa da câmera e tolerâncias de tela já existentes;
  não misturar pixels originais, normalizados e CSS ao unificar os pickers.
- Conferir diferenças de desktop/toque na referência. Preservar pan/pinça/rotação
  existentes; não introduzir Hammer ou handlers paralelos novamente.

Decidir o gesto uma vez: um clique/arraste não pode selecionar dois alvos ou
editar o objeto anterior com o evento que selecionou o novo. Se o comportamento
encontrado exige primeiro selecionar e depois arrastar, respeitar essa sequência;
não inventar “seleção e arraste no mesmo gesto” sem evidência.

## Etapa B4 — Painéis contextuais e clique no vazio

O painel de propriedades deve derivar da seleção comum e da fase do objeto,
reaproveitando nossos componentes e padrão visual.

| Seleção | Painel/contexto esperado |
| --- | --- |
| Linha | Medida, comprimento/raio/diâmetro, ajustes e propriedades já disponíveis. |
| Cruzamento | Quadrantes daquele par específico, com as duas linhas relacionadas destacadas. |
| Círculo | Controles do objeto CIRCLE, apresentados no contexto de medida conforme a organização atual. |
| Ângulo de três pontos | Controles atuais de início/vértice/fim, sem converter em cruzamento de linhas. |
| Landmarks | Controles do conjunto anatômico/TPA existente, mantendo a semântica dos quatro pontos. |
| TPLO | Controles da osteotomia/fragmento suportado e sua fase atual. |
| Nenhum objeto | Sem painel de propriedades de objeto; ferramentas de criação permanecem disponíveis. |

Regras a conferir na fonte e reproduzir:

1. Selecionar B desmarca A e abre os controles de B; não executa flush, descarte,
   recriação ou alteração clínica de A. A saída física do ponteiro do quadro
   pode acionar o gatilho normal do Bloco A, independentemente da seleção.
2. Clique no vazio solicita deseleção, fecha/recolhe o painel contextual e as
   alças, mantendo objetos e alterações locais. Não equivale a sair da área de
   planejamento, ocultar a categoria de medidas ou trocar a ferramenta para um
   estado que filtre todas as marcações.
3. Para um cruzamento expandido, conferir `Cd.setHighlighted` e o fluxo de tap:
   deselecionar recolhe seu destaque e preserva ambas as linhas. Selecionar
   outro cruzamento abre somente o contexto daquele par, sem uma lista global.
4. Um segundo clique no vazio pode participar da regra de chrome já existente.
   Não misturar esse timer com limpeza de geometria ou com os controles laterais.
5. Ações de criar nova medida continuam explícitas no menu/controles atuais;
   clicar em um objeto existente nunca cria uma cópia.

Não usar esta etapa para redesenhar largura, tipografia, cores ou layout inteiro
dos painéis. O usuário quer o fluxo da referência dentro do nosso padrão visual.

## Etapa B5 — Transições de edição e operações incompletas

Na troca de foco, uma edição válida deve ser consolidada localmente no acumulador
do Bloco A e o editor anterior deve liberar seus handlers. Isso não é descarte
nem gravação remota. Selecionar novamente o objeto usa a geometria de trabalho
mais recente, sem retornar à versão confirmada antiga.

Para operação parcial/gesto ativo, definir uma transição explícita conforme a
evidência da referência e a semântica do nosso objeto:

- Enquanto um arraste possui o ponteiro, não transferir o mesmo gesto a outro
  editor ou à câmera. Ao concluir/cancelar, liberar listeners e ownership.
- Calibração mantém sua seleção exclusiva temporária e seus bloqueios próprios.
- Ângulo incompleto, landmarks parciais e fragmento TPLO em delineação não se
  tornam objetos válidos apenas para viabilizar a troca de painel.
- Preservar as ações existentes de concluir/cancelar para esses estados. Se a
  referência não tiver equivalente direto, registrar a adaptação; não copiar
  uma remoção de recorte pendente para apagar nosso conjunto clínico por analogia.
- Cancelar a operação parcial não apaga outras alterações concluídas da imagem.
- Não converter `saving` do workspace em bloqueio global de seleção/edição.
  Erros/incerteza seguem a recuperação do Bloco A; o usuário continua podendo
  inspecionar e navegar conforme as permissões já definidas.

TPA e TPLO continuam seguindo seu contrato clínico. A edição de TPA seleciona
o conjunto e seus subalvos; não transforma cada segmento em LINE persistida
independente. Esse eventual redesenho pertence ao Bloco C e a uma decisão própria.

## Etapa B6 — Integridade do foco, exclusão, teclado e limpeza

1. Excluir o alvo limpa apenas a seleção inválida e aplica as relações existentes
   pelo acumulador. Excluir uma linha invalida referências de cruzamento que
   dependiam dela; não deixar painel/alças apontando para um objeto removido.
2. Alteração externa, histórico ou reset pode mudar o conjunto de objetos.
   Validar a seleção contra a projeção atual; não criar escrita para reparar
   somente uma referência transitória de UI.
3. Teclado segue o alvo selecionado e o contexto já suportado: geometria quando
   editável, câmera quando não há seleção conforme a regra existente. Inputs de
   formulário continuam recebendo suas teclas. Não mudar atalhos neste bloco.
4. Read-only, objeto bloqueado, geometria inválida, modal e mudança de contexto
   continuam com seus bloqueios específicos. “Seleção comum” não concede escrita.
5. Cada gesto/edição clínica continua chegando ao histórico e ao acumulador uma
   única vez. Seleção/deseleção não cria entrada clínica nem disparo de autosave.
6. Remover gates e estados duplicados que ficaram obsoletos, preservando os que
   ainda distinguem criação, fase clínica e preferências de apresentação.
7. Sem novos toasts de seleção, dirty ou salvamento. Manter a recuperação e os
   avisos relevantes já aprovados, sem botões em Sonner.

O backend não precisa armazenar a seleção contextual. Nenhuma alteração remota
é prevista só para manter objetos visíveis ou selecionáveis. Se surgir uma
necessidade diferente, apontar o campo/regra e sua justificativa antes de mudar
o contrato. Não usar o OpenAPI público antigo de demonstração para retirar
`selectedQuads` ou `viewer_state` do contrato salvo do projeto.

## Etapa B7 — Somente validações automatizadas essenciais

O usuário pediu expressamente economia de testes e fará o restante manualmente.
Cumprir esta orientação durante todas as etapas, não apenas no fechamento.

### Executar pelo agente

1. Typecheck do frontend uma vez ao concluir as mudanças, repetindo apenas se
   uma correção posterior afetar tipos. Usar os scripts e ferramentas disponíveis
   do projeto; não instalar dependências para esta revisão.
2. Checagem de whitespace e, se aplicável ao repositório, lint apenas dos arquivos
   alterados. Não iniciar build completo como validação de rotina.
3. Somente se a mudança criar/alterar uma regra central de seleção: usar ou
   estender o teste unitário pequeno do módulo responsável para verificar os
   casos essenciais abaixo. Não testar só para repetir callbacks/implementação.

Casos essenciais de lógica, agrupáveis em poucos testes existentes:

- Troca entre famílias e deseleção mantêm inputs/projeção; selecionar não chama
  stage/flush. ACK antigo não transfere o foco de volta ao alvo anterior.
- Resolução distingue objeto visível, cruzamento e alça ativa, sem selecionar
  objeto oculto nem omitir o singleton de landmarks.
- Estado parcial/gesto ativo respeita sua guarda; remover alvo ou trocar contexto
  invalida a seleção sem apagar outras alterações válidas.

Escolher apenas os casos correspondentes à lógica realmente alterada. Não rodar
suíte geral, harness completo do canvas/browser, testes ponta a ponta, screenshots
automatizados, matriz de dispositivos, benchmark ou repetição ampla de testes do
Bloco A. Não criar testes de CSS, snapshots de markup ou dezenas de combinações
para uma alteração reversível de apresentação.

Se aparecer uma falha concreta fora dessa seleção mínima, investigar o necessário
e justificar a checagem adicional. Não chamar uma etapa de homologada visualmente
com base em testes unitários.

### Roteiro manual para o usuário

- [ ] Criar linhas, círculo, ângulo e TPA e alternar ferramentas: objetos válidos
  permanecem visíveis, sem duplicações.
- [ ] Clicar em cada família diretamente no quadro e conferir painel, destaque e
  alças correspondentes, independentemente do menu usado por último.
- [ ] Ajustar A, selecionar B e voltar a A antes do envio: A mantém sua geometria.
- [ ] Expandir cruzamento, clicar fora e depois em outro: só o contexto correto
  fica expandido; as linhas continuam no quadro.
- [ ] Clicar no vazio: painel contextual/alças se recolhem sem apagar marcações.
- [ ] Testar objetos sobrepostos, texto próximo a linhas e alças em precisão.
- [ ] Alternar medidas com TPLO/fragmento e confirmar preservação da composição.
- [ ] Ocultar objeto/valor pelos controles existentes e conferir seleção coerente.
- [ ] Cancelar ângulo/TPA/fragmento parcial sem perder outras alterações da cena.
- [ ] Editar enquanto o commit está em andamento: ACK não muda foco nem geometria.
- [ ] Excluir a linha de um cruzamento selecionado e desfazer/refazer.
- [ ] Pan, zoom, rotação, teclado e toque mantêm seus comportamentos contextuais.
- [ ] Trocar imagem, resetar e reabrir sem alças/painéis ligados à imagem anterior.
- [ ] Seleção e clique fora não geram requisições por si mesmos; a saída do quadro
  continua podendo disparar o flush normal do Bloco A.

Não executar esses cenários automaticamente. Entregar a lista ao usuário e
registrar o aceite manual como pendente até seu retorno.

## Entrega por etapa e limites de escopo

Ao concluir cada etapa, apresentar um antes × depois curto: comportamento anterior,
comportamento novo, trecho da referência seguido, adaptação declarada, arquivos
alterados e verificações essenciais executadas. Não pedir novamente autorização
para ajustes já previstos neste plano.

O usuário quer fidelidade, por isso qualquer diferença intencional ou ausência
de evidência deve ser explícita. Não preencher lacunas com uma regra inventada
e depois descrevê-la como sendo da referência.

Este bloco não altera cálculo de TPA, não adiciona perpendicular/arco, não cria
LBL/Crescentic Saw/Wedge Tools, não transforma fragmentos em associações
automáticas de medidas e não troca a fonte oficial de resultados. Essas entregas
ficam para os blocos seguintes. A aprovação do Bloco B depende da cena continuar
coerente durante a composição das ferramentas, com aceite manual pelo usuário.
