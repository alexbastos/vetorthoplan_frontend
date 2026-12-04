# Persistência da orientação travada de uma linha

## Objetivo e estado atual

Guardar a preferência de interação que mantém a orientação de uma `LINE`
durante o arraste de suas pontas. O comprimento continua ajustável. O arraste
pelo corpo fica desabilitado; a translação explícita por teclado permanece
disponível. O frontend faz a projeção geométrica com Paper.js e envia as
coordenadas normais de `start` e `end` quando a geometria realmente muda.

Hoje a opção está em `ImageDisplaySettings.lockedLineAngles`, indexada por
UUID da linha e isolada no QueryClient da organização/caso/imagem. Sobrevive
à navegação e à remontagem do workspace nessa sessão. Não é enviada à API
nem sobrevive à recarga completa da aplicação ou a outro dispositivo.
Essa adaptação evita enviar um campo que o contrato atual não aceita.

## Campo a adicionar ao contrato do backend

Adicionar ao modelo `PlanLine`, em `document.objects[i]` quando `type == "LINE"`:

```ts
type PlanLine = {
  // Campos atuais preservados.
  lockAngle?: boolean;
};
```

Nome exato: `lockAngle`. Campo omitido equivale a `false`, permitindo ler
documentos anteriores sem migração obrigatória. Aceitar somente booleano;
rejeitar strings, números e `null`. Não reutilizar `locked`: esse campo tem
semântica de bloqueio integral de edição e deve continuar independente.

Exemplo de objeto dentro do documento completo:

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "type": "LINE",
  "start": { "x": 0.2, "y": 0.2 },
  "end": { "x": 0.8, "y": 0.8 },
  "label": null,
  "visible": true,
  "locked": false,
  "lockAngle": true
}
```

## Rotas existentes

- `GET /api/v1/images/{image_id}/plan`: devolver o campo armazenado em cada LINE.
- `PUT /api/v1/images/{image_id}/plan`: aceitar, validar e persistir o campo no
  `document` recebido, usando o `base_revision` e o controle de concorrência já
  existentes. Devolver o campo na resposta confirmada, junto de `image_id`,
  `revision`, `document` e `updated_at`.

Não é necessário um endpoint novo ou um cálculo de orientação no servidor.
Preservar a preferência em gravações de calibração, visualização, outras
medidas e demais operações que mantenham o objeto. Uma alteração somente da
preferência usa o mesmo controle de revisão, sem alterar `start`, `end`,
`selectedQuads`, calibração ou resultados oficiais. Ao remover o objeto, sua
preferência é removida com ele. Uma LINE nova começa com `false` quando o
campo estiver ausente; não herdar o valor de outra linha por proximidade.

`lockAngle` é uma preferência de interação, não autorização nem uma condição
de validade clínica. O servidor não deve rejeitar uma geometria apenas por
ela ter outra orientação com essa flag ativa. As validações atuais de
permissão, imagem, UUID, coordenadas, comprimento não nulo e `locked` continuam
valendo. Os resultados oficiais continuam calculados a partir das coordenadas
e da calibração já existentes.

## Integração do frontend após disponibilização do backend

Esta etapa ainda precisa ser feita quando o campo for publicado:

1. Acrescentar `lockAngle` aos schemas de leitura/entrada de LINE e aos tipos
   gerados da API, com omissão compatível com documentos antigos.
2. Integrar a preferência ao writer já existente. Estender os comandos do BFF
   de distância ou criar uma alteração de preferência dedicada, preservando
   geometria e serializando as escritas por imagem com `baseRevision`.
3. Hidratar o estado por linha a partir do documento confirmado. Tratar
   escolhas locais mais recentes durante o ACK pelo mesmo princípio usado
   nas medidas, evitando que uma resposta antiga restaure um estado anterior.
4. Incluir a preferência na confirmação do comando, undo/redo e recuperação;
   remover a dependência exclusiva da lista local `lockedLineAngles`.
5. Validar GET/PUT/reabertura, omissão do campo em planos antigos, isolamento
   de imagens e organizações, conflito de revisão e preservação em operações
   que não alteram a preferência.

O frontend atual deliberadamente não ativa essa escrita antes de o backend
aceitar e devolver o campo. A interação gráfica já funciona com o contrato
clínico existente.
