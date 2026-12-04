# Plano de reestruturação do salvamento e da cena de planejamento

Handoff para implementação por outro chat. Elaborado em 03/12/2026 a partir do
código atual e do [estudo da cena compartilhada](./reference-shared-scene-study.md).
Nenhuma etapa deste plano foi implementada nesta entrega documental.

## Objetivo e ordem do trabalho

Primeiro, separar alterações locais válidas do envio ao servidor: o médico deve
poder ajustar vários objetos, criar outra medida e trocar o foco sem precisar
confirmar uma revisão remota a cada ação. Em um gatilho de gravação, consolidar
as alterações pendentes em um envio pelo fluxo existente do plano.

Depois dessa base, separar seleção, visibilidade e ferramenta de criação e
retomar a representação do TPA. Não iniciar serra/cunha/LBL nem reformular o
método clínico durante a migração de salvamento.

| Bloco | Entrega | Etapas deste documento |
| --- | --- | --- |
| A — prioridade atual | Alterações locais acumuladas, envio consolidado, ACK, histórico e recuperação. | 0–7, detalhadas abaixo. |
| B — próxima reestruturação | Cena persistente e seleção contextual entre famílias, sem ocultar objetos ao trocar de ferramenta. | [Plano de implementação do Bloco B](./workspace-scene-selection-implementation-plan.md). |
| C — análise clínica na cena | Representação geométrica do TPA e composição com referências, preservando o contrato clínico. | Retomar o estudo de TPA após B. |
| D — novas ferramentas | Osteotomias/recortes mais gerais, relações entre objetos e eventual LBL. | Estudo e contratos próprios; fora deste escopo. |

O bloco A precisa permitir que alterações válidas de mais de um objeto/família
coexistam localmente. Não precisa, por si só, concluir toda a reorganização
visual dos painéis prevista no bloco B.

## Contrato correto para este trabalho

O usuário confirmou que o endpoint público consultado em 03/12/2026 estava
servindo uma versão antiga usada em demonstração. **Não usar essa publicação
para substituir o contrato do projeto nem remover funcionalidades existentes.**

A base indicada para este plano é:

- Canônico: `docs/openapi/clinical-api.openapi.json`.
- Cópia publicada preservada: `docs/openapi/clinical-api.published-2026-12-03.openapi.json`.
- Proveniência: `docs/openapi/clinical-api.snapshot.json`.
- Branch registrada: `master`.
- Revisão registrada: `407339c1de073f4ea3cef2e68bcfd7ba0facc291`.
- SHA-256 registrado: `b5a412e364fedcee272b078c18f83030dae04666576c317ced62741be10214c5`.
- Tipos gerados: `packages/api-client/src/generated/clinical-api.ts`.

Essa base contém `PlanLine.selectedQuads` e `PlanDocument.viewer_state`.
O nome exato é **`selectedQuads`**, não `selectQuads`.

O PUT existente recebe `{base_revision, document}` em
`/api/v1/images/{image_id}/plan`. Seu formato permite representar um documento
com várias alterações; a atomicidade/recomputação do conjunto precisa ser
homologada no ambiente de desenvolvimento correspondente ao contrato correto.
Um OpenAPI não demonstra o comportamento interno do serviço.

O snapshot de demonstração consultado nesta investigação ficou somente em
`tmp/workspace-saving-study/`, como evidência local. Não é uma fonte de geração
de tipos para este trabalho. O canônico e os tipos gerados não foram alterados.

## Comparação do salvamento encontrado

### Acesso à referência pelo próximo agente

Nesta cópia de trabalho, o bundle integral fornecido pelo usuário também está em
`tmp/reference-scene-study/original-reference.js`, com SHA-256
`7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`.
A pasta contém extratos formatados, manifesto de símbolos e um README de leitura.
Começar pelo estudo `docs/reference-shared-scene-study.md` e conferir o código
nos pontos necessários; o estudo não substitui a fonte original para decisões
de implementação.

`tmp/` é ignorado pelo Git. Outro chat na mesma pasta de trabalho pode consultar
esses arquivos; outro clone/worktree/computador precisa recebê-los separadamente,
assim como os documentos do plano que ainda não tenham sido commitados. Não
presumir que anexos ou o histórico desta conversa sejam herdados por outro chat.

### Avaliação do fluxo atual

| Aspecto | Referência | Nosso código atual |
| --- | --- | --- |
| Durante o gesto | Modifica geometria local. | Também possui prévia/edição local; não é correto dizer que faz HTTP a cada frame. |
| Conclusão de ajuste | `saveData()` registra mudanças locais por ID e histórico. | `queueAutosave()` marca o editor para uma submissão, com ciclo vinculado à revisão confirmada. |
| Vários objetos pendentes | `XRayChanges` reúne alterações de diferentes objetos. | Um draft por família, restrições entre famílias e dependência do editor/revisão em andamento. |
| Outra linha antes de salvar a anterior | Objetos válidos coexistem na cena; regras especiais para operações incompletas. | A fila de criação de distância pode solicitar flush e aguardar o ACK anterior para alocar o próximo editor. |
| Seleção de outro objeto | Seleção contextual, independente da persistência normal. | `canSelect` e `select()` de distância bloqueiam situações com escrita/draft pendente. |
| Gatilhos | Saída da área e gatilhos de aplicação conforme plataforma; `saveData()` não é HTTP. | Saída com 500 ms, blur/visibilidade, flush explícito, navegação e caminhos de criação. |
| Transporte | Mescla mudanças com radiografia confirmada e envia o objeto pelo PUT deles. | O BFF já envia documento completo, mas a partir de um comando individual por submissão. |
| Câmera/filtros | Propriedades da mesma cena. | Controlador visual separado, que pode aguardar drafts clínicos antes de enviar. |
| ACK | Limpa mudanças somente se ainda correspondem ao conjunto enviado. | Já há proteção contra ACK antigo por editor, mas não um acumulador geral de vários objetos válidos. |
| Histórico | Diferenças de objetos e de cena. | Já é compartilhado, mas restaurações clínicas podem gerar escrita imediata e ficam bloqueadas durante transporte. |

O incômodo descrito pelo usuário é coerente com esse acoplamento. Esta revisão
estática não mede latência nem atribui todo travamento ao salvamento. O ajuste
não deve prometer corrigir HTTP 422 ou erros de serviço apenas por reduzir
requisições.

### Evidências no nosso código

Os caminhos abaixo são relativos a `apps/web/src/features/cases/`, exceto o BFF:

- `hooks/use-measurement-autosave.ts`: `queueAutosave`, flush por viewport,
  continuação por sequência, listeners e `flushBeforeNavigation` por família.
- `hooks/use-distance-save-actions.ts`: `requestCreate`, FIFO de criação,
  `flushAutosave()` para liberar a próxima criação e lease de criação clínica.
- `hooks/use-image-distance.ts`: `canCreate`, `canSelect`, `select`,
  `otherIntent`, `baseRevision` e restrições de writer/ACK.
- `lib/image-plan-draft.ts`: `hasOtherImagePlanDraft` e fechamento apenas de
  editores limpos, impedindo a coexistência pretendida de alterações válidas.
- `lib/image-plan-saving.ts`: um writer por imagem, recibo de um comando,
  deduplicação, bloqueio de outra intenção, ACK e recuperação por GET.
- `lib/workspace-viewer-state.ts`: estado visual local já separado, mas
  `saveBlock()` aguarda drafts clínicos e a fila clínica.
- `hooks/use-viewer-state-lifecycle.ts`: gatilhos visuais comuns e viewport real.
- `lib/workspace-history.ts`: ledger compartilhado, bloqueio durante escrita e
  `history-restore` remoto para parte das restaurações clínicas.
- `components/case-image-workspace.tsx`: navegação prepara flush das quatro
  famílias sequencialmente e depois da visualização.
- `schemas/image-plan-command.schema.ts`: semântica/validação dos comandos atuais.
- `apps/web/src/lib/server/image-plan-bff.ts`: lê imagem/plano, valida revisão,
  aplica um comando e faz PUT do documento completo.

### Evidências da referência a seguir

Fonte e hash estão no estudo da cena compartilhada. Conferir especialmente:

- `lu.saveData`: cria/reúne um Map e chama `toolManager.updateTools`.
- `xi.Ct`/`Nt`: registram alterações de objetos e diferenças para o histórico.
- `Px.XRayChanges`: alterações locais indexadas por radiografia.
- `xi.Ae`: mescla documento confirmado e alterações, incluindo exclusões.
- `xi.Qe`: gravação remota e limpeza condicional do conjunto enviado no ACK.
- `Yk`: gatilhos de aplicação/saída do quadro.
- `Xme`/`wZ`: histórico de objetos e propriedades da cena.

O `Yk` contém dois caminhos de saída do ponteiro, retorno antecipado que limita
outros listeners no desktop e um cleanup inconsistente. **Não copiar esses
defeitos para alegar fidelidade.** Reproduzir a separação entre edição local e
persistência; registrar a política de gatilhos única adotada abaixo como uma
adaptação explícita, não como cópia literal de todos os branches do bundle.

## Arquitetura de destino

```mermaid
flowchart LR
    G[Gesto ou ação] --> T[Rascunho temporário quando incompleto]
    T --> C[Conclusão local válida]
    C --> P[Projeção de trabalho e histórico]
    P --> V[Cena Paper e painéis]
    C --> A[Alterações pendentes por objeto/campo]
    A --> F[Gatilho de flush da imagem]
    F --> B[BFF valida e mescla o conjunto]
    B --> API[Um PUT do plano com CAS]
    API --> ACK[Atualiza base confirmada sem apagar ajustes posteriores]
    ACK --> P
```

Usar um módulo por contexto de organização/QueryClient, caso, imagem e matriz.
Sua interface deve concentrar o comportamento, por exemplo:

```ts
getSnapshot()                  // base, projeção de trabalho e estado de transporte
subscribe(listener)
stage(validChangeGroup)        // conclui uma alteração local; não faz HTTP
requestFlush(reason)           // agenda/coalesce uma gravação
flushBeforeLeavingImage()      // barreira somente para saída real do contexto
```

Os nomes são propostas, não interfaces já existentes. Reaproveitar os
controladores atuais quando isso simplificar a implementação; não criar um
segundo writer ou espalhar o mesmo estado entre várias camadas.

Manter três conceitos distintos:

1. **Plano confirmado:** resposta íntegra do backend, com revisão e resultados
   oficiais. Não inserir geometria não salva nessa query como se fosse oficial.
2. **Projeção de trabalho:** inputs confirmados acrescidos das intenções locais
   válidas, incluindo objetos novos e exclusões. Alimenta renderer e painéis.
3. **Rascunho temporário:** operação parcial ainda inválida/incompleta. Não entra
   silenciosamente no documento remoto nem impede gravar outros inputs válidos
   por uma restrição genérica de família.

Essas estruturas não são uma nova fonte de resultados clínicos. Resultados
oficiais continuam vindo do backend e devem ser associados aos inputs que os
produziram. Se houver mudança local, usar a prévia existente quando aplicável ou
indicar indisponibilidade; não apresentar um resultado oficial antigo como se
correspondesse à geometria nova.

## Etapa 0 — Fixar invariantes e conferir os pontos de entrada

1. Ler instruções do repositório e conferir o diff. Preservar o trabalho atual.
2. Usar o contrato correto indicado acima; não atualizar o SDK pela URL de
   demonstração. Não retirar `selectedQuads` ou `viewer_state`.
3. Inventariar criação, edição, exclusão, presets, quadrantes, câmera/filtros,
   histórico e navegação. Identificar qual chamada conclui localmente e qual
   efetivamente faz rede, incluindo calibração e TPLO.
4. Fixar a regra: terminar um gesto ou trocar o foco entre objetos válidos não
   exige uma confirmação remota. Um conflito não autoriza sobrescrever terceiros.
5. Delimitar exceções: calibração inicial/recalibração, reset completo, exclusão
   de imagem/caso e ações de revisão/exportação que exijam resultados oficiais
   têm seus fluxos próprios. Não converter essas ações em autosave silencioso.

Entrega: mapa curto de responsabilidades e confirmação do escopo. As regras já
estão propostas aqui; não gastar outra rodada reestudando todo o bundle.

## Etapa 1 — Acumulador local de alterações válidas

Criar ou aprofundar um módulo, por exemplo `lib/workspace-plan-changes.ts`, que
guarde base confirmada, alterações por ID/campo, sequência local e captura
imutável da gravação em andamento.

- Alterações do mesmo objeto são coalescidas para a intenção mais recente.
- Alterações em objetos diferentes permanecem simultaneamente pendentes.
- Criação reserva UUID local estável; criar outra linha não aguarda revisão
  remota. Não gerar outro ID no envio ou no ACK.
- Criar e excluir um objeto ainda não enviado pode resultar em nenhuma mudança
  remota. Se a criação já estiver em voo, a exclusão precisa sobreviver para
  processamento após a confirmação.
- Não descartar uma reversão para a geometria inicial se uma geometria
  intermediária estiver em voo: o servidor ainda pode confirmar a intermediária.
- `selectedQuads` e alterações relacionadas formam uma mudança local coerente.
  Remover uma linha limpa relações recíprocas na mesma intenção.
- Sem diferença efetiva e sem envio pendente que altere essa conclusão, não criar
  histórico ou requisição desnecessários.
- Não persistir resultados derivados no acumulador. Manter campos de apresentação
  conforme seu contrato; não inventar persistência para propriedades ainda locais.

Alimentar a projeção sem recriar objetos Paper a cada render/movimento. Manter
os canais de prévia do gesto e consolidar histórico por gesto/ação significativa.

## Etapa 2 — Envio consolidado pelo BFF e writer único

O backend já recebe documento completo; a limitação imediata é nossa submissão
por comando. Acrescentar um comando interno estrito de commit do workspace ao
transporte navegador → BFF. Exemplo conceitual:

```ts
{
  kind: "workspace-commit",
  baseRevision,
  changes: [/* operações permitidas sobre inputs, sem baseRevision individual */],
  viewerState?: /* estado visual completo, quando alterado */
}
```

Definir uma união fechada das operações admitidas. Não aceitar `document`
arbitrário, dados de Paper serializados, resultados clínicos ou patches livres
de caminhos enviados pelo navegador. O nome `workspace-commit` é interno:
**não criar esse endpoint/kind na API clínica**.

No BFF:

1. Conferir autorização, identidade, estado da imagem e os gates atuais de
   dimensão, DICOM, calibração e integridade necessários às operações presentes.
2. Ler o plano atual e verificar `baseRevision`. Em divergência, retornar conflito;
   não trocar a revisão recebida pela mais recente e sobrescrever automaticamente.
3. Aplicar o conjunto a esse documento, preservando campos não autorizados para
   alteração e todos os inputs fora do conjunto. Reaproveitar semântica dos
   comandos atuais sem duplicar as regras em um reducer permissivo.
4. Validar o estado final, inclusive IDs únicos, limite de 500 objetos, objetos
   bloqueados, tipos, pontos, referências e reciprocidade de `selectedQuads`.
   Resolver criações e relações do mesmo conjunto sem validar uma referência
   nova como se os demais objetos do commit não existissem.
5. Remover resultados obsoletos somente nos caminhos já previstos para recálculo;
   o servidor continua responsável por produzir os resultados oficiais.
6. Fazer **um único PUT** `{base_revision, document}`. Não executar um PUT por
   operação interna nem usar `history-restore` como atalho de escrita genérica.
7. Validar a resposta: revisão esperada, inputs do conjunto confirmados, campos
   não alteráveis preservados e resultados conforme o contrato. Admitir alterações
   legítimas dos derivados pelo backend; não exigir igualdade de resultados antigos.

Atualizar `image-plan-command.schema.ts`, `image-plan-saving.ts`, o BFF, recibos,
identificação de owner e recuperação. Manter um writer por imagem para todos
os comandos. Não executar simultaneamente o writer antigo de cada família e
um novo writer de workspace.

Desenvolver atrás de ativação coordenada por contexto. A migração pode avançar
por família, mas não habilitar uma combinação que deixe alterações do acumulador
invisíveis ao writer legado. Não anunciar equivalência com a referência enquanto
o modo ativo ainda precisar salvar cada objeto para selecionar o seguinte.

## Etapa 3 — Migrar edição e criação das ferramentas

Migrar distância primeiro como piloto; depois ângulo de três pontos, círculo,
landmarks/TPA e os inputs TPLO já existentes, sem mudar sua semântica clínica.

Para cada família:

- Concluir geometria válida com `stage`, sem submeter automaticamente no release.
- Ler objetos da projeção de trabalho, incluindo criações ainda não confirmadas.
- Permitir selecionar outro objeto válido e manter a mudança anterior acumulada.
- Substituir a necessidade de uma revisão remota por nova criação. Em distância,
  retirar a FIFO cujo avanço depende de ACK; uma eventual fila local não precisa
  esperar rede para materializar o objeto.
- Separar permissão de edição local de permissão de envio. Um PUT em andamento
  não torna todo o quadro indisponível nem exige manter o mesmo objeto selecionado.
- Retirar somente os gates que confundem alteração local válida com draft
  conflitante. Preservar leitura apenas, bloqueio clínico do objeto, reset,
  troca de organização/imagem/matriz e integridade da operação parcial.
- Cancelar uma operação parcial desfaz apenas essa operação, sem apagar outras
  alterações válidas que aguardam envio.
- Exclusões de objetos do plano seguem a ação explícita atual, passam pelo
  acumulador e participam da próxima gravação. Não excluir por gesto incidental.

Revisar `use-*-save-actions`, `use-image-*`, `image-plan-draft.ts`, selections e
handlers do workspace. Não apenas renomear `queueAutosave` mantendo `submit()`
no caminho de cada ajuste.

Quando uma etapa clínica precisar de resultado oficial para avançar, concluir
inputs locais e usar uma barreira de confirmação explícita daquele avanço.
Não transformar todo clique no quadro em uma ação que depende do backend.

## Etapa 4 — Política única dos gatilhos de gravação

Criar um único agendamento por imagem, independente da ferramenta selecionada.
Usar a superfície real do quadro e as medições geométricas existentes para
detectar saída mesmo com captura de ponteiro.

| Evento | Comportamento de destino |
| --- | --- |
| Movimento de arraste | Prévia local. Nenhum envio por movimento. |
| Soltar ponto/linha, preset ou quadrante | Conclusão local e histórico. Sem flush apenas por concluir o ajuste. |
| Selecionar outro objeto ou trocar ferramenta dentro da imagem | Mantém alterações locais. Não exige flush/ACK. |
| Criar nova linha/objeto válido | Acrescenta à projeção. Não grava para liberar o próximo. |
| Sair do quadro | Solicita flush após 500 ms; reentrada cancela a solicitação ainda não iniciada. |
| Janela perde foco ou documento fica oculto | Solicita um flush, consolidando apenas operações válidas. |
| Intervalo de 300.000 ms | Solicita flush se houver alterações; se houver gesto ativo, aguarda sua conclusão. |
| Saída controlada da imagem/caso | Uma barreira de flush do workspace inteiro, em vez de drenar famílias sequencialmente. |
| Salvamento explícito existente | Flush do conjunto válido, sem duplicar requests dos listeners. |
| `beforeunload` | Mantém proteção de alterações não confirmadas; tentativa de envio não garante conclusão. |

Os 500 ms e a instalação conjunta dos gatilhos acima são a política consolidada
proposta. A referência tem branches/listeners sobrepostos; não prometer que ela
usa exatamente essa temporização em todos os caminhos.

Se o ponteiro sair durante o arraste, aguardar o fim do gesto. Se voltar antes
do início do envio, cancelar o gatilho automático, inclusive o que estava
aguardando o gesto. Um envio iniciado não é cancelado só por reentrar; novas
edições continuam locais. Não encadear PUTs só porque ainda existe dirty após um
ACK: respeitar a intenção de flush e os novos gatilhos, salvo a drenagem pedida
explicitamente para sair da imagem.

Reaproveitar e unificar os listeners de `use-viewer-state-lifecycle.ts` e
`use-measurement-autosave.ts`. Câmera/filtros devem poder integrar o mesmo commit
com inputs clínicos, sem um segundo PUT independente para a mesma saída.

## Etapa 5 — ACK, histórico e recuperação sem retorno visual

Capturar uma gravação imutável com identidade, geração do contexto, revisão,
operações/inputs e sequências locais incluídas. A resposta não deve possuir a
seleção, o editor nem a posição atual do desenho.

Exemplo obrigatório para orientar a implementação:

```text
Linha A em A1 entra no envio da revisão 20.
Durante o PUT, usuário move A para A2 e cria a linha B.
ACK retorna revisão 21 com A1.
Base confirmada passa a 21/A1.
Projeção continua mostrando A2 + B; ambas as intenções restantes sobrevivem.
Próximo flush usa a revisão 21 e o estado local mais recente.
```

Também tratar undo para A0 enquanto A1 está em voo e criação seguida de exclusão
durante a escrita. Comparar versões/inputs, não apenas um booleano dirty global.
O ACK de um objeto não pode limpar alterações de outro objeto ou ferramenta.

No histórico, desfazer/refazer inputs torna-se uma alteração local do acumulador,
consolidada pelo mesmo fluxo; não fazer PUT só porque o usuário pressionou Undo.
Preservar agrupamento de gestos e resultados oficiais fora dos snapshots de
restauração. ACK próprio não limpa o ledger como se fosse modificação externa.

Em falha:

- 409: preservar o conjunto local, interromper envios e exigir reconciliação;
  não rebasear silenciosamente sobre alteração de outra sessão.
- Resultado incerto/timeout: manter recibo e captura do envio; fazer GET para
  conferir o conjunto inteiro antes de reenviar. Não gerar novas revisões/IDs
  tentando adivinhar se a criação anterior ocorreu.
- 400/422 definitivo: manter alterações e apresentar a falha relevante, sem
  retry infinito nem apagar o campo recusado silenciosamente.
- Offline: conservar a sessão local e impedir transporte; sem prometer
  durabilidade após recarga. Não introduzir armazenamento persistente clínico
  local como parte desta entrega.
- Durante recuperação, o usuário deve conseguir navegar/inspecionar a cena.
  Decidir explicitamente os limites de nova edição local sem liberar gravação
  ambígua; não resolver a recuperação congelando toda a superfície.

Logout, troca de organização/imagem/matriz, exclusão e reset invalidam callbacks
anteriores e isolam o contexto. Um ACK atrasado não pode ressuscitar o plano
anterior ao reset nem preencher a imagem seguinte.

## Etapa 6 — Remover o acoplamento antigo e consolidar a UX

1. Substituir o flush sequencial por família na navegação por um único fluxo
   do workspace. Troca de painel/ferramenta na mesma imagem não é essa barreira.
2. Retirar schedulers e recibos redundantes que ficaram sem responsabilidade.
   Manter adapters pequenos das ferramentas para o módulo comum.
3. Preservar a cena e o foco durante ACK/refetch próprio. Não reconstruir a cena
   inteira ou mover o desenho para tornar o cache remoto a fonte da geometria
   em andamento.
4. Manter Sonner apenas para problemas relevantes, sem botões, progresso ou
   sucesso de cada autosave. Reutilizar a recuperação existente e evitar avisos
   repetidos por várias famílias para o mesmo erro de commit.
5. Não adicionar banner permanente de dirty/salvamento como compensação pela
   mudança; o usuário já pediu uma interface sem esse excesso de avisos.
6. Atualizar documentação da feature e distinguir concluído localmente de
   confirmado remotamente na terminologia interna e nas explicações de entrega.

Preservar calibração explícita, reset e controles de recuperação que protegem
contra perda real. Silenciar um erro não é corrigir a gravação.

## Etapa 7 — Aceite manual e conclusão do bloco A

O usuário fará os testes funcionais/visuais. Não abrir abas nem executar
automação funcional sem nova solicitação. Fazer revisão estática, typecheck e
checagens de contrato apropriadas; isso não substitui o aceite remoto/manual.

Entregar os seguintes cenários para conferir no quadro e em Network:

- [ ] Vários ajustes de A, B e C dentro do quadro não fazem requisições por gesto.
- [ ] Criar três linhas e selecionar entre elas não exige o ACK de cada criação.
- [ ] Alterar linha, ângulo e círculo preserva todas as intenções locais.
- [ ] Sair e reentrar em menos de 500 ms não inicia o flush automático.
- [ ] Um gatilho grava o conjunto consolidado: um PATCH interno ao BFF e um PUT
  remoto, não um PUT para cada objeto ou outro para os filtros.
- [ ] Após confirmar, GET/reabertura conserva objetos e quadrantes e recebe
  resultados oficiais correspondentes aos inputs salvos.
- [ ] Editar A e criar B durante o envio não produz salto de geometria, troca de
  seleção ou limpeza indevida no ACK.
- [ ] Criar/excluir antes do envio e durante um envio não deixa objetos fantasmas.
- [ ] Undo/redo enquanto há alterações pendentes não grava por tecla e conserva
  a intenção correta após eventual ACK antigo.
- [ ] Clique fora e mudança de painel não descartam alterações válidas.
- [ ] Câmera/filtros e inputs clínicos entram coerentemente no mesmo commit quando
  ambos foram alterados; campos não alterados são preservados.
- [ ] 409, timeout e 422 preservam o trabalho e não iniciam retries concorrentes.
- [ ] Reset, exclusão e troca de contexto não recebem callbacks da sessão anterior.
- [ ] Só operações completas entram no commit; referências parciais podem ser
  canceladas sem perder outras mudanças válidas.
- [ ] Read-only, objetos bloqueados, limite de objetos e validações geométricas
  continuam sendo respeitados.
- [ ] Sem spam de Sonner e sem ações dentro dos toasts.

Validar no ambiente de desenvolvimento que corresponde ao contrato indicado
pelo usuário, não na publicação antiga de demonstração. Não executar gravações
clínicas reais sem o contexto autorizado para esse aceite.

## O que pode precisar da equipe de backend

Não foi identificada necessidade de um novo endpoint ou de serializar Paper.js.
A principal mudança proposta está no frontend/BFF, porque o PUT já recebe
documento completo. Antes de anunciar o round-trip, confirmar com a equipe:

1. O ambiente correto aceita no mesmo PUT a criação/atualização/exclusão de vários
   objetos junto de `viewer_state` e referências de TPA suportadas pelo contrato.
2. O conjunto é validado e gravado atomicamente sob uma única `base_revision` e
   produz uma única revisão no sucesso; falha não salva parte do documento.
3. `selectedQuads` é validado no estado final e pode referenciar linhas criadas
   no mesmo documento; resultados oficiais são recalculados para os inputs finais.
4. Campos não alterados são preservados e mudanças somente visuais mantêm sua
   semântica atual, sem invalidar dados clínicos indevidamente.

Esses itens são critérios de homologação, não afirmações sobre a implementação
interna do servidor. Se o serviço correto falhar, registrar request sintético,
regra violada e resposta para uma nota específica; não contornar com cálculos
oficiais no frontend. A pendência de `patient_orientation` e outras extensões
não publicadas continua independente e não deve ser enviada neste commit sem
seu contrato ativado.

## Instruções para o chat que vai implementar

Executar uma etapa por vez e preservar as mudanças atuais do workspace. Começar
pela Etapa 0 e pelo módulo de alterações locais; não começar por aumentar o
debounce ou remover bloqueios de segurança indiscriminadamente.

Ao fim de cada etapa, explicar:

- Antes × depois do comportamento e da estrutura.
- O que reproduz a referência e qual adaptação mantém nosso contrato.
- Quais arquivos foram ajustados e quais verificações estáticas foram feitas.
- O que o usuário deve testar manualmente e o que ainda depende do backend.

Não declarar reprodução de toda a arquitetura ou persistência concluída com
base apenas em typecheck. O critério principal é permitir uma sequência local
de operações válidas e confirmar o conjunto sem retornos visuais ou perda de
alterações, mantendo o backend como fonte dos resultados oficiais.

## Registro de execução

### Etapa 0 — mapa de responsabilidades (03/12/2026)

Contrato conferido: o SHA-256 do OpenAPI canônico coincide com o registrado.
O canônico e os tipos gerados não foram alterados.

| Ação | Conclui localmente em | Faz rede em |
| --- | --- | --- |
| Ajuste de distância, ângulo, círculo e referências de TPA | Draft da família, seguido de `queueAutosave()` | `useMeasurementAutosave` → `submit()` → `requestPlanEditSave` |
| Presets e quadrantes de distância | Draft de distância | Mesmo caminho |
| Nova distância com outra pendente | FIFO em `use-distance-save-actions.ts` | `flushAutosave()` e espera do ACK anterior |
| Exclusões e TPLO (geometria e parâmetros) | Draft da família | `submit()` por ação explícita, sem autosave |
| Câmera e filtros | `workspace-viewer-state.ts` | `flush()` próprio, que aguarda os drafts clínicos |
| Undo/redo clínico | `workspace-history.ts` | `history-restore` imediato quando há diferença do plano |
| Navegação | — | `prepareNavigation`: quatro famílias em sequência, depois a visualização |
| Calibração e reset | Fluxos próprios | `requestCalibrationSave` e `plan-reset`; fora do acumulador |

Todos passam pelo writer único de `image-plan-saving.ts`.

### Etapa 1 — acumulador local (03/12/2026)

`lib/workspace-plan-changes.ts` implementa `stage`, `capture`, `acknowledge`,
`release`, `observe` e `discard`, com testes em `test/workspace-plan-changes.test.mjs`.
**Ainda não está ligado à interface nem ao transporte**; o salvamento em uso não mudou.

Pontos para as próximas etapas:

- As alterações são a diferença de inputs entre o plano confirmado e o documento
  de trabalho. Não há contador de sequência: o ACK compara os inputs enviados.
- Escrita incerta permanece capturada até a conferência por GET. `release` só
  depois de recusa definitiva; em 409, chamar `release` e depois `observe`.
- Uma calibração salva com alterações pendentes aparece como divergência. O fluxo
  de calibração precisa gravar o conjunto antes de enviar a nova escala.
- O registro por QueryClient/caso/imagem/matriz entra na Etapa 2, com o writer.

### Etapa 2 — envio consolidado (03/12/2026)

- `schemas/image-plan-commit.schema.ts`: comando interno `workspace-commit`, com
  diferenças de inputs por objeto, referências de TPA, parâmetros de TPLO e
  qualidade, mais `viewerState` opcional. Não aceita calibração, resultados ou documento.
- `image-plan-bff.ts`: valida o conjunto e faz um único PUT `{base_revision, document}`.
- `lib/workspace-plan-saving.ts`: `flush`, `check` e `discard` sobre o writer existente,
  com uma instância por QueryClient, caso, imagem e matriz.
- **Ainda sem chamada na interface.** Enquanto houver alterações no acumulador, os
  writers antigos (inclusive calibração e reset) recusam gravar, e vice-versa.

Pontos para as próximas etapas:

- Etapa 3: cada família migrada deixa de usar seu draft como alteração pendente; caso
  contrário, o draft bloqueia o próprio commit.
- Etapa 4: `flush` não espera outro writer em andamento; devolve `false` e mantém as
  alterações. O agendamento precisa tentar de novo e incluir `viewerState`.
- Etapa 5: o reset completo precisa descartar o acumulador antes de enviar `plan-reset`.
- Homologação pendente no serviço real: PUT com vários objetos e `viewer_state` juntos,
  atomicidade e `selectedQuads` entre linhas criadas no mesmo documento.

### Etapa 3 — edição local em todas as ferramentas (03/12/2026)

- Distância, ângulo, círculo, referências de TPA e TPLO concluem ajustes em
  `workspace-plan-saving.ts`, sem requisição. O quadro lê `workspacePlan()`, separado da
  query do plano confirmado. TPLO continua com Salvar explícito, que agora conclui localmente.
- Retirados: fila de criação de distância e `use-measurement-autosave.ts`.
- Antecipados das Etapas 4 e 5, porque a edição local depende deles: gatilhos únicos em
  `use-workspace-plan-autosave.ts`, desfazer/refazer local e recuperação no menu do quadro.
- Calibrar grava antes as alterações pendentes. O reset completo as descarta.

As pendências citadas nesta etapa foram resolvidas nas Etapas 4 e 6.

### Etapa 4 — um envio e um conjunto de gatilhos (03/12/2026)

- Câmera e filtros entram no `workspace-commit` em vez de abrir outro PATCH.
- Se a API recusar o conjunto com a visualização, as medidas são reenviadas uma vez sem ela.
  A recusa vista em `diagnostico-422-rotacao.md` veio da API incorreta; a proteção só age se houver recusa.
- `use-workspace-plan-autosave.ts` é o único agendamento da imagem.

Os testes manuais de todas as etapas estão em `testing/workspace-saving-manual-tests.md`.
Para a Etapa 6: `workspace-viewer-state.test.mjs` e `viewer-visual-autosave.test.mjs`
ainda descrevem o envio próprio da câmera.

### Etapas 5 e 6 — falhas e limpeza (03/12/2026)

- Um envio sem resposta é conferido por GET. Se o plano não mudou, o mesmo conjunto é
  repetido; a revisão garante que só um dos dois seja aplicado.
- Um 409 causado só pela visualização de outra sessão não exige descarte.
- Durante a recuperação, editar e navegar continuam livres; só o envio espera.
- Removidos os recibos, a recuperação e o autosave por ferramenta, além dos testes que os descreviam.
- O BFF ainda aceita os comandos individuais (`distance-update` etc.). O navegador não os envia
  mais, mas eles definem a semântica usada pelo acumulador.

Falta a Etapa 7: aceite manual e homologação no backend do snapshot de 30/11/2026.
