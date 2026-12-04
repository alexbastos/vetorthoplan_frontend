# Pendências do backend: salvamento consolidado

Nota de acompanhamento, a rever ao final da reestruturação do salvamento
([plano](./workspace-saving-restructure-plan.md)). Nada aqui foi enviado à equipe
de backend. Não há pedido de endpoint novo: o PUT `/api/v1/images/{image_id}/plan`
continua recebendo `{base_revision, document}`.

O contrato correto é o do backend de homologação, em
`https://90u8x9culb.execute-api.us-east-2.amazonaws.com/docs`, guardado em
`docs/openapi/clinical-api.openapi.json`. Eventuais ajustes serão feitos sobre ele.

## A confirmar no ambiente de desenvolvimento

| # | O que confirmar | Por que importa | Situação |
| --- | --- | --- | --- |
| 1 | Um PUT aceita criar, alterar e excluir vários objetos junto de `viewer_state` e `tplo_landmarks`. | O frontend passa a enviar tudo o que está pendente de uma vez. | Só testado com respostas simuladas |
| 2 | O conjunto é gravado por inteiro em uma única revisão, ou recusado por inteiro. | Uma gravação parcial deixaria o quadro diferente do servidor. | Só testado com respostas simuladas |
| 3 | `selectedQuads` pode referenciar linhas criadas no mesmo documento. | O médico pode criar duas linhas e escolher o quadrante antes de salvar. | Só testado com respostas simuladas |
| 4 | Campos não alterados voltam iguais, e mudança só visual não altera dados clínicos. | O BFF trata a resposta como incerta se geometria, referências ou escala se perderem. | Só testado com respostas simuladas |
| 5 | `viewer_state` com rotação decimal é aceito. | Houve uma recusa 422, mas na API consultada em 02/12/2026, que não é a correta. Não é um defeito conhecido do backend certo. | A confirmar no ambiente do snapshot de 30/11 |

## Ajustes a pedir

Nenhum até o momento.
