# Persistência do quadrante escolhido entre linhas

## Objetivo

Permitir que o frontend grave e recupere o quadrante escolhido pelo usuário em
um cruzamento entre duas linhas de distância. O frontend calcula a geometria e
escolhe qual setor mostrar. O backend deve validar, armazenar e devolver essa
preferência, mantendo sua responsabilidade atual pelos resultados oficiais.

Não é necessário criar um serviço de cálculo de cruzamentos, um novo endpoint
ou aceitar uma cena serializada do Paper.js para atender a esta integração.

## Caminhos da API

Estender o documento que já trafega nestas rotas do backend:

- `GET /api/v1/images/{image_id}/plan`
- `PUT /api/v1/images/{image_id}/plan`

O PUT continua recebendo o corpo existente, com `base_revision` e `document`.
O BFF monta e envia o documento completo; não está enviando apenas o campo novo.
A resposta do GET e do PUT continua usando `image_id`, `revision`, `document`
e `updated_at`.

O novo campo pertence ao modelo `PlanLine`, dentro de `PlanDocument`:

`document.objects[i].selectedQuads`, somente quando `objects[i].type == "LINE"`.

## Campo a aceitar, persistir e devolver

```ts
type SelectedQuad = {
  otherLineId: string; // UUID de outra LINE do mesmo documento/imagem
  selected: 1 | 2 | 3 | 4;
};

type PlanLine = {
  // Todos os campos atuais permanecem.
  selectedQuads?: SelectedQuad[];
};
```

Os nomes `selectedQuads` e `otherLineId` são exatamente os usados pelo frontend,
incluindo maiúsculas/minúsculas. `selected` é um inteiro, não uma string ou
um ângulo em graus. O número é uma preferência de exibição; o servidor não deve
reinterpretá-lo ou substituí-lo pelo menor ângulo.

O campo é opcional para manter a leitura de planos antigos. Campo ausente ou
lista vazia significa ausência de preferências explícitas; o frontend usa o
quadrante 1 nesses pares. Não há necessidade de preencher dados antigos com
todas as combinações de linhas nem alterar `schema_version: 1` apenas para
adicionar este campo opcional.

## Exemplo do trecho `document.objects`

O exemplo abaixo mostra duas linhas com escolha do quadrante 2. É um recorte
do documento: calibração e demais campos existentes devem continuar no PUT.

```json
{
  "objects": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "type": "LINE",
      "start": { "x": 0.1, "y": 0.2 },
      "end": { "x": 0.9, "y": 0.8 },
      "label": "Linha 1",
      "visible": true,
      "locked": false,
      "selectedQuads": [
        {
          "otherLineId": "22222222-2222-4222-8222-222222222222",
          "selected": 2
        }
      ]
    },
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "type": "LINE",
      "start": { "x": 0.1, "y": 0.8 },
      "end": { "x": 0.9, "y": 0.2 },
      "label": "Linha 2",
      "visible": true,
      "locked": false,
      "selectedQuads": [
        {
          "otherLineId": "11111111-1111-4111-8111-111111111111",
          "selected": 2
        }
      ]
    }
  ]
}
```

A relação é recíproca: A referencia B e B referencia A, com o mesmo `selected`.
O frontend identifica o par pela ordenação dos UUIDs em minúsculas, de modo que
o número tenha uma interpretação estável ao recarregar ou recriar a cena.
O backend precisa preservar esse número, sem calcular os setores geométricos.

## Regras de gravação e validação

1. Aceitar `selected` somente como inteiro entre 1 e 4. Rejeitar campos
   desconhecidos dentro de uma entrada, UUID inválido e entradas duplicadas
   para a mesma `otherLineId`, comparando UUIDs sem distinguir maiúsculas.
2. A linha não pode referenciar a si mesma. `otherLineId` deve existir no
   documento final enviado e identificar outra `LINE` da mesma imagem.
   Uma linha criada no próprio PUT pode ser referenciada.
3. Validar a reciprocidade das preferências explícitas: se A referencia B,
   B deve referenciar A com o mesmo valor. O BFF já monta essas duas entradas;
   o backend pode rejeitar um documento assimétrico usando a validação existente.
4. Manter o limite atual de 500 objetos no plano. Cada linha admite no máximo
   499 entradas, sem duplicatas. O tamanho máximo aceito para o PUT completo
   deve considerar que as listas aparecem nas duas linhas de cada par.
5. Preservar as listas presentes no documento recebido ao mover linhas,
   recalibrar ou editar outros objetos/campos. O serializer não deve remover
   `selectedQuads` por ser um campo novo. O GET posterior deve devolver as
   mesmas preferências salvas.
6. Não exigir que as duas linhas estejam cruzando no momento da gravação.
   A escolha pode continuar armazenada enquanto uma linha é afastada e voltar
   a ser usada quando o cruzamento reaparecer. Ocultar uma linha também não
   remove a preferência.
7. Quando uma linha for excluída, remover suas referências nas listas das
   linhas restantes. O BFF já envia essa limpeza no documento completo.
   Não deixar referências órfãs em gravações feitas por outros consumidores.
8. Respeitar autenticação, organização/caso/imagem, permissões e bloqueios
   atuais. Uma alteração de quadrante modifica metadados de ambas as linhas;
   o frontend/BFF não permite essa alteração quando uma delas está bloqueada.
   Limpar uma referência órfã por exclusão não modifica a geometria restante.
9. Aplicar a atualização das duas listas atomicamente com o restante do
   documento. Manter a concorrência atual por `base_revision`: sucesso avança
   a revisão em exatamente 1; revisão divergente retorna o conflito existente
   `409 PLAN_REVISION_CONFLICT`, com `details.current_revision` quando disponível.
10. Dados inválidos devem usar a resposta de validação já adotada pela API,
    sem gravar parcialmente. Não retornar sucesso descartando silenciosamente
    `selectedQuads`. O PUT bem-sucedido precisa devolver o documento persistido,
    incluindo as duas entradas do par alterado.

Como o PUT recebe o documento completo, cada `selectedQuads` presente nele é a
lista completa daquela linha. Lista vazia representa nenhuma preferência
explícita nessa linha, observando a reciprocidade com as demais listas. Não
confundir essa semântica com a do comando parcial do navegador descrito abaixo.

## O que já está preparado no frontend/BFF

- O navegador usa `PATCH /api/cases/{caseId}/images/{imageId}/plan/edits`.
- Os comandos `distance-create` e `distance-update` aceitam `selectedQuads`
  opcional. Nesse comando interno, a lista é um patch dos pares alterados:
  omissão ou `[]` não apaga preferências existentes.
- O BFF lê o plano atual, verifica a revisão, mescla as escolhas nas duas
  linhas e envia o documento completo ao PUT do backend. Preferências de
  outros pares são preservadas.
- Essa semântica parcial não se aplica a uma restauração do histórico global.
  Ao aplicar um delta de histórico, o BFF deve restaurar o estado completo da
  lista da linha afetada; se o estado anterior não tinha `selectedQuads`, a
  restauração precisa limpar a lista atual no documento completo enviado ao
  PUT. O backend não recebe o patch parcial do comando de distância.
- A escolha integra o rascunho e o autosave existentes; alterações mais novas
  permanecem locais quando chega uma confirmação anterior.
- A confirmação compara os valores enviados com as duas entradas devolvidas.
  Se a API rejeitar ou descartar o campo, o frontend não confirma a escolha
  como salva; mantém o fluxo existente de erro/conferência.
- Ao carregar o plano, as escolhas vêm de `LINE.selectedQuads`. Não há mais
  uma fonte separada de quadrantes nas configurações locais de apresentação.
- A mudança apenas do quadrante mantém o comprimento oficial visível.
  O navegador não transforma ângulos/prévias locais em resultados oficiais.

## Estado conhecido do contrato publicado

Na nova consulta ao OpenAPI público em 30/11/2026, commit
`afb90a5dc1f9f683e9a07784dbcbff66e1917304`, o schema `PlanLine` já contém
`selectedQuads` opcional, como lista de até 499 itens `SelectedQuad`. Cada item
exige `otherLineId` com formato UUID e `selected` inteiro entre 1 e 4, sem campos
extras. Nomes, tipos e limites estão alinhados com esta solicitação. Esta
verificação substitui a observação anterior de ausência do campo no contrato.

As rotas `GET` e `PUT /api/v1/images/{image_id}/plan` continuam iguais; o PUT
recebe `base_revision` e o documento completo. A descrição do campo menciona
preferências recíprocas, mas o schema não comprova a validação de reciprocidade,
duplicatas, referências ao mesmo plano ou preservação no armazenamento.

O `PlanDocument` publicado limita `objects` a 500 entradas. O campo
`document.tplo` já aceita `TploPlanMetadata` ou `null`, então a restauração de
metadados TPLO ausentes não exige um campo novo no modelo público. O contrato
publicado não comprova, por si só, que o armazenamento e as respostas atuais
preservam campos novos: é necessário confirmar o round-trip do PUT seguido de
GET antes de declarar a integração homologada.

[OpenAPI público consultado](https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/openapi.json).
O código interno do backend e o round-trip clínico não foram inspecionados ou
executados nesta tarefa; portanto, uma migração de banco ou mudança de
persistência não é presumida. Se o plano já é armazenado integralmente como JSON,
talvez baste atualizar os schemas/serializadores; se ele é reconstruído a partir
de campos conhecidos, `selectedQuads` também deve entrar nessa reconstrução.

## Critérios de aceite da integração

- Salvar A/B no quadrante 2 e confirmar o mesmo valor nas duas linhas da resposta.
- Fazer novo GET/recarregar a página e recuperar a escolha 2.
- Mover A, editar uma terceira linha e recalibrar sem perder a preferência A/B.
- Afastar A de B e cruzá-las novamente, recuperando a escolha anterior.
- Excluir B e confirmar que nenhuma linha mantém referência ao seu UUID.
- Rejeitar escolhas fora de 1–4, referências inválidas, duplicadas ou assimétricas.
- Testar atualização com revisão antiga e garantir que nenhuma parte seja gravada.
- Continuar abrindo planos antigos sem `selectedQuads`.
- Confirmar que resultados oficiais continuam sendo produzidos pelo backend.

Status: preparação local do frontend/BFF concluída e campo publicado no contrato
do backend. Persistência e regras entre linhas ainda dependem do aceite funcional
acima. Não foi executada gravação remota nem homologado o round-trip contra o
backend nesta verificação.
