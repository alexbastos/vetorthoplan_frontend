# Complemento dos ajustes de persistência

Na nova verificação do OpenAPI publicado em 30/11/2026, commit `407339c`,
`selectedQuads` e `viewer_state` já aparecem corretamente no contrato.
A pendência de publicação dos campos foi resolvida, e a integração visual no
frontend/BFF foi implementada. Falta o teste autenticado de persistência no
ambiente implantado, que será feito pelo usuário.

## 1. Persistência visual — contrato publicado

O contrato já inclui `document.viewer_state` opcional e anulável, com leitura e
gravação pelos GET/PUT existentes de `/api/v1/images/{image_id}/plan`.

O campo deve armazenar:

- `version: 1`;
- `camera`: dimensões originais, `coordinate_space: "ORIGINAL_IMAGE_PIXELS"`,
  `center`, `scale`, `reference_scale`, `rotation_degrees` e `mirrored`;
- `display`: `brightness`, `contrast` e `inverted`.

Persistir e devolver os mesmos valores para recuperar enquadramento, giro,
espelhamento e filtros ao reabrir a imagem. São propriedades visuais: alterações
exclusivamente nesse campo devem preservar os dados e a revisão clínica.
O Reload deve permitir limpar esse estado com `viewer_state: null`, junto do
reset do plano, na mesma gravação.

Implementar as unidades, validações e compatibilidade definidas em
[backend-viewer-state.md](./backend-viewer-state.md). Não substituir esse campo
pelos campos legados `viewport` ou `image_transform`.

## 2. selectedQuads — validação pelo frontend

O schema já está publicado e alinhado. Vamos verificar a persistência e as
validações diretamente na API autenticada, usando uma imagem de teste.
Não há nova solicitação de implementação ou de relatório para esse campo neste
momento. Caso seja encontrada uma falha, encaminharemos a reprodução específica
à equipe. As regras esperadas estão em
[backend-selected-quads.md](./backend-selected-quads.md).

Não é necessário enviar relatório de checklist. Não há nova solicitação de
campos neste momento. O frontend está integrado e o usuário fará a validação funcional;
eventuais falhas serão encaminhadas à equipe com reprodução específica.
