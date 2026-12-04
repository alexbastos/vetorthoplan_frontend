# Recusa 422 ao salvar a rotação da visualização

Investigação em 02/12/2026. A imagem gira no frontend, mas a API recusa o
salvamento automático da visualização. A resposta recebida pelo navegador foi:

```json
{"error":{"code":"VALIDATION_ERROR","retryable":false,"uncertain":false}}
```

## Requisição observada

`PATCH /api/cases/{caseId}/images/{imageId}/plan/edits`

Corpo fornecido pelo usuário, preservado sem arredondamentos:

```json
{
  "kind": "viewer-state-set",
  "baseRevision": 206,
  "viewerState": {
    "version": 1,
    "camera": {
      "coordinate_space": "ORIGINAL_IMAGE_PIXELS",
      "width_px": 2368,
      "height_px": 1013,
      "center": {
        "x": 985.7778157076291,
        "y": 704.5791607990889
      },
      "scale": 0.3234797297297297,
      "reference_scale": 0.34375,
      "rotation_degrees": 132.436229788535,
      "mirrored": false
    },
    "display": {
      "brightness": 100,
      "contrast": 100,
      "inverted": false
    }
  }
}
```

## Evidências confirmadas

- O JSON passa pelos schemas atuais do frontend/BFF.
- O OpenAPI público foi consultado em 02/12/2026 em
  `https://bwtp7pm5pc.execute-api.us-east-1.amazonaws.com/openapi.json`.
  Ele informa versão `0.9.0`, branch `master`, commit
  `407339c1de073f4ea3cef2e68bcfd7ba0facc291`.
- Nesse contrato, `rotation_degrees` é `number`, com mínimo inclusivo `-180`
  e máximo exclusivo `180`. A rotação decimal informada é válida. As dimensões
  são inteiros positivos; as escalas são positivas; centro e filtros respeitam
  os tipos e limites publicados.
- O controle circular altera a câmera. A operação visual do BFF preserva
  as coordenadas e os dados clínicos existentes.
- A flag local de orientação travada (`lockedLineAngles`) não entra nessa
  requisição; o campo proposto `lockAngle` também não entra nela.
- Uma execução local com transporte sintético confirmou que esse comando
  chega ao writer do BFF e pode ser confirmado com HTTP 200. Isso verifica o
  frontend/BFF, não a aceitação pelo backend implantado.

## Caminho até o backend

O BFF lê a imagem e o plano atuais, confere `baseRevision` e monta:

```ts
PUT /api/v1/images/{image_id}/plan
{
  base_revision: 206,
  document: {
    ...documentoConfirmadoLidoDaAPI,
    viewer_state: corpoAcima.viewerState
  }
}
```

Portanto, uma alteração exclusivamente visual também submete o documento
completo à validação do backend. Sem esse documento e os detalhes originais
da recusa, não é possível distinguir uma validação adicional de `viewer_state`
de uma rejeição de outro campo já existente no plano.

## O que a equipe de backend precisa verificar

1. Localizar a sequência GET da imagem, GET do plano e, se os dois forem
   aceitos, PUT do plano para a imagem do caso em questão. Identificar qual
   chamada retornou 422. Para o PUT, o `base_revision` esperado é `206`.
   Obter o corpo original da recusa e a regra ou exceção que a produziu.
   O BFF atualmente reduz erros 400/422 ao código público e não devolve os
   detalhes da validação ao navegador.
2. Conferir o `document` completo efetivamente recebido, especialmente
   `viewer_state.camera`, contra o modelo e os validadores implantados.
   Confirmar que o serviço em execução aceita o contrato publicado e números
   decimais em `rotation_degrees`, sem exigir apenas ângulos inteiros ou retos.
3. Se `viewer_state` for aceito isoladamente, identificar o campo ou a regra
   do restante do documento que está causando a recusa. Preservar os dados
   clínicos; não eliminar campos para fazer uma gravação visual passar.
4. Devolver o caminho do campo e o identificador da regra que falhou para
   permitir a correção específica, sem incluir dados clínicos nos logs de
   diagnóstico compartilhados.

Não foi comprovada a regra exata que produziu o 422. Nenhuma requisição clínica
autenticada foi repetida nesta investigação, e nenhuma alteração no produto
foi feita para contornar a recusa. O cenário foi registrado em
`apps/web/test/image-plan-viewer-state.test.mjs`, incluindo o mapeamento de
uma recusa 422 simulada para a resposta pública observada.

## Comparação com o bundle da referência

Revisão estática do arquivo `Texto colado.txt` fornecido pelo usuário
(SHA-256 `7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`).
Os offsets abaixo são posições de caracteres do bundle, não números de linha.

### Controle e consolidação da rotação

Em `lIe`, aproximadamente no offset 2511700, o dial calcula a direção do
ponteiro por quadrantes, usando `atan(abs(x) / abs(y))`. Aplica o resultado a
`K.view.rotation` durante o movimento e, no `mouseup`, chama
`setSceneProperties({ rotation: K.view.rotation })`. Não há arredondamento
do ângulo nesse encerramento.

Nosso `viewer-toolbar.tsx` usa `atan2(x, -y)`; `viewer-camera.ts` normaliza
o resultado para `[-180, 180)`. As direções são equivalentes módulo 360.
O encerramento chama `cameraController.settle`, que registra a câmera e
captura o estado visual local. Não foi encontrada uma divergência nessa
matemática que explique o valor decimal recusado.

### Lacuna identificada antes do alinhamento dos gatilhos

Em `Yk`, aproximadamente no offset 3096200, há monitoramento da saída do
ponteiro da região do canvas e listeners `mouseenter`/`mouseleave`; estes
últimos usam debounce de 500 ms e deixam de salvar se o ponteiro retornou.
Existem também caminhos de blur, descarregamento, visibilidade e intervalo,
mas sua ativação depende do ramo de plataforma: o caminho web com
monitoramento de `mousemove` retorna seu cleanup antes de registrar esses
outros listeners. A existência desses listeners no bundle não significa
que todos estejam ativos ao mesmo tempo no navegador.

Na implementação anterior ao ajuste descrito abaixo,
`use-measurement-autosave.ts` recebia a atividade do
viewport e agenda gravação ao sair. Já `use-viewer-state-lifecycle.ts`
conecta a câmera apenas a blur, beforeunload e intervalo de cinco minutos,
além dos fluxos explícitos de navegação/recuperação. Os eventos de saída
do viewport em `case-image-viewer.tsx` alcançam os editores de medidas,
não o controlador de estado visual. `captureCamera()` agenda processamento,
mas esse processamento só envia se uma gravação já tiver sido solicitada.

Portanto, a reprodução do ciclo de salvamento da visualização estava
incompleta. Essa diferença explicava o momento de envio e a possibilidade
de alterações visuais permanecerem pendentes; não explica a validação 422.

### Recurso e conteúdo enviados

A referência mantém alterações locais de `sceneData`, mescla-as ao raio-X
em cache, serializa a cena e faz `PUT /xrays/{id}` com o objeto resultante
(aproximadamente offset 1159250). Não se trata de uma requisição contendo
somente o ângulo. O backend dessa referência não foi fornecido; o bundle
não demonstra quais validações o servidor executa.

Nossa adaptação grava `viewer_state` junto do documento do plano na rota
existente do backend. Isso preserva nosso contrato, mas submete a gravação
visual ao caminho de validação do plano completo. É uma diferença de
arquitetura, não evidência suficiente de erro em qualquer um dos lados.

Por fim, `mapStatus()` em `image-plan-bff.ts` elimina os detalhes originais
das recusas 400/422. O diagnóstico precisa recuperar, no servidor, o passo
que falhou e o caminho/regra de validação, sem expor dados do paciente na
notificação. Corrigir o ciclo de eventos e identificar a regra da recusa
são trabalhos independentes. Nenhuma implementação do produto foi alterada
nesta comparação.

## Alinhamento implementado após o diagnóstico

Os quatro pontos foram alinhados no frontend, mantendo o contrato vigente:

1. `rotationFromDialOffset()` em `viewer-camera.ts` reproduz o cálculo por
   quadrantes. `viewer-toolbar.tsx` o usa durante o movimento do dial.
   A origem sem direção e entradas não finitas são ignoradas. A direção é
   normalizada somente na câmera para o intervalo da API, sem arredondar
   a rotação decimal.
2. O movimento continua no canal local `ViewerCameraPresentation` e na
   projeção que alimenta o raster e o Paper. Ao terminar, o caminho existente
   `settle()` consolida a câmera, registra o histórico e captura `viewer_state`.
   A confirmação de rede não reposiciona a câmera nem altera pontos clínicos.
3. `useViewerStateViewport()` conecta a câmera à região real do viewport,
   independentemente da ferramenta selecionada. A saída agenda gravação em
   500 ms; retorno cancela o agendamento. O monitoramento geométrico de
   `pointermove` também detecta saída durante pointer capture. Se houver
   interação, edição clínica ou indisponibilidade de rede, o gatilho aguarda
   a disponibilidade do writer e continua cancelável pelo retorno ao quadro.
   Limpeza e troca de imagem removem listeners, timer e assinatura do estado.
   O ciclo global mantém blur, beforeunload e intervalo de cinco minutos,
   acrescentando visibilidade oculta. São proteções aplicadas explicitamente
   no nosso navegador; não reproduzimos o retorno antecipado do efeito da
   referência que impede alguns listeners de coexistirem. Beforeunload usa o
   transporte existente e não constitui garantia de entrega ao fechar a aba.
4. A mesclagem e o envio completo já estavam presentes e foram preservados:
   o BFF lê o plano confirmado, aplica apenas `viewer_state` e envia
   `{ base_revision, document }` para `PUT /api/v1/images/{image_id}/plan`.
   Mantemos CAS, dados clínicos e resultados oficiais. Não serializamos os
   itens gráficos do Paper como substitutos do documento clínico, nem
   criamos uma rota `/xrays` incompatível com nossa API.

O teste `apps/web/test/viewer-visual-autosave.test.mjs` exercita o dial,
os hooks, o controlador real e a mesclagem do BFF com transporte sintético.
Confere cancelamento por retorno, saída durante captura, encerramento da
interação, gatilhos globais, isolamento entre imagens, leitura sem escrita e
preservação local diante de 422. A recusa do backend implantado continua
dependendo da identificação da regra original; esse alinhamento não a
contorna e não exige campos ou endpoints novos.

### Dial: botão girado e eventos de mouse — 03/12/2026

Após nova comparação com `oIe` e `lIe` do bundle, o dial foi alinhado em
dois pontos solicitados pelo usuário:

- Antes, um elemento interno recebia `transform: rotate(...)`. Agora a
  transformação é aplicada ao próprio botão, com o marcador como filho fixo.
- Antes, o arraste usava Pointer Events e pointer capture. Agora `mousedown`
  no botão instala os listeners de `mousemove` e `mouseup` na janela;
  o encerramento os remove e consolida a câmera local.

Os recursos existentes de teclado, interrupção por blur/visibilidade,
recarga, troca de imagem e autosave foram preservados. O ângulo do botão
continua vindo da câmera comum que projeta a radiografia no Paper.
Não foram alterados o contrato da API nem os resultados clínicos.

A verificação considera o `getBoundingClientRect()` do botão já girado:
a caixa delimitadora aumenta, mas o cálculo continua tomando seu centro.
Foi testado o retorno à direção superior depois de várias rotações,
incluindo um pequeno desvio próximo de zero. A tolerância de verificação
é numérica, sem arredondar o ângulo nem acrescentar encaixe automático.

Passaram 28 testes direcionados de câmera/apresentação, dial, autosave e
integração do visualizador, além da checagem TypeScript e do lint direcionado
com parser TypeScript explícito. Essa mudança não foi apresentada como
correção comprovada do caso visual relatado nem da recusa 422: o dial
permanece contínuo, como no trecho da referência analisado.

### Revisão de CSS e teclado — 03/12/2026

O usuário forneceu o HTML do nosso botão em dois estados:

```text
Original:              transform: rotate(0deg);         aria-valuenow="0"
Retorno visual:        transform: rotate(-1.30195deg);  aria-valuenow="-1.3"
```

Esses valores demonstram que o retorno relatado não chegou a zero. Não são
evidência de botão em zero com imagem ainda inclinada. A hipótese anterior
de dificuldade de posicionamento visual passou a ter um valor observado;
isso não autoriza afirmar que toda a interação replica integralmente a referência.

A consulta ao CSS público servido por `https://app.vpop-pro.com` confirmou
diferenças que não tinham sido verificadas na comparação anterior:

- `._circleDial_pumpm_676`: flex alinhado ao topo, largura de 80%, padding
  zero e margem vertical de 2 px. O pseudo-elemento `:after` usa
  `padding-top: 100%` para formar o círculo.
- `._circleDialHandle_pumpm_687`: largura/altura de 16 px e margem superior
  de 10%, com distribuição horizontal pelo flex do botão.
- O nosso marcador anterior usava 12 px, posicionamento absoluto e topo
  fixo de 4 px. O botão tinha tamanho fixo de 48 px.

A geometria foi substituída por essas regras em
`viewer-rotation-dial.module.css`, mantendo as cores do projeto e a
transformação no próprio botão. O componente agora usa botão nativo, sem
`role="slider"`, e expõe `data-rotation-degrees` com a rotação da câmera.
O tooltip inclui o valor atual. Não foi acrescentado encaixe em zero.

Outra diferença comprovada era o tratamento local das quatro setas como
rotação. Ele foi removido do dial. O visualizador usa agora o mesmo caminho
de comandos de câmera com o foco no quadro ou nesse botão: setas deslocam
a imagem na direção correspondente, em pixels de tela; vírgula/ponto
controlam a rotação. O comando de pan deixou de inverter o delta de tela
das setas. A consolidação continua ocorrendo ao liberar as teclas pelo
ciclo já existente. Os atalhos de edição das marcações mantêm sua seleção
e seu próprio caminho de interação.

O usuário solicitou validação manual e pediu para não usar suas abas.
Não foram executados testes funcionais nem automações de navegador nesta
rodada. Foi feita checagem estática TypeScript, sem erros, e os harnesses
existentes foram atualizados para a semântica de botão e os atalhos atuais,
sem execução. A validação visual do retorno permanece com o usuário.

### Ajuste de retorno e redução de notificações — 03/12/2026

Após o usuário confirmar as setas e relatar que a troca de CSS não resolveu
o retorno visual, foram aplicadas três alterações adicionais:

- O marcador branco voltou a 12 × 12 px, conforme a preferência do usuário.
- Foi acrescentado encaixe em zero ao terminar um arraste de mouse do dial
  com rotação final entre −2° e +2°. Esse é um comportamento deliberadamente
  adaptado para a UX do projeto, não encontrado no bundle da referência.
  A câmera recebe 0° antes da consolidação, alinhando botão, projeção e
  estado visual a salvar. Apenas clicar para focar, girar por teclado,
  interrupções de ciclo de vida e ângulos fora dessa faixa não são ajustados.
- Estados rotineiros da visualização (dirty, saving e waiting) deixaram de
  gerar Sonner. Incompatibilidade, falha, conflito e gravação incerta
  continuam gerando aviso, com duração limitada. O progresso de reset também
  deixou de gerar toast separado. Recuperação continua no menu do quadro;
  não foram adicionadas ações aos toasts nem ocultadas recusas da API.

Essas alterações não resolvem a causa do 422 e não modificam seu tratamento
no transporte. O usuário mantém a validação funcional manual; os arquivos
de testes existentes foram apenas alinhados à nova política de notificações.

### Exemplo de simplificação do HTML — 03/12/2026

O dial foi adotado como exemplo para a revisão estrutural do projeto.
Os estilos estáticos, incluindo foco/hover/active/disabled, ficaram no CSS
Module. O atributo de diagnóstico `data-rotation-degrees` e o tooltip
extenso foram retirados, junto das props usadas apenas para sua formatação.
Continuam `aria-label`, o marcador decorativo com `aria-hidden`, o
identificador funcional `data-viewer-rotation-dial` e o `transform` dinâmico.
Os harnesses existentes passaram a ler a transformação renderizada.

O antes/depois e os critérios para replicar esse padrão estão em
`docs/design-system-inventory.md`, seção “Padrão de HTML/JSX conciso”.
Esta etapa preserva o comportamento de rotação, teclado e salvamento.
