# Reset completo do planejamento da imagem — contrato a validar no backend

> **Substituído em 04/12/2026.** O Reload passou a seguir o código da referência e não apaga
> o planejamento. O frontend não envia mais este reset; o texto abaixo fica como histórico.

## Objetivo e ação esperada da equipe

O usuário confirmou que a ação Reload deve reiniciar todo o processo: remover a
calibração e as marcações, voltar à imagem original e permitir calibrar novamente.
O frontend/BFF implementa esse comportamento pelo PUT existente do plano. A equipe
de backend deve validar e, onde necessário, ajustar a substituição integral do
plano e a invalidação dos resultados e da revisão clínica descritas abaixo.

Este documento contém requisitos de reset completo. Ele complementa o checklist
[do histórico global](./backend-history-global.md); o reset não é uma operação de
undo/redo e o histórico anterior é descartado após confirmação.

## Verificação do contrato publicado em 30/11/2026

O [OpenAPI público](https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/openapi.json),
commit `afb90a5dc1f9f683e9a07784dbcbff66e1917304`, mantém o GET/PUT do plano
e os campos usados pelo reset. Não é necessário criar endpoint específico.
O schema não comprova a limpeza integral, atomicidade, invalidação de resultados
ou retorno da revisão clínica a DRAFT: esses itens continuam exigindo evidências
do checklist funcional. Não foram chamadas rotas clínicas nesta verificação.

Na nova publicação do mesmo dia, commit `407339c`, `viewer_state` já aparece
opcional/anulável no plano. Sua limpeza por `null` já integra o frontend/BFF,
conforme descrito em
[backend-viewer-state.md](./backend-viewer-state.md). Isso não homologa o reset
remoto; confirma apenas o contrato e a preparação local de envio do campo.

## Transporte

O navegador envia ao BFF o comando estrito:

```json
{ "kind": "plan-reset", "baseRevision": 8 }
```

Esse comando existe somente entre navegador e BFF, em
`PATCH /api/cases/{caseId}/images/{imageId}/plan/edits`. O BFF consulta a imagem e o
plano atual, valida identidade/revisão/bloqueios e usa uma única chamada ao PUT
upstream existente:

```text
PUT /api/v1/images/{image_id}/plan
{ base_revision: revisão atual, document: documento completo com inputs limpos }
```

Não é enviado `plan-reset` à API clínica. Não há endpoint novo presumido nem
alteração da revisão para zero. O arquivo original e a identidade da imagem são
preservados. O reset é uma nova revisão do plano existente.

## Estado final esperado

| Campo | Estado após reset |
| --- | --- |
| `calibration` | `null` |
| `objects` | `[]`, incluindo LINE, ANGLE, CIRCLE, TPLO e IMPLANT |
| `tplo`, `tplo_landmarks` | `null` |
| `radiographic_quality` | `null` ou avaliações padrão `NOT_ASSESSED`, sem notas |
| `additional_measurements_input` | Sem landmarks ou valores de referência; quando já presente, o BFF envia `{ landmarks: {}, reference_values: {} }` |
| `viewer_state` | `null`, limpo explicitamente no mesmo PUT de reset |
| `viewport`, quando presente | Defaults publicados: `zoom: 1`, `pan_x: 0`, `pan_y: 0` |
| `image_transform`, quando presente | `crop: null`, `rotation_degrees: 0` |
| Resultados derivados | Recalcular/inutilizar a partir do estado vazio; não conservar resultados antigos como resultados atuais |
| `clinical_validation` | `null` ou `DRAFT`, com as quatro confirmações falsas |
| Identidade, versão do schema e auditoria | Preservadas conforme as regras do backend |

O BFF remove do documento enviado os campos derivados
`additional_measurements`, `tplo_measurement` e `tplo_correction`, além dos
resultados dos objetos removidos e da transformação anterior. O backend decide
a representação oficial dos resultados indisponíveis após recalcular.

O BFF mantém `clinical_validation` e a auditoria recebidos no payload para não
forjar uma transição clínica ou apagar seu histórico. **O backend deve invalidar
a aprovação/confirmações antigas ao aceitar o reset, ou recusá-lo pela regra de
negócio aplicável.** O frontend exige `clinical_validation` ausente/`null` ou
`status: DRAFT` com `orientation_confirmed`, `image_quality_confirmed`,
`calibration_confirmed` e `anatomical_references_confirmed` falsos na confirmação.
Uma resposta que preserve aprovação ou confirmações antigas não conclui o fluxo.

Se a implementação atual trata omissão dos campos derivados/adicionais como um
patch que mantém os valores anteriores, ela precisa ser adequada à substituição
do documento e à invalidação do estado anterior. Não basta ocultar os dados no
frontend: PUT e GET posteriores devem devolver o planejamento reiniciado.

## Atomicidade, bloqueios e recuperação

- Comparar `base_revision` atomicamente: divergência retorna o conflito 409
  existente, sem remover parte dos dados. Um sucesso incrementa a revisão em 1.
- Validar permissões e regras de revisão clínica. O reset não contorna recusas
  `PLAN_SAVE_NOT_ALLOWED` ou `CLINICAL_VALIDATION_INVALID`.
- Objetos bloqueados impedem a gravação no BFF; ocultos e desbloqueados são
  removidos com os demais. Não tornar um objeto bloqueado removível por um caminho
  paralelo. Se o produto precisar de uma política diferente, alinhar explicitamente.
- Limpar as referências `selectedQuads` junto das linhas removidas, sem pares
  órfãos. Como o array final é vazio, não restam preferências entre objetos.
- Devolver documento persistido completo, nova revisão e timestamp no PUT. Um GET
  posterior deve recuperar os mesmos inputs vazios e o novo estado de revisão.
- Resposta perdida exige conferência GET. O frontend mantém o recibo, preserva os
  drafts para recuperação e não repete a escrita incerta às cegas.

## Checklist de aceite da equipe

- [ ] Resetar plano calibrado com todas as famílias de objetos e confirmar os
  campos vazios/defaults da tabela no PUT e no GET posterior.
- [ ] Confirmar invalidação de medições, simulação, qualidade e inputs adicionais.
- [ ] Confirmar que um plano aprovado ou pronto para revisão volta a `DRAFT` com
  confirmações falsas, preservando auditoria, ou retorna recusa explícita sem
  alterações parciais. Informar a regra de negócio adotada.
- [ ] Testar documento com objeto oculto e outro com objeto bloqueado.
- [ ] Testar revisão concorrente, erro de validação e falha de armazenamento sem
  gravação parcial; nova revisão deve ser exatamente a anterior + 1 no sucesso.
- [ ] Simular resposta perdida após commit e confirmar que GET permite reconhecer
  o reset sem segundo PUT.
- [ ] Reabrir a imagem e iniciar uma nova calibração sem dados antigos reaparecerem.

Retornar por item **atendido**, **requer ajuste** ou **não verificado**, com a
respectiva evidência. A validação de código/testes locais do frontend usa backend
sintético; não comprova essas garantias no serviço implantado. Nenhuma gravação
clínica remota foi executada nesta implementação.

O reset dos campos visuais aos defaults é separado das gravações visuais comuns.
A integração de `viewer_state` foi implementada a pedido do usuário em
30/11/2026, conforme a seção 6.2 do plano do visualizador.

## Integração com o novo estado visual

[backend-viewer-state.md](./backend-viewer-state.md) especifica a persistência
visual integrada ao frontend/BFF. O reset envia
`document.viewer_state: null` no mesmo PUT que limpa calibração e objetos.
Cancelar a fila visual e impedir que gravações antigas sobrescrevam o reset.

O comando e os schemas do frontend já incluem essa adaptação. A fila visual é
suspensa antes do reset e descartada após confirmação; câmera, filtros e histórico
locais são reiniciados. Um reset recusado mantém os ajustes anteriores e as ações
de recuperação. Os testes locais não homologam a invalidação clínica no serviço.
