# Persistência do estado visual da imagem — contrato para implementação

## Objetivo e entrega esperada

Salvar o enquadramento e os ajustes de exibição da radiografia para recuperá-los
quando a imagem for reaberta, inclusive em outro navegador ou dispositivo.
O estado visual pertence à imagem do plano, dentro da organização autorizada;
é compartilhado entre usuários que abrem esse mesmo plano. Preferências pessoais
por usuário ficam fora deste contrato.

A equipe deve implementar o campo e as regras descritas abaixo nos schemas de
entrada/saída, validação, armazenamento, leitura e atualização do plano. Depois,
deve devolver o contrato publicado e as evidências do checklist de aceite.
O contrato foi publicado e integrado ao frontend/BFF em 30/11/2026. A validação
técnica local usa backend sintético; persistência no serviço implantado e aceite
visual ainda dependem do teste autenticado do usuário.

O fluxo é: consolidar o estado visual local → salvar junto ao plano → confirmar
os valores devolvidos → recuperar os mesmos valores na próxima abertura. O servidor
armazena as propriedades; a aplicação reconstrói a câmera e os filtros.

## Verificação do contrato publicado em 30/11/2026

O [OpenAPI público](https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/openapi.json),
na nova publicação do commit `407339c1de073f4ea3cef2e68bcfd7ba0facc291`, já
declara `PlanDocument.viewer_state` opcional e anulável, com `ViewerState`,
`ViewerCamera`, `ViewerCenter` e `ViewerDisplay`. Essa publicação substitui a
observação anterior de ausência do campo no commit `afb90a5`.

Nomes, campos obrigatórios internos, modelos fechados, versão 1, espaço de
coordenadas, dimensões inteiras positivas, escalas positivas, centro sem limites
normalizados, rotação `[-180,180)` e filtros 0–200 estão alinhados com este
documento. `camera: null` é aceito pelo schema. A descrição documenta limpeza
por `null` e a restrição de omissão quando já existe estado salvo. O PUT também
passou a documentar HTTP 422 com `ErrorResponse`.

Não foram chamadas rotas clínicas. Persistência real, comparação com dimensões
originais, finitude/recíprocos, CAS e preservação da revisão clínica exigem teste
autenticado; o OpenAPI não comprova sua execução. Não foi identificada uma nova
lacuna de campos no contrato publicado.

O frontend/BFF agora aceita e preserva o campo com validação estrita, incluindo
planos antigos, `null` e `camera: null`. A incompatibilidade anterior do parser
foi corrigida sem descartar campos. O comando `viewer-state-set` usa o writer
compartilhado; gravações clínicas preservam a última visualização confirmada,
e o Reload envia `viewer_state: null` e invalida a fila anterior.

A câmera é restaurada após medição válida, com centro/escala absolutos e sem
reflexão duplicada. Filtros podem ser salvos antes de existir câmera mensurada.
Intenções clínicas têm prioridade; conflitos não recebem rebase automático.
Editor selecionado comprovadamente sem alterações acompanha apenas a revisão
do próprio ACK visual, sem mudar geometria ou seleção. Rascunhos alterados ou
parciais nunca são avançados para viabilizar a escrita visual.

O recibo local guarda a assinatura dos demais campos do documento durante a
gravação visual. Essa comparação também vale no GET de recuperação: a presença
do novo estado visual não basta para confirmar sucesso se dados clínicos foram
alterados indevidamente. Nenhuma cópia de resultado é enviada como resultado
oficial, restaurada pelo histórico ou persistida fora do plano do backend.

Snapshot, comparação e verificações desta consulta estão em
`tmp/backend-viewer-state-review-20261130/`. SHA-256 do OpenAPI:
`b5a412e364fedcee272b078c18f83030dae04666576c317ced62741be10214c5`.

## Campo e rotas

Adicionar ao `PlanDocument` existente:

```ts
type ViewerState = {
  version: 1;
  camera: {
    coordinate_space: "ORIGINAL_IMAGE_PIXELS";
    width_px: number;
    height_px: number;
    center: { x: number; y: number };
    scale: number;
    reference_scale: number;
    rotation_degrees: number;
    mirrored: boolean;
  } | null;
  display: {
    brightness: number;
    contrast: number;
    inverted: boolean;
  };
};

type PlanDocument = {
  viewer_state?: ViewerState | null;
};
```

As definições acima mostram apenas o campo novo; todos os campos clínicos atuais
continuam no documento. Usar exatamente os nomes, tipos e literais indicados.

Estender as rotas existentes:

- `GET /api/v1/images/{image_id}/plan`;
- `PUT /api/v1/images/{image_id}/plan`, com `{ base_revision, document }`.

A resposta mantém `image_id`, `revision`, `document` e `updated_at`. Não é necessário
criar endpoint separado, enviar cena serializada do Paper ou armazenar pixels
do canvas. O backend deve devolver `viewer_state` como objeto JSON, não como
string contendo JSON.

## Unidades e significado dos campos

| Campo | Regra |
| --- | --- |
| `version` | Inteiro literal `1`. Versão futura não reconhecida deve ser rejeitada. |
| `coordinate_space` | Literal `ORIGINAL_IMAGE_PIXELS`. |
| `width_px`, `height_px` | Inteiros positivos, iguais às dimensões da matriz original da imagem, nunca às da prévia. |
| `center.x`, `center.y` | Ponto da imagem original que aparece no centro do quadro. Eixo X cresce para a direita; Y cresce para baixo; origem no canto superior esquerdo. |
| `scale` | Escala absoluta: pixels CSS de tela por pixel da imagem original, antes da rotação/reflexão. `0.5` significa 0,5 pixel CSS por pixel original. |
| `reference_scale` | Escala-base sem margem, capturada na criação/reset da câmera. Permite recuperar o sistema de zoom utilizado pelos gestos sem reinterpretar `scale`. |
| `rotation_degrees` | Graus no sentido horário da tela, intervalo `[-180,180)`. Zero mantém a orientação original. |
| `mirrored` | Reflexão horizontal no eixo X da imagem, aplicada antes da rotação. |
| `brightness` | Número finito entre 0 e 200, em porcentagem; padrão 100. |
| `contrast` | Número finito entre 0 e 200, em porcentagem; padrão 100. |
| `inverted` | Booleano; padrão `false`. |

O centro pode ficar fora da imagem durante pan. Não usar o validador de pontos
clínicos normalizados `[0,1]` para esse campo e não limitá-lo às bordas.
Os valores são relativos à matriz original imutável da imagem identificada pela
rota, com arestas inclusivas de 0 a largura/altura quando o ponto estiver dentro
da imagem. A escala não usa milímetros, DPI da imagem ou devicePixelRatio.

`scale` e `reference_scale` devem ser finitos, maiores que zero e com recíproco
finito em ponto flutuante de 64 bits; `scale / reference_scale` também deve ser
finito. Rejeitar valores que tornem a transformação
não representável; não substituir o valor por outro. Centro e graus também devem
ser números finitos. Booleanos e strings numéricas não são números válidos.

Persistir os números sem arredondamento adicional. Não aplicar os limites
`[0.1,20]` de `viewport.zoom` nem `[-10,10]` de `viewport.pan_x/pan_y` a esse objeto.
Os limites nominais de interação são calculados pelo frontend conforme o quadro;
o armazenamento deve aceitar os estados válidos produzidos pela câmera,
inclusive o pequeno overshoot permitido durante a consolidação do zoom.

## Construção e restauração da câmera

Para uma imagem de largura `W`, altura `H`, quadro útil de largura `Vw` e altura
`Vh`, e margem inicial de 24 pixels CSS em cada lado:

```text
reference_scale = min(Vw / W, Vh / H)
initial_scale   = min((Vw - 48) / W, (Vh - 48) / H)
initial_center  = (W / 2, H / 2)
initial_rotation = 0
initial_mirrored = false
```

Esses cálculos são feitos pelo frontend quando há dimensões úteis para criar a
câmera. `reference_scale` fica constante durante a sessão, inclusive em resize;
resize conserva centro, escala absoluta e rotação. Um reset cria nova câmera
com as dimensões úteis atuais.

Quando `camera` vier preenchida do servidor, restaurar seus valores diretamente.
Não multiplicar a escala pelo fit do novo quadro, pela resolução da prévia ou
pelo DPR. Em uma tela menor, uma parte menor da imagem pode ficar visível; o
centro e a ampliação absoluta continuam os mesmos. Isso é preservação da pose,
não um novo ajuste automático à tela. O percentual relativo mostrado na interface
pode mudar porque depende do fit atual.

A ordem da transformação deve ser:

```text
screen(P) = (Vw / 2, Vh / 2) + scale × R(rotation) × F(mirrored) × (P - center)

F(false) = [ 1  0 ]       F(true) = [ -1  0 ]
           [ 0  1 ]                  [  0  1 ]

R(θ) = [ cos θ  -sin θ ]
       [ sin θ   cos θ ]
```

A câmera usa o centro final já capturado após a operação de espelhamento.
Ao restaurar `mirrored` e `center`, não espelhar o centro novamente.
Essa regra evita aplicar a mesma reflexão duas vezes.

A integração pode usar os seguintes valores derivados sem persistir duplicatas:

```text
reference_zoom = scale / reference_scale
relative_zoom  = scale / initial_scale_do_quadro_atual
```

O backend não precisa renderizar essas matrizes. Elas definem precisamente o
significado dos valores armazenados e o que deve permanecer igual no round-trip.

## Exemplo de corpo e verificação numérica

Em um PUT de documento completo, acrescentar este campo ao lado dos campos
clínicos atuais:

```json
{
  "viewer_state": {
    "version": 1,
    "camera": {
      "coordinate_space": "ORIGINAL_IMAGE_PIXELS",
      "width_px": 2000,
      "height_px": 1000,
      "center": { "x": 800, "y": 600 },
      "scale": 0.5,
      "reference_scale": 0.5,
      "rotation_degrees": 90,
      "mirrored": true
    },
    "display": {
      "brightness": 120,
      "contrast": 80,
      "inverted": false
    }
  }
}
```

Esse JSON é um fragmento de `document`, não um corpo completo de PUT.
Para um quadro de 1000 × 700 pixels CSS, o ponto original `P=(1200,650)` deve
aparecer em `screen(P)=(475,150)`. A inversa deve recuperar `P` sem alterar a
geometria persistida. Sem rotação nem espelhamento, com os demais valores iguais,
o mesmo ponto aparece em `(700,375)`.

## Ausência, defaults e compatibilidade

- Planos antigos sem `viewer_state` continuam válidos. Ausência ou `null` significa
  abrir com fit inicial, centro da imagem, rotação zero, sem espelhamento e filtros
  100/100/false. Não gravar esses defaults automaticamente ao simplesmente ler.
- `camera: null` permite guardar filtros antes de existir um quadro mensurado.
  Na abertura, calcular a câmera inicial e aplicar o `display` recebido.
- Quando `viewer_state` for objeto, exigir todos os campos internos especificados.
  Não completar silenciosamente um objeto parcial ou inválido e não aceitar
  propriedades desconhecidas.
- Para um PUT, campo ausente pode ser tratado como `null` somente quando o estado
  atualmente armazenado também estiver ausente/`null`. Se houver estado visual
  preenchido e o PUT omitir o campo, rejeitar com `VALIDATION_ERROR`: isso impede
  que um cliente antigo apague uma pose que não compreende. Limpeza intencional
  usa `viewer_state: null`.
- Se as dimensões originais ainda não estiverem disponíveis, permitir filtros com
  `camera: null`; uma câmera preenchida exige `IMAGE_DIMENSIONS_REQUIRED`, sem
  substituir as dimensões pelas da prévia.
- Dimensões divergentes da matriz original retornam `VALIDATION_ERROR`, sem escrita
  parcial. Se existir uma revisão estável da matriz no modelo interno, associar
  o estado a ela também. A matriz original deve manter identidade estável;
  substituição de pixels/orientação/dimensões exige limpar/inutilizar o estado.
  URL assinada, revisão do plano e tamanho da prévia não são identidade da matriz.
- Não reinterpretar valores legados de `viewport` como `viewer_state`. Não há
  migração numérica automática sem conhecer a base do zoom e os eixos originais.

Usar armazenamento que conserve o objeto completo. Se o plano for reconstruído
por uma lista de campos conhecidos, incluir `viewer_state` em todas as etapas
de reconstrução e serialização, além do DTO de entrada. Atualizar OpenAPI,
exemplos, testes e qualquer modelo usado pelo GET/PUT.

## Gravação, revisão e conflitos

Cada salvamento visual usa a mesma autorização de escrita do plano e o isolamento
por organização/caso/imagem. A nova propriedade não concede escrita a quem possui
somente acesso de leitura.

O PUT recebe o documento completo mais recente. Comparar `base_revision` de forma
atômica: no sucesso, salvar o estado inteiro e incrementar a revisão em exatamente
1; em divergência, retornar o conflito 409 `PLAN_REVISION_CONFLICT`, com o detalhe
`current_revision` conforme o contrato atual, sem gravar parte do documento.
Entrada inválida deve usar `VALIDATION_ERROR`, sem truncamento ou correção oculta.

Uma alteração exclusivamente em `viewer_state` deve preservar inputs, resultados
e validação clínica do plano. Não invalidar aprovação nem recalibrar por mover,
ampliar, girar visualmente ou alterar filtros. O backend deve comparar os inputs
clínicos para distinguir uma gravação visual de uma gravação clínica e aplicar
suas regras normais quando ambos forem alterados.

Edições clínicas devem preservar o último `viewer_state` confirmado quando não
houver uma alteração visual intencional. O backend continua responsável pelos
resultados oficiais. O objeto visual nunca participa do cálculo de medidas,
calibração, rotação clínica TPLO, revisão ou auditoria de decisões clínicas.

Não reutilizar `image_transform.rotation_degrees` para a rotação da câmera:
`image_transform` continua com sua semântica clínica/de processamento existente.
Não manter duas representações do enquadramento sincronizadas por aproximação.

A resposta do PUT e um GET posterior devem devolver os mesmos valores visuais
normalizados apenas conforme este contrato. Se a resposta se perder, o cliente
consulta GET e compara estado/revisão antes de decidir se o salvamento ocorreu.
Não repetir um PUT incerto sem conferência e não sobrescrever alteração de outro
usuário por rebase automático. Uma intenção mais nova aguarda resolução do recibo.

## Consolidação no frontend e responsabilidade do BFF

Esta seção define a integração implementada no frontend/BFF após a publicação
do contrato. Os itens abaixo permanecem como regras de comportamento:

1. Durante o gesto, atualizar somente a câmera/display local. Ao terminar pan,
   pinça, rotação, dial ou espelhamento, capturar uma pose coerente e consolidada.
   Nos controles de filtros, capturar o valor concluído no pointerup/keyup.
   No teclado, consolidar no keyup. No zoom contínuo, respeitar a consolidação
   existente de 500 ms. Não enviar uma requisição por frame/movimento.
2. Coalescer alterações visuais sucessivas em memória, mantendo a mais recente.
   Solicitar gravação no salvamento explícito, antes da saída controlada/troca de
   imagem, na perda de foco da janela e por um timer de 300.000 ms. Cada gatilho
   só grava se houver diferença em relação ao último estado confirmado. Encerrar
   um gesto consolida a intenção local; não exige uma requisição imediata.
   `beforeunload` também pode solicitar flush, mas não garante conclusão de uma
   requisição: não depender dele como única forma de salvar. Os gatilhos devem
   compartilhar a mesma fila, sem disparar gravações concorrentes.
3. Usar o writer compartilhado, com um comando estrito exclusivamente visual,
   contendo a revisão e o objeto completo. O BFF lê o plano atual, valida o
   comando e altera somente `document.viewer_state` antes do PUT existente.
4. Priorizar intenções clínicas: com gravação/recuperação clínica ou drafts clínicos
   pendentes, manter a última pose em memória e aguardar confirmação ou descarte.
   Não descartar drafts nem avançar suas revisões para viabilizar a escrita visual.
   Esse adiamento não impede a navegação local nem cria um rascunho clínico.
5. Após ACK de um estado anterior, manter a pose local mais recente e salvar a
   sucessora quando permitido. Um GET/ACK de medidas não deve reaplicar uma câmera
   antiga sobre o gesto atual. Restaurar o estado remoto na abertura da sessão,
   após confirmar identidade/matriz e medir um quadro válido.
6. Se o estado recebido for inválido/versão incompatível, não substituí-lo por fit
   e salvar por cima. Informar incompatibilidade e conservar a integridade dos
   dados. Resize/fullscreen não geram uma escrita só por mudar o tamanho do quadro.
7. Seleção, precisão transitória, chrome, ponteiros, timers, URL assinada e pilha de
   undo/redo não entram em `viewer_state`. As preferências locais de apresentação
   de cada medida também ficam fora desta entrega.

## Reset completo e dados clínicos

Ao acionar Reload, o comando de reset deve enviar explicitamente
`viewer_state: null` no documento completo. Cancelar a fila de persistência visual,
inutilizar callbacks/ACKs anteriores e limpar o histórico local ao confirmar o
reset, junto dos demais estados definidos em
[backend-plan-reset.md](./backend-plan-reset.md).

O reset deve limpar esse campo atomicamente com calibração e objetos, mantendo a
imagem original e avançando a revisão. Um PUT visual antigo com a revisão anterior
ao reset deve falhar por conflito; nunca pode ressuscitar o estado anterior.
O backend não recebe o nome do comando interno do navegador: a limpeza é expressa
pelo `null` enviado no documento.

Uma gravação visual comum preserva a revisão clínica; o reset geral continua
exigindo sua invalidação ou recusa conforme o contrato específico. Nenhuma dessas
ações transforma resultados locais em resultados clínicos oficiais.

## Sequência de implantação

1. Backend confirma o contrato, implementa validação/persistência, atualiza OpenAPI
   e executa o checklist em ambiente de integração.
2. Frontend/BFF atualiza os schemas estritos de leitura/escrita, preservação do
   documento, comando visual, writer, recuperação, hidratação da câmera e reset
   com `viewer_state: null`.
3. Coordenar a ativação da emissão do campo e da escrita visual. O frontend atual
   rejeita campos desconhecidos no documento; não começar a devolver esse campo
   em produção enquanto o consumidor não estiver preparado.
4. Homologar PUT → GET → reabertura antes de anunciar persistência remota entregue.

Não reativar o salvamento visual automaticamente a partir de uma fila anterior
a logout, troca de organização/imagem/matriz ou reset. O frontend já invalida
essas sessões e limpa o campo novo no reset. `beforeunload` permanece uma
tentativa sem garantia de conclusão; o usuário deve confirmar o salvamento
antes de uma recarga quando houver alterações visuais pendentes.

## Checklist de aceite e retorno da equipe

- [ ] Campo novo presente nos schemas, OpenAPI, serializadores, armazenamento e GET/PUT.
- [ ] Plano antigo continua legível; leitura não cria pose nem altera revisão.
- [ ] PUT e GET posterior preservam todos os valores do exemplo, sem arredondamento.
- [ ] Persistir centro fora da imagem, escala `0.01`, escala `50`, giros negativos
  e positivos e ambas as situações de espelhamento, sem clamps legados.
- [ ] Rejeitar zero/negativo/não finito em escala, versão desconhecida, dimensões
  divergentes, strings numéricas, booleanos numéricos e objetos incompletos.
- [ ] Verificar a projeção e a inversa numérica do exemplo, retrato/paisagem,
  preview reduzida, outro tamanho de quadro e DPR 1/2 sem alterar coordenadas.
- [ ] Salvar filtros sem câmera mensurada usando `camera: null`.
- [ ] Edição visual isolada preserva inputs/resultados e aprovação/auditoria clínica.
- [ ] Salvar uma medida e recalibrar sem perder o estado visual confirmado.
- [ ] Conflito CAS não grava nada e o sucesso avança uma revisão, mesmo em concorrência.
- [ ] Resposta perdida é reconhecida por GET, sem segundo PUT indevido.
- [ ] PUT que omite estado visual previamente preenchido é recusado; `null` limpa.
- [ ] Reset limpa estado visual e clínico atomicamente; gravação visual antiga não
  ressuscita nenhum deles. Reabrir começa no fit e solicita nova calibração.
- [ ] Isolamento entre organizações/imagens e controle de acesso de leitura/escrita.
- [ ] Ativação coordenada com os schemas do frontend/BFF e aceite de reabertura real.

Retornar cada item como **atendido**, **requer ajuste** ou **não verificado**, com
evidência de teste. Informar eventuais restrições antes de mudar unidades, limites,
semântica de omissão/null ou permissões. O contrato não deve ser adaptado por
truncamento silencioso ou descarte de campos.

Base local para integração: `lib/viewer-camera.ts`, `lib/viewer-camera-store.ts`,
`hooks/use-image-display-settings.ts` e `schemas/image-plan.schema.ts`, todos em
`apps/web/src/features/cases/`. Esta entrega é documental: não executa gravação
remota nem habilita persistência visual no frontend.
