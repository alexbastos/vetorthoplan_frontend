# Revisão de compatibilidade do backend com o histórico global

## Finalidade e ação esperada da equipe

Este documento é um checklist de revisão e validação da implementação existente
do backend. A equipe deve conferir os comportamentos abaixo no código e em
testes de integração, registrando quais já são atendidos e quais precisam de
correção. Os requisitos descritos nas seções seguintes são os critérios dessa
revisão; não significam que essas funcionalidades estejam ausentes do backend.

O histórico global já foi implementado no frontend/BFF usando o fluxo existente
de leitura e gravação do plano. Até esta análise, não foi identificada uma
alteração obrigatória específica do histórico na API clínica. **Ajustar código
somente nos itens em que a revisão demonstrar incompatibilidade.**

A solicitação concreta de suporte a `selectedQuads` está no documento separado
[backend-selected-quads.md](./backend-selected-quads.md). Ela deve ser tratada
junto desta revisão, mas possui seu próprio escopo de implementação e aceite.

## Checklist de revisão do backend

- [ ] Confirmar que o PUT substitui o documento completo e aplica todo o lote
  atomicamente, sem gravação parcial quando alguma validação falha.
- [ ] Confirmar que `base_revision` divergente retorna HTTP 409 sem gravar e que
  cada PUT bem-sucedido incrementa a revisão em exatamente 1.
- [ ] Confirmar exclusão pela ausência do objeto no array final e recriação com
  o UUID original, respeitando unicidade, permissões e bloqueios.
- [ ] Confirmar preservação da ordem de `document.objects`, inclusive com
  medidas e implantes intercalados, na resposta do PUT e no GET posterior.
- [ ] Confirmar limpeza por `null` nos campos nullable e remoção de inputs
  opcionais ausentes, conforme a semântica do documento completo descrita abaixo.
- [ ] Validar o suporte a `selectedQuads` conforme o documento específico,
  incluindo limpeza das listas, reciprocidade e ausência de referências órfãs.
- [ ] Confirmar que os resultados oficiais são recalculados a partir dos inputs
  restaurados, sem reaproveitar resultados antigos ou criar aprovação clínica.
- [ ] Confirmar que o PUT retorna o plano persistido completo com a nova revisão
  e que um GET posterior recupera os mesmos inputs e a mesma ordem dos objetos.

Para cada item, devolver o status **atendido**, **requer ajuste** ou **não
verificado**, acompanhado da evidência de código/teste ou da incompatibilidade
encontrada. Quando houver ajuste, indicar o comportamento atual, o esperado e
a correção necessária. Se todos os itens já estiverem atendidos, basta registrar
a validação; não é necessário implementar outro mecanismo de histórico.

## Escopo e limite de responsabilidade

O histórico global acompanha ações do usuário sobre os dados editáveis do plano.
O frontend mantém a sequência e a posição de undo/redo. O backend continua sendo
a autoridade do plano persistido, das revisões e dos resultados clínicos
calculados.

Não é necessário criar endpoint, cursor, tabela de eventos ou ledger de
histórico no backend. O cliente também não envia cena serializada do Paper.js.
Cada restauração é uma nova gravação do documento clínico pelo fluxo já usado
para salvar o plano.

## Ação Reload / reinício completo

O Reload foi confirmado pelo usuário como uma ação distinta: apagar o
planejamento da imagem e iniciar novamente pela calibração. Seu contrato e as
exigências de invalidação da revisão clínica estão em
[backend-plan-reset.md](./backend-plan-reset.md). Ele usa `plan-reset` somente
entre navegador/BFF e o PUT upstream existente; o histórico anterior é limpo
quando esse reset é confirmado.

## Transporte existente

O backend já publica:

- `GET /api/v1/images/{image_id}/plan`, que devolve `image_id`, `revision`,
  `document` e `updated_at`;
- `PUT /api/v1/images/{image_id}/plan`, que recebe
  `{ base_revision, document }` e devolve o plano salvo.

No lado navegador/BFF, o transporte segue em
`PATCH /api/cases/{caseId}/images/{imageId}/plan/edits`. O comando interno
`history-restore` carrega `baseRevision` e `changes` tipados de `before`/`after`.
Os deltas tratam campos de entrada do plano, como objetos, calibração, landmarks,
parâmetros e qualidade radiográfica. O BFF aplica o lote ao modelo confirmado e
usa o PUT upstream existente com o documento completo. Esse comando pertence
ao contrato navegador/BFF; não é um endpoint nem um campo novo da API clínica.

O BFF lê a revisão atual, compara-a com `baseRevision` e faz uma única gravação
para restaurar um lote. O backend deve aplicar o documento inteiro
atomicamente: sucesso avança `revision` em 1; revisão divergente retorna o
conflito HTTP 409 existente sem gravar partes do lote. A integração BFF já
reconhece `PLAN_REVISION_CONFLICT` quando esse código vem na resposta.

## Semântica do documento restaurado

O PUT recebe o estado final completo. Portanto, omissão tem semântica de
substituição conforme o schema do campo; não significa sempre “não alterar”.
Essa regra é diferente da semântica parcial de comandos de edição do navegador.

- `document.objects` contém o conjunto final de objetos. Um objeto ausente do
  estado restaurado é removido. Se um estado anterior volta a incluir esse
  objeto, seu UUID original deve ser aceito quando não estiver ocupado por outro
  objeto; os UUIDs continuam únicos entre todos os tipos de objeto do plano.
  Preservar também a ordem do array recebido, inclusive quando medidas e implantes
  estiverem intercalados, e devolver a mesma ordem no PUT/GET. A posição é
  expressa pelo próprio array completo, sem campo novo de ordenação na API.
- Validar referências contra o documento final. Isso inclui referências
  recíprocas de `LINE.selectedQuads`, sem referências à própria linha,
  inexistentes ou de outro tipo. Ao excluir uma linha, não manter referências
  órfãs. A definição detalhada do campo está em
  [backend-selected-quads.md](./backend-selected-quads.md).
- `selectedQuads` é estado completo da linha no PUT. A ausência ou lista vazia
  no estado restaurado limpa a preferência que existia no documento atual. O
  BFF deve normalizar e enviar esse estado final nas duas linhas do par; a regra
  parcial de `distance-create`/`distance-update` em que omissão ou `[]` não faz
  nada não se aplica à restauração.
- `document.tplo` já é nullable no contrato público. Restaurar um estado sem
  metadados TPLO deve enviar `null` no documento completo para limpar o valor
  atual. `document.tplo_landmarks` também é nullable. A ausência desses campos
  no estado anterior não exige novos campos no backend, mas o BFF precisa
  expressar a limpeza no PUT.
- Aplicar os limites e validadores normais do plano, incluindo máximo de 500
  objetos, tipos válidos, geometria, UUIDs, permissões e bloqueios existentes.
  Não criar um caminho de restauração que ignore as regras de gravação atuais.

A remoção suportada na interface é a ação explícita de excluir. Um gesto de
arrastar não cria uma remoção. O backend não recebe eventos de ponteiro: ele só
recebe o documento final, no qual uma exclusão explícita aparece pela ausência
do objeto.

## Resultados oficiais e confirmação

O backend continua responsável por recalcular e devolver os resultados oficiais
conforme suas regras atuais. Valores derivados copiados de uma entrada antiga do
histórico não se tornam resultados oficiais por terem sido restaurados. O
backend deve ignorar ou recalcular derivados, incluindo medições dos objetos e
resultados clínicos TPLO, como já faz no fluxo normal de PUT. Regras de auditoria
ou validação clínica continuam sendo as atuais; uma restauração não representa
uma nova aprovação clínica.

O PUT bem-sucedido deve devolver o documento persistido completo, com os campos
de entrada restaurados e os resultados oficiais atualizados, junto da nova
revisão. O BFF confere os campos de entrada que restaurou e a revisão; não exige
que campos derivados coincidam com os valores antigos. Se o resultado do PUT
for incerto, o BFF deve consultar o GET antes de decidir se a ação foi gravada,
sem repetir a gravação às cegas.

## Estado verificado do contrato publicado

O OpenAPI público consultado em 30/11/2026 publica os caminhos GET/PUT acima,
`SaveImagePlanRequest` com `base_revision` e `document`, `PlanDocument.objects`
com `maxItems: 500`, e `PlanDocument.tplo` como `TploPlanMetadata` ou `null`.
Na nova consulta do mesmo dia, commit
`afb90a5dc1f9f683e9a07784dbcbff66e1917304`, `PlanLine.selectedQuads` já está
publicado, opcional, com até 499 itens, UUID e escolha inteira entre 1 e 4.
Essa lacuna do contrato foi resolvida. O checklist funcional permanece aberto:
o OpenAPI não comprova reciprocidade, armazenamento, recriação dos UUIDs,
preservação da ordem, atomicidade ou recálculo. Isso depende de validar a
resposta do PUT e um GET posterior no ambiente de backend. Nenhum endpoint
específico de undo/redo é necessário para este fluxo.

[OpenAPI público](https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/openapi.json)
· [OpenAPI local sincronizado com o commit 407339c](./openapi/clinical-api.openapi.json)

Não foi chamada uma rota clínica nem feita gravação remota nesta tarefa. O
contrato acima documenta responsabilidades e lacunas verificadas no schema;
persistência e recálculo em runtime ainda precisam de confirmação no backend.

## Estado de câmera e viewport

O estado transitório da câmera participa do ledger local do frontend, mas não
entra no documento clínico restaurado por este comando. Ele não deve ser
confundido com `document.viewport`, que é um campo remoto já existente no
contrato. A integração de `viewer_state` foi autorizada e implementada em
30/11/2026, sem iniciar a Etapa 12. Uma restauração clínica preserva o último
estado visual confirmado; não reverte esse campo como efeito colateral.

O contrato de persistência visual está detalhado em
[backend-viewer-state.md](./backend-viewer-state.md), com campo próprio, unidades,
revisão e critérios de aceite. A integração frontend/BFF foi implementada;
restaurações clínicas devem preservar o último estado visual confirmado, enquanto
o reset geral deve limpá-lo explicitamente após a integração do campo novo.
