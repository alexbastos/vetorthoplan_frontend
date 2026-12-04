# Plano de implementação da orientação do paciente

Preparar o frontend para reproduzir o controle de orientação da cena observado
na referência: duas opções, uma única escolha por radiografia, disponível na
calibração e nas opções da imagem. A persistência usa o estado visual existente,
após a extensão do contrato descrita em
[backend-patient-orientation.md](./backend-patient-orientation.md).

Este documento é um handoff de implementação. O recurso ainda não foi implementado.
A UI e o estado local podem ser entregues antes do backend; a persistência remota
somente pode ser ativada quando o contrato estiver disponível.

## Comportamento comprovado na referência

| Ponto | Comportamento observado |
| --- | --- |
| Modelo | `sceneData.orientation`, com valores `left` e `right`; default `left`. |
| Calibração | Seção `Patient orientation`, silhueta e botões de seta esquerda/direita. Cada botão define explicitamente o valor correspondente. |
| Opções da imagem | Seção `Patient`, ação `Orientation` que alterna o mesmo estado, com seta indicando a opção atual. |
| Silhueta | `imageRight` aplica `scaleX(-1)`; `imageLeft` mantém a apresentação original. Transição CSS de 0,15 s e `pointer-events: none`. |
| Estado e histórico | O controle chama `setSceneProperties({orientation: value})`, atualiza a cena local e participa do histórico da cena. |
| Gravação | O fluxo normal mescla e serializa a cena no objeto da radiografia; não há uma gravação de pixels ou uma API de orientação demonstrada separadamente. |
| Implantes | A orientação é propagada a objetos de placa e participa da composição visual do SVG, junto da própria opção de flip do implante. |

`Mirror x-ray` é outro controle. A escolha de orientação não chama o espelhamento
da radiografia, não gira a câmera e não apaga marcações. Não deduzir, apenas pelos
nomes `left`/`right`, lateralidade operatória ou uma convenção anatômica adicional.

O bundle mostra o comportamento do cliente e a serialização enviada. Não contém
a implementação do backend da referência.

### Fonte para conferência pelo próximo chat

Anexo local fornecido pelo usuário:

```text
C:\Users\Gabriel\.codex\attachments\19416912-6cbe-45aa-9f67-1f971fc527a3\Texto colado.txt
SHA256: 7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344
```

Buscar trechos limitados, sem imprimir a linha minificada inteira:

- Defaults `AS`, contendo `orientation:"left"`.
- Validador `Ny`, que aceita apenas `left`/`right`.
- Componente `wee`, `btnLeftOrient`, `btnRightOrient`, `Patient orientation`.
- Ação `Orientation` no painel da imagem e `setSceneProperties`/`Ye`.
- Propagação `pO`, classe `Gp` e setter `sceneOrientation` para placas.
- Asset citado: `animal-orientation-black-ZLeaKeXS.svg`.

A folha de estilos consultada em 03/12/2026 confirmou as regras acima. Os nomes
minificados e hashes dos assets podem mudar. Conferir a direção intrínseca da
silhueta antes de definir a correspondência visual; o estudo identificou o flip
CSS, mas não documentou essa direção a partir do arquivo SVG.

## Limites e decisões para o nosso projeto

| Campo existente | Significado | Relação com o recurso |
| --- | --- | --- |
| `image_orientation_patient` | Seis números de orientação DICOM. | Não substituir nem converter automaticamente. |
| `tplo.laterality` | Lateralidade clínica `LEFT`/`RIGHT`. | Não vincular automaticamente. |
| `clinical_validation.orientation_confirmed` | Confirmação de revisão clínica. | Não marcar como confirmado ao clicar no controle. |
| `viewer_state.camera.mirrored` | Espelhamento da imagem. | Controle independente. |

Existe um `updateImageOrientation` nos adapters antigos. A implementação em
memória guarda lateralidade e projeção radiográfica; a implementação
`frontend-only` retorna `ORIENTATION_UNAVAILABLE`. Esse caminho não é uma
integração pronta para o novo controle.

Não há ferramenta de implantes/placas integrada no fluxo atual. Nesta entrega,
reproduzir o estado, os controles, a silhueta e o histórico. A integração futura
de implantes deverá consumir essa propriedade; não inventar efeito sobre TPA,
calibração ou medidas para dar uma consequência imediata ao controle.

A adaptação deliberada é o transporte: usar nosso `viewer_state`, writer e
controle de revisão, preservando o backend como fonte dos resultados oficiais.
Não copiar o PUT de radiografia nem a estrutura completa da cena da referência.

## Etapa 0 — Conferir o estado atual e fixar o contrato

1. Ler as instruções do repositório e conferir o diff existente. Preservar o
   trabalho em andamento, inclusive as correções de notificações e rotação.
2. Conferir os trechos da referência indicados acima. Separar o que foi observado
   do que é uma adaptação ao nosso contrato.
3. Adotar um tipo local `PatientOrientation = "left" | "right"`, uma propriedade
   local `patientOrientation` e o campo de transporte
   `document.viewer_state.patient_orientation`.
4. Default efetivo `left` para planos antigos ou sem estado visual. Um valor
   explícito inválido é incompatibilidade, não motivo para aplicar o default e
   salvar por cima.
5. Não criar endpoint, biblioteca de gestos, objeto Paper ou cálculo clínico para
   esta funcionalidade. HTML/CSS e os mecanismos atuais bastam para o controle.

## Etapa 1 — Estado compartilhado por radiografia

Usar `apps/web/src/features/cases/` como base para os caminhos abaixo.

- `hooks/use-image-display-settings.ts`: incluir o tipo, default e setter
  explícito. Compartilhar a mesma entrada de cache por caso/imagem entre os dois
  painéis; evitar dois estados React independentes.
- `lib/workspace-history.ts`: incluir a orientação nos snapshots visuais e no
  undo/redo, preservando os demais ajustes. O canal de display já captura ajustes
  locais; verificar seu funcionamento em vez de criar outra pilha.
- `components/case-image-workspace.tsx`: encaminhar o mesmo estado e permissões
  aos dois painéis, sem desmontar ferramentas ou alterar a seleção ao alternar.

Definir um valor idêntico ao atual não gera histórico nem intenção de gravação.
Trocar de imagem não deve transportar a orientação da anterior. Descarte de
alterações restaura o valor confirmado; o reset completo volta a `left`.

### Entrega local antes da API

Manter a emissão do campo novo desativada por uma configuração explícita de
ativação coordenada. Reaproveitar mecanismo existente se houver; não inferir
suporte pela ausência do campo, por tentativas que retornam 422 ou por um GET
bem-sucedido de plano antigo.

Enquanto desativada, a escolha fica no cache da sessão por imagem e no histórico
local. Não usar `localStorage` como persistência oficial, não marcar um salvamento
remoto como concluído e não gerar escritas visuais repetidas por uma propriedade
que ainda não pode ser enviada. Hidratações de câmera/filtros não devem apagar a
escolha local. Informar essa limitação na entrega; não criar toasts de progresso
ou sucesso para cada clique.

## Etapa 2 — Controles nos dois painéis

Criar um componente compartilhado, por exemplo
`components/patient-orientation-control.tsx`, com variantes de apresentação e
contrato pequeno: valor, mudança, desabilitado. Usar CSS Module quando necessário
e seguir [o sistema de design](./design-system-inventory.md).

1. Em `components/case-image-calibration-panel.tsx`, manter o espelhamento separado
   e acrescentar a orientação do paciente antes dos controles do marcador:
   silhueta, seta esquerda e seta direita com seleção explícita.
2. Em `components/case-image-options-panel.tsx`, incluir a seção do paciente e uma
   ação compacta para alternar `left`/`right`, refletindo imediatamente o mesmo
   valor da calibração.
3. Usar uma silhueta própria/licenciada em `apps/web/public/images/cases/`, com
   origem registrada quando aplicável. Reproduzir a interação e o flip da
   referência; não depender de um asset remoto em runtime. Não declarar a imagem
   idêntica à referência se for outra silhueta.
4. Aplicar a reflexão somente à silhueta. Não refletir o contêiner dos botões nem
   o canvas. Transição de 150 ms, respeitando redução de movimento.
5. Textos em `src/i18n/messages/pt-BR/cases.json` e `en/cases.json`, rótulo
   “Orientação do paciente”. Dar nome acessível aos botões e expor a seleção por
   `aria-pressed` ou pelo padrão de escolha já adotado no projeto. Silhueta
   decorativa, foco visível e navegação por teclado preservados.
6. Respeitar leitura apenas, exclusão/reset e demais bloqueios reais do fluxo.
   Escolher orientação não exige calibração concluída. Não bloquear o quadro
   durante uma gravação em segundo plano.

## Etapa 3 — Preparar a integração sem perder o novo campo

1. `schemas/image-plan-viewer-state.schema.ts`: aceitar a propriedade opcional
   `patient_orientation`, enum estrito, sem `null`. Manter `.strict()` e
   `version: 1`; não tornar todo o objeto permissivo.
2. `lib/workspace-viewer-state.ts`: revisar **todas** as construções de
   `{version, camera, display}`, incluindo `hydrate`, `restoreCamera`,
   `captureCamera`, captura de display e `cameraReset`. Centralizar composição
   ou preservar explicitamente a orientação. A hidratação deve ler o novo campo
   de topo; espalhar apenas `value.display` não o restaura.
3. Comparação/dirty/ACK: ausência do campo equivale a `left` para essa propriedade
   em estados visuais existentes. Não normalizar `viewer_state: null` para um
   objeto preenchido nem modificar o documento bruto recebido apenas ao lê-lo.
   Abrir um plano antigo não pode disparar gravação só por aplicar o default.
4. `schemas/image-plan-command.schema.ts`, `lib/image-plan-saving.ts` e
   `src/lib/server/image-plan-bff.ts`: preservar a propriedade nos comandos,
   merge, validação da resposta e recuperação. Manter `viewer-state-set` como
   comando interno do BFF; a API clínica recebe `{base_revision, document}`.
5. No modo integrado, incluir a orientação explícita ao montar um estado visual
   para escrita. Usar os gatilhos atuais e o writer compartilhado; clicar na seta
   consolida intenção local, sem criar um writer ou um PUT adicional dedicado.
6. Uma resposta de salvamento anterior não pode restaurar orientação antiga sobre
   a escolha mais recente. Preservar fila, coalescência, CAS e recuperação atual.
7. Reset completo envia `viewer_state: null`; filtros ou câmera restaurados
   isoladamente não devem resetar a orientação por acidente.

Não esconder falhas com casts, descarte de propriedades ou retry infinito. Não
enviar o campo novo ao backend antigo. A limitação conhecida de HTTP 422 na
gravação da rotação é outro diagnóstico e não será resolvida por essa adição.

## Etapa 4 — Ativar o contrato com a equipe de backend

1. Encaminhar [a especificação](./backend-patient-orientation.md).
2. Após publicação, conferir o OpenAPI efetivamente implantado e atualizar
   `docs/openapi/clinical-api.openapi.json`, sua proveniência/snapshot e os tipos
   de `packages/api-client` pelo fluxo de geração existente. Não editar o arquivo
   gerado manualmente nem registrar como publicado um contrato ainda proposto.
3. Preparar leitores compatíveis antes de o servidor devolver o campo para
   consumidores estritos. Coordenar a exposição pelo backend e a ativação do
   envio; confirmar persistência com PUT, GET e reabertura.
4. Não promover automaticamente escolhas temporárias de sessões antigas em
   detrimento de uma orientação remota já salva. Reabrir/hidratar de forma
   coordenada na ativação.

## Etapa 5 — Aceite manual e entrega

O usuário fará os testes funcionais e visuais. Não abrir abas, automatizar o
browser ou executar testes funcionais sem nova solicitação. Fazer a revisão
estática apropriada e entregar este roteiro:

- Plano antigo abre em `left`, sem escrita automática por causa do default.
- Setas selecionam a opção; clicar na opção atual não faz nada adicional.
- Os dois painéis permanecem sincronizados ao alternar entre eles.
- A silhueta muda; radiografia, câmera, marcações e medidas permanecem iguais.
- Girar, espelhar e alterar filtros não trocam a orientação do paciente.
- Undo/redo restaura a escolha sem alterar outros ajustes indevidamente.
- Imagens diferentes têm escolhas independentes; reset completo volta ao default.
- Leitura apenas não permite editar. O controle funciona por teclado.
- Antes do backend, nenhum request contém a propriedade nova e a entrega deixa
  claro que a escolha ainda é local.
- Após ativação, salvar/reabrir conserva `right`; salvar uma linha ou mover a
  câmera não apaga esse valor. Testar também `camera: null`.
- Cliques rápidos durante uma escrita não sofrem retorno a uma escolha antiga;
  conflito preserva a intenção local sem sobrescrever terceiros.

Ao concluir cada etapa, informar antes × depois, comportamento seguido da
referência, adaptação necessária ao nosso contrato e o que depende do backend.
Não anunciar persistência concluída antes do round-trip real homologado.
