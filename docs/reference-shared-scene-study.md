# Estudo da cena compartilhada e composição de ferramentas no VPOP

Investigação de 03/12/2026 do bundle fornecido pelo usuário. O objetivo é entender
como várias ferramentas coexistem, como a seleção muda e como operações
relacionadas são coordenadas, para orientar a revisão do nosso planejamento.

**A referência organiza o trabalho principalmente por objetos de uma cena
compartilhada, com seleção contextual.** O menu cria objetos; o painel acompanha
o objeto selecionado; o restante do planejamento continua na cena. Há também
procedimentos com etapas e bloqueios temporários, especialmente nos recortes.

Essa organização explica a composição mais livre observada pelo usuário. Ela
não implica várias ferramentas editando simultaneamente, associação automática
entre qualquer objeto ou ausência de fluxos especializados. O LBL, por exemplo,
é uma ferramenta especializada com regras próprias.

## Fontes e alcance da verificação

Fonte principal, fornecida pelo usuário:

```text
C:\Users\Gabriel\.codex\attachments\19416912-6cbe-45aa-9f67-1f971fc527a3\Texto colado.txt
SHA256: 7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344
```

O bundle foi analisado estaticamente. As declarações relevantes foram extraídas
com o parser TypeScript e formatadas sem executar o JavaScript da referência.
Extratos, scripts e manifesto de posições ficaram em `tmp/reference-scene-study/`.
O documento registra os resultados necessários para retomar o estudo sem esse
diretório temporário.

Para o handoff, foi preservada também uma cópia integral de hash idêntico em
`tmp/reference-scene-study/original-reference.js`. O README dessa pasta indica os
extratos para começar a leitura. Esses arquivos existem na cópia de trabalho e
são ignorados pelo Git; para outro clone/worktree/computador, transferi-los
separadamente. Os documentos em `docs/` e suas alterações ainda não commitadas
também precisam acompanhar a entrega ao outro agente.

O [tutorial oficial de TPLO](https://support.vpop-pro.com/portal/en/kb/articles/how-to-plan-a-tplo-in-vpop-pro)
corrobora a sequência de uso: Measure para referências, consulta do ângulo,
Crescentic Saw para osteotomia e, depois, implante. O tutorial descreve a versão
Mac; não foi usado para atribuir ao bundle comportamentos que ele não demonstra.

Não foram inspecionadas abas abertas nem realizados testes de interface. O
backend da referência não foi fornecido. Os achados sobre envio e recuperação
descrevem o cliente, não garantias internas do servidor ou validação clínica.

## 1. As partes que coordenam a cena

Há separação entre dados do planejamento, objetos gráficos, seleção e interface:

| Parte | Evidência no código | Responsabilidade |
| --- | --- | --- |
| Cena gráfica | `K.project`, `K.view`, `activeLayer`, `rasterGroup` | Radiografia, objetos e câmera no Paper.js. |
| Dados por radiografia | `sceneData` e `sceneData.objects` | Propriedades da cena e registros identificados de objetos. |
| Alterações locais | `Px.XRayChanges`, indexado pelo ID da radiografia | Acumular diferenças ainda não confirmadas pelo salvamento remoto. |
| Seleção | Provider `q7`, hook `hi`, `selectedItem` | Definir o objeto em foco, seus destaques e controles de precisão. |
| Criação e mudanças | Hook `xi`, fábrica `CQ`, `toolManager` | Criar, atualizar, excluir e registrar alterações dos objetos. |
| Painel contextual | `bee` e painéis específicos | Mostrar controles conforme classe e estado do selecionado. |
| Histórico | `Xme`, `wQ`, `wZ` | Registrar e restaurar diferenças de objetos e da cena. |
| Entrada | `dIe`, eventos Paper e `Jc` | Distribuir gestos entre câmera, objeto, alça, pivô e controles de precisão. |

```mermaid
flowchart TD
    Menu[Menu de ferramentas] --> Criacao[Fábrica CQ e criação em xi]
    Criacao --> Cena[Cena Paper com objetos coexistentes]
    Entrada[Mouse, toque e teclado] --> Alvo[Identificação do alvo]
    Alvo --> Selecao[selectedItem]
    Selecao --> Painel[Painel contextual por classe e estado]
    Selecao --> Precisao[Controles compartilhados de precisão]
    Painel --> Alteracao[Alteração do objeto]
    Precisao --> Alteracao
    Alteracao --> Cena
    Alteracao --> Mudancas[Diferenças locais e histórico]
    Mudancas --> Save[Salvamento remoto da radiografia mesclada]
```

O diagrama é uma síntese do fluxo encontrado, não um conjunto de classes com
esses nomes literais. A implementação usa React, contextos, callbacks, classes
Paper e verificações explícitas de tipos; não foi encontrada uma infraestrutura
genérica de plugins que dispense conhecer cada ferramenta.

## 2. Criar uma ferramenta significa acrescentar um objeto

O menu `QMe` chama `createTool({toolType, data, checkScale:true})`. A seção
Measurement cria `MeasuringLine` ou `AnatomicAxis`; Cut / Move oferece
`CrescenticSaw`, `LBLTool`, `RepositionTool` e `WedgeTool`. Há também anotações
e o fluxo de implantes.

No hook `xi`, a criação passa por estas operações:

1. Conferir a escala quando a ferramenta precisa dela. Se faltar, iniciar a
   calibração e aguardar sua resolução.
2. Escolher a construção pela classe na fábrica `CQ`, por meio de um `switch`.
3. Aplicar permissões, propriedades visuais e dependências comuns.
4. Conectar `toolManager`, selecionar o objeto e registrar
   `{className, data}` em `sceneData.objects[id]`.

O `toolManager` passado aos objetos tem uma interface pequena:

```ts
{
  createTool,
  updateTools,
  removeTools,
  setSelectedItem
}
```

O callback interno de criação usado pelos objetos também conecta o novo item à
`activeLayer`. A classe-base `lu` estende `K.Group` e reúne `data`, `changed`,
`highlighted`, `disabled`, `saveData()` e métodos de atualização/carregamento.

O novo objeto se torna o foco; os objetos anteriores continuam existindo.
Uma exceção explícita aparece na finalização da criação: se o objeto anterior
possui `disableDeselect`, o código pode removê-lo com `keepParent:true` antes de
selecionar o novo. Portanto, não há garantia de que qualquer desenho incompleto
seja preservado ao iniciar outra ferramenta.

### Regras de posicionamento inicial

- `MeasuringLine` usa `dO`: nasce no centro dos bounds visíveis, com comprimento
  de um terço da menor dimensão desses bounds. Sem linha anterior, considera a
  rotação da câmera para aparecer vertical na tela.
- Havendo uma `MeasuringLine` anterior, a direção inicial é derivada da última
  encontrada no projeto. Pela construção vertical rotacionada, o novo vetor
  fica a 95° do anterior. A posição é o centro da vista, não necessariamente o
  centro da linha anterior nem o objeto que estava selecionado.
- A fábrica possui uma adaptação adicional para dispositivos móveis. Não
  generalizar a regra desktop como posição idêntica em todas as plataformas.
- Serra e cunha podem inicializar a partir do LBL existente. Sem essa condição,
  usam geometria padrão da vista; uma nova serra também pode aproveitar dados
  da serra anterior com deslocamento.
- A criação de LBL recusa um segundo LBL no projeto. Essa restrição não aparece
  como regra geral de uma única ferramenta de cada classe.

## 3. Seleção, visibilidade e existência são estados diferentes

O provider `q7` guarda um `selectedItem` singular. Ao trocar a seleção, ele
desconecta o controle de precisão anterior, retira o destaque do objeto anterior,
ajusta a ordem visual e destaca o novo. Quando aplicável, conecta um novo
`PrecisionTool` ao objeto.

As linhas, por exemplo, continuam desenhadas quando perdem o foco; suas alças
podem desaparecer e a cor muda pelo destaque. Os setters de visibilidade de
medidas e implantes são controles distintos da seleção.

No handler de toque/clique `dIe`, clicar em um objeto selecionável solicita sua
seleção; clicar fora com seleção ativa solicita `setSelectedItem(undefined)`.
Em estado normal, isso desmarca o objeto. A condição do contêiner `Yk` deixa de
mostrar o painel contextual quando não existe selecionado. Isso não exclui os
registros nem, por esse motivo, oculta as marcações.

Um clique no vazio quando não há seleção também participa do comportamento de
mostrar/ocultar o chrome. Fechar um painel contextual, ocultar chrome e ocultar
objetos são operações diferentes.

**Coexistência não significa multisseleção arbitrária.** O núcleo examinado
mantém um foco por vez, mas alguns focos representam conjuntos: um cruzamento
destaca duas linhas; uma serra ligada pode destacar outra serra. Não foi encontrado
nesse caminho um seletor genérico de múltiplos objetos independentes.

## 4. O painel acompanha o objeto e a fase da operação

`bee` recebe `selectedItem`, acompanha seu evento `dataChanged` e escolhe o
painel por classe: linha, eixo, ângulo, serra, cunha, reposicionamento, placa ou
anotação. Para objetos com `mode`, mudanças de fase também atualizam o painel.

Essa é uma diferença estrutural importante: escolher uma linha no quadro abre
seus controles, mesmo que a última ação do menu tenha sido criar outro tipo.
Não é necessário manter uma área exclusiva de comprimento para toda a cena.

Há painéis que redirecionam para outro contexto relacionado. Serra e cunha,
quando existe LBL ativo, podem mostrar o painel LBL; esse painel incorpora os
controles da ferramenta vinculada com `disableLBLRedirect` para evitar
redirecionamento repetido. Portanto, o contexto do conjunto pode prevalecer
sobre o painel isolado da peça clicada.

## 5. Como escolhem entre mover imagem, objeto e alça

`dIe` faz hit-test e sobe pela hierarquia dos itens até identificar um alvo
relevante. Essa subida tem exceções para `Angle` e `rotateHandle`. Em estados
de corte concluído, clicar em serra ou cunha pode ser encaminhado ao
`RepositionTool` associado por `parentId`.

O roteamento combina três mecanismos, não apenas Hammer:

- **Paper.js:** geometria, hierarquia, hit-test e eventos das próprias alças/linhas.
- **Hammer:** reconhecimento de pan, pinça, rotação, tap e swipe.
- **Controles da aplicação:** seleção, estados da operação e `PrecisionTool`.

O pan da câmera é evitado quando o gesto pertence ao objeto selecionado ou a um
controle de precisão. Alças, pivôs e rotação recebem tratamento próprio. Há
condições diferentes para Android, iOS e desktop; a implementação não usa uma
regra universal para todo ponteiro.

`Jc`, o `PrecisionTool`, pode agrupar temporariamente o objeto selecionado para
oferecer deslocamento/rotação e chama seus callbacks `onToolDrag*` e
`onToolRotate*`. Ao desconectar, devolve o objeto à camada. Ele não cria outra
cópia clínica do objeto.

No teclado, `wZ` também considera a seleção. Setas movem o objeto editável quando
há foco apropriado; sem objeto, deslocam a câmera. Vírgula/ponto alteram rotação
contextual. Ao soltar as teclas, consolidam dados do objeto ou propriedades da
cena. Não interpretar o comportamento observado sem seleção como regra de todas
as situações.

## 6. Linhas e cruzamentos formam relações derivadas

`MeasuringLine.showCrossingAngles()` percorre outras linhas do projeto e usa
`getCrossings()`. Cada dupla mantém referências recíprocas em `crossingAngles`.
Quando o encontro existe, cria/atualiza um `Angle`; quando deixa de existir,
remove essa representação e suas referências.

Ao selecionar o `Angle`, ele agrupa temporariamente as duas linhas, destaca
ambas e amplia a representação do cruzamento. Ao desmarcar, devolve as linhas
à camada ou ao objeto que as contém, como `AnatomicAxis`.

O estado durável do cruzamento normal fica principalmente nas linhas:

- `selectedQuads`, com ID da outra linha e quadrante escolhido;
- `ignoreAngleForLines`, quando o usuário remove um ângulo específico.

O `Angle.saveData()` reúne alterações das duas linhas e delega ao mecanismo
comum. Excluir o cruzamento pelo painel pode gravar a exclusão lógica daquele
ângulo nas duas linhas e remover apenas sua representação, sem excluir as linhas.
Já excluir uma linha remove suas representações de cruzamento associadas.

Não confundir esse `Angle` de cruzamento com nosso objeto clínico de ângulo de
três pontos. A fábrica normal examinada não cria uma ferramenta independente
`Angle` pelo menu; os cruzamentos são produzidos a partir das linhas.

Essa função também mostra um limite: ela procura outras linhas e atualiza
relações a cada atualização relevante. Não há um índice espacial demonstrado
nesse trecho. O comportamento é útil como referência; sua implementação não deve
ser tratada como prova de escalabilidade ilimitada.

## 7. Serra e cunha reutilizam o reposicionamento

As relações de osteotomia são explícitas, não simples sobreposição de desenhos.

### Crescentic Saw

`CrescenticSaw.startDraw()` cria um `RepositionTool` com `parentId` apontando para
a serra, o ponto inicial do traçado, título e escala. O reposicionador faz a
delineação e notifica o objeto pai.

Ao concluir o corte simples, `onRepositionToolCut()` configura o reposicionador
para `rotate cut`, usa o centro da lâmina como pivô e desabilita deslocamento
livre e certas mudanças de pivô. A serra mantém sua própria fase coerente.
Cancelar o corte devolve a serra a `position blade` e coordena a remoção do filho.

O suporte a duas serras ligadas usa `linkedSaw` e métodos específicos, como
`getOtherSaw()` e `linkSaws()`. Não é o mesmo mecanismo que os cruzamentos.

### Wedge Tools

`WedgeTool` contém sua geometria de três pontos. Ao delinear, também cria ou
restaura um `RepositionTool` com `parentId`. Quando o corte é concluído, aplica
a rotação correspondente e muda a cunha para `closed`. Cancelar retorna a
`start`, remove o reposicionador associado e volta o foco à cunha.

### Reposition Tool

Pode existir sozinho ou vinculado a outro objeto. Usa `Path`, `getSubRaster()`,
`Group` e `clipMask` para compor visualmente o fragmento. Guarda dados como
`pathData`, posição, rotação e pivô para reconstrução; alguns fluxos também
aceitam `imageSource`.

**Não foi encontrada nessa operação uma regra geral que vincule ao fragmento
toda linha ou anotação que o atravesse.** Os callbacks e a composição examinados
coordenam o reposicionador e seu pai. Associar medidas ao osso deslocado exige
uma relação própria ou reposicionamento manual; não assumir que sobreposição
espacial gera essa dependência.

## 8. Quando a liberdade de troca é restringida

O setter de seleção verifica `selectedItem.data.disableDeselect`. Sem uma troca
forçada, pode conservar o selecionado e recusar a mudança. Esse bloqueio é uma
regra do objeto/fase, não uma espera obrigatória por resposta HTTP.

Exemplos encontrados:

| Fase | Regra observada |
| --- | --- |
| Calibração | Linha temporária `CalibrationLine`, seleção forçada e `disableDeselect:true`. Existe estado global `isCalibrating`. |
| Reposition inicial | Nasce em `start` com `disableDeselect:true`; o usuário deve iniciar/concluir ou cancelar a operação. |
| Reposition após corte | `cut()` libera deseleção ao formar o fragmento válido. |
| Ajuste do pivô | `movePivot()` ativa `disableDeselect`; `lockPivot()`/`resetPivot()` liberam. |
| Nova criação com operação pendente | A finalização da criação possui caminho que remove o objeto anterior bloqueado, mantendo o pai quando solicitado. |

O painel `NBe` possui ações específicas para `start`, `draw`, `pivot`,
`movePivot`, `rotate cut` e `joined cut`. Em `draw`, há Cancel/Done; em
`movePivot`, há confirmação/trava; em um corte concluído, há parâmetros e Reset.

Assim, a referência não elimina confirmações de todas as ferramentas. Ela
distingue a edição contínua de um objeto válido da construção de uma operação
que ainda precisa ser concluída.

## 9. LBL é um conjunto especializado e não uma associação universal

O LBL contém pontos, linhas derivadas, parâmetros e regras de atualização. A
fábrica permite apenas um no projeto. `updateLinkedToolsFromLBL()` procura a
primeira `WedgeTool` e a primeira `CrescenticSaw` e solicita recálculo.

Esse detalhe impede generalizar o desenho como um grafo arbitrário de dependências
entre vários LBLs, serras e cunhas. Parte da integração depende da presença de
uma ferramenta especializada única e da primeira ocorrência de outras classes.
Há ainda regras de ajuste manual/passivo que evitam substituir certas escolhas
do usuário durante o recálculo.

No planejamento manual de TPA mostrado no tutorial, linhas genéricas são usadas
para construir as referências e consultar o ângulo. Já o LBL contém referências
específicas de TPA pré-operatório/alvo. Portanto, coexistem composição livre e
procedimento especializado; não é correto concluir que a plataforma inteira
desconhece TPA porque ele não aparece como ferramenta separada naquele fluxo.

Para a matemática e a distinção entre ângulo do cruzamento e TPA, consultar
[o estudo de TPA](./tpa-reference-comparison.md). O presente estudo trata da
organização e não valida o método clínico de posicionamento.

## 10. Atualização local, histórico e persistência

O nome `saveData()` pode induzir a erro. Na classe-base, ele reúne um `Map` de
objetos alterados e chama `toolManager.updateTools()`. Não faz HTTP diretamente.

```mermaid
sequenceDiagram
    participant U as Usuário
    participant O as Objeto gráfico
    participant M as toolManager
    participant L as Mudanças locais e histórico
    participant S as Salvamento remoto
    U->>O: Move ponto ou fragmento
    O->>O: Atualiza geometria e dependentes
    U->>O: Conclui gesto ou operação
    O->>M: saveData → updateTools(Map)
    M->>L: Registra objetos alterados e diferenças
    Note over O,L: A edição local não depende de aguardar HTTP
    L->>S: Gatilho de saveXRay
    S->>S: Mescla radiografia confirmada e mudanças
    S-->>L: Resposta confirma o estado enviado
```

Serra, cunha e ângulo sobrescrevem `saveData()` para incluir dependentes no mesmo
Map. Um reposicionador vinculado delega a gravação local ao pai, que reúne o
conjunto. Isso evita tratar cada parte relacionada como uma alteração isolada.

No hook `xi`, `Ct` resolve IDs/classes e `Nt` registra os dados alterados,
atualiza a miniatura e calcula diferenças com `iv.diff`. O histórico distingue
entradas `tool` e `scene`; fica indexado por radiografia em `Xme`.

Desfazer/refazer em `wZ` aplica/reverte essas diferenças. Para objetos, há um
caminho que remove representações selecionáveis e as reconstrói a partir dos
dados restaurados. Para propriedades da cena, reaplica câmera/apresentação.
Não é uma pilha separada para cada botão do menu nem apenas uma imagem do canvas.

No salvamento remoto, `Ae` mescla dados confirmados e diferenças locais. A classe
especial `DELETE` representa exclusões pendentes; a montagem final remove esses
registros do objeto enviado. `Ny` prepara `sceneData`, serializado para o PUT de
radiografia. Esse transporte é específico do VPOP e não é o contrato do nosso
backend.

No ACK, o cliente só limpa o conjunto de alterações pendentes quando ele ainda
é igual ao conjunto enviado. Essa condição ajuda a preservar ajustes posteriores
ao início da requisição. Existe uma checagem de mutação em andamento e nova
tentativa de save agendada para cinco segundos; isso não prova que todo caso de
concorrência seja resolvido pelo servidor.

O contêiner `Yk` possui gatilhos relacionados à saída do ponteiro da área e à
perda de foco/estado da aplicação. O código também contém timer de cinco minutos,
`beforeunload` e outros listeners. Entretanto, um retorno antecipado em um ramo
desktop impede a instalação conjunta de todos eles nesse ramo, e um cleanup de
listeners usa nomes diferentes dos registrados. Registrar esses caminhos não
equivale a afirmar que todos funcionam em toda plataforma.

Também existe tratamento de 409 com diálogo para sobrescrever ou recarregar.
Não foi demonstrado o contrato do servidor. Preservar nosso CAS, isolamento e
recuperação é uma adaptação necessária; não copiar a política de sobrescrita
apenas porque aparece no cliente da referência.

## 11. Exclusão, visibilidade e alterações globais

### Exclusões relacionadas

`ehe` expande a lista de exclusão para relações conhecidas: filhos por
`parentId`, pai quando `keepParent` não foi solicitado, outra serra ligada e
`unlinkedId` de reposicionamento. `removeTools` remove itens Paper e registra
as exclusões locais. Não é uma rotina genérica demonstrada de remoção recursiva
de qualquer grafo de objetos.

As classes também fazem cleanup próprio: linhas removem cruzamentos; ângulos
retiram referências recíprocas; cortes removem seus grupos/controles. Copiar
apenas o botão Delete perderia essas responsabilidades.

### Visibilidade

O usuário possui opções separadas como `hiddenMeasurements`,
`hiddenMeasurementValues`, `hiddenImplants` e `hiddenAnnotations`, aplicadas por
`mO` e pelos setters das classes. Essas preferências ficam em `appSettings` no
caminho examinado; nem todas são propriedades clínicas de cada objeto.

Selecionar uma ferramenta de medida pode tornar a categoria de medidas visível
novamente. Isso é diferente de excluir/recriar a geometria. As linhas também
possuem escolhas específicas, como ocultar seu valor.

### Propriedades e transformações globais

Zoom/rotação da câmera notificam objetos que oferecem `canvasZoom` ou
`canvasRotate`. A atualização de estilos mantém alças, traços e textos adequados
à escala. O filtro de brilho/contraste também refresca imagens de fragmentos.

A ordem visual é controlada por `cW`, com prioridades explícitas de classes;
o raster principal e o fundo são enviados para trás. Não foi encontrado um
editor genérico de camadas nomeadas para essa ordenação.

Recalibrar propaga a nova escala por `resetScaling`. Serra e cunha possuem
caminhos que cancelam cortes existentes antes de reconstruir o estado; há aviso
prévio de perda dessas edições. Já o espelhamento da radiografia tem um caminho
com aviso e marca todos os objetos para exclusão. Esses efeitos pertencem às
regras específicas dessas operações, não à troca normal de seleção.

## 12. Situações de uso e consequência na cena

| Situação | Comportamento demonstrado no código |
| --- | --- |
| Adicionar segunda linha | Cria outro objeto; a anterior permanece. Sua direção inicial considera a última linha encontrada. |
| Selecionar linha após criar serra | O foco/painel pode voltar à linha sem apagar a serra, desde que nenhuma fase bloqueie deseleção. |
| Duas linhas se cruzam | Gera/atualiza objeto de ângulo derivado, com painel contextual próprio. |
| Selecionar o cruzamento | Destaca as duas linhas e amplia sua representação contextual. |
| Clicar no vazio | Solicita deseleção; pode fechar o painel, mantendo os objetos visíveis conforme as opções de camada. |
| Arrastar no fundo | Pode navegar a câmera; há gates de alvo, plataforma e seleção. |
| Arrastar alça/controle | Edita ponto, pivô ou objeto, evitando disputar o mesmo gesto com a câmera. |
| Concluir corte de serra | Forma o fragmento e muda para rotação em torno do pivô da serra. |
| Criar serra/cunha com LBL | Inicializa/sincroniza geometria conforme regras do LBL e pode exibir o painel do conjunto. |
| Criar outro LBL | A fábrica recusa um segundo LBL. |
| Mudar seleção com recorte incompleto | Pode ser recusado por `disableDeselect`; outra criação possui caminho de remoção do objeto pendente. |
| Excluir só um ângulo | Registra a supressão daquele cruzamento nas linhas; não precisa excluir as linhas. |
| Excluir objeto com dependentes | Expande exclusão conforme `parentId`, serras ligadas e regras da classe. |
| Ocultar medidas/valores | Altera visibilidade sem remover os dados do planejamento. |
| Desfazer uma alteração de objeto | Restaura diferenças e reconstrói as representações; não depende de continuar na ferramenta que criou o objeto. |
| Recalibrar com cortes | Pode cancelar cortes; as medidas/objetos recebem atualização de escala. |
| Editar enquanto save está em andamento | Estado local continua; o ACK tem condição para não limpar mudanças novas. |
| Girar fragmento com uma linha sobre ele | Não há regra genérica comprovada de que essa linha acompanhe o fragmento só por estar sobreposta. |

## 13. Comparação com o nosso projeto

Nosso projeto já possui uma cena Paper comum e câmera compartilhada. Não se trata
de instalar outra biblioteca nem de trocar todos os desenhos novamente. A
diferença mais relevante está na coordenação dos estados e do que é fornecido
ao renderer.

Evidências atuais:

- `lib/paper-marker-scene.ts` e `components/case-image-viewer.tsx` já recebem
  várias famílias gráficas no mesmo motor.
- `components/case-image-workspace.tsx` calcula `activeMeasurement` com prioridades
  entre intenções clínicas e ferramenta solicitada.
- Nesse arquivo, `landmarksVisible` exige `activeMeasurement === "landmarks"`
  e condiciona `landmarksOverlay`. Assim, TPA pode continuar persistido e deixar
  de ser desenhado ao mudar o contexto.
- Os desenhos de TPA ficam em `PaperLandmarksLayer`; seus inputs estão em
  `document.tplo_landmarks` e o resultado oficial vem do backend. Eles não são
  duas LINEs genéricas com significado clínico automaticamente atribuído.
- Nosso histórico e writer já são compartilhados. A revisão precisa aproveitar
  essa infraestrutura, não criar uma segunda persistência para a cena.

| Aspecto | Referência examinada | Consequência para nós |
| --- | --- | --- |
| Cena | Objetos gráficos coexistentes. | Manter os objetos salvos disponíveis independentemente do painel ativo. |
| Foco | `selectedItem` singular/contextual. | Separar seleção do tipo da ferramenta de criação. |
| Painel | Derivado de classe e fase do objeto selecionado. | Poder abrir controles ao clicar em qualquer objeto disponível. |
| Composição | Relações por IDs, grupos e callbacks específicos. | Modelar relações explícitas; não esperar que Paper deduza semântica clínica. |
| Operação parcial | Bloqueios temporários e confirmação em etapas. | Preservar integridade de drafts sem manter o usuário preso depois de concluir. |
| Resultado clínico | Cálculos de apresentação encontrados no cliente; servidor não fornecido. | Preservar resultados oficiais do nosso backend. |
| Transporte | Radiografia mesclada com `sceneData` serializada. | Usar os comandos/documento e CAS existentes, sem copiar o envelope remoto deles. |

O estudo confirma a direção proposta pelo usuário: compor o planejamento dentro
da mesma cena é diferente de entrar em áreas que condicionam a existência visual
das referências. Também mostra que uma ferramenta clínica guiada pode coexistir
com essa liberdade; ela não precisa monopolizar a cena.

## 14. Direção arquitetural sugerida após o estudo

Esta é uma interpretação para o nosso projeto, não uma implementação encontrada
literalmente no bundle:

1. **Cena persistente:** desenhar os objetos salvos permitidos pelas opções de
   visibilidade, independentemente da ferramenta ativa.
2. **Seleção contextual:** manter um alvo selecionado com tipo/ID, e derivar dele
   o painel e a edição. Tipo de criação, seleção, visibilidade e operação parcial
   devem ser conceitos distintos.
3. **Operações temporárias:** representar desenho/recorte em andamento com regras
   explícitas de concluir, cancelar ou suspender; encerrar essas restrições assim
   que a operação produzir um objeto válido.
4. **Relações explícitas:** cruzamento referencia linhas; fragmento referencia
   osteotomia; uma análise clínica referencia as estruturas anatômicas relevantes.
   Não vincular objetos apenas porque se sobrepõem visualmente.
5. **Infraestrutura comum:** reaproveitar câmera, interação, histórico e writer.
   Escolhas clínicas e validações continuam nos módulos e contratos apropriados.

Para TPA, isso permite estudar uma análise clínica ligada a referências editáveis
na cena, em vez de um contexto que oculta essas referências ao sair. A
representação do ângulo ainda precisa ser completada conforme o estudo de TPA.

A coexistência visual e a seleção podem ser revistas no frontend mantendo os
objetos/contratos atuais. Converter o TPA em referências a LINEs genéricas,
adicionar relações entre fragmentos e medidas ou suportar novas osteotomias
exige uma análise específica do contrato clínico antes de propor alterações ao
backend. O presente estudo não autoriza inventar esses campos nem substituir
`tplo_landmarks` silenciosamente.

## 15. Índice de evidências para retomar o código

Posições aproximadas em unidades UTF-16 do arquivo original, conforme o AST.
Não são linhas do repositório nem offsets de bytes; usar nomes e conteúdo para
confirmar o trecho quando a fonte mudar.

| Símbolo | Posição | O que conferir |
| --- | ---: | --- |
| `Jc` | 727073 | Precisão, drag/rotação, callbacks e reparenting temporário. |
| `lu` | 738110 | Classe-base, flags e `saveData` local. |
| `cW` | 750210 | Prioridade visual das classes/fundo/raster. |
| `qc` / `RepositionTool` | 799645 | Modos, recorte, pivô e delegação ao pai. |
| `Zh` / `WedgeTool` | 816093 | Geometria, reposicionador e gravação agrupada. |
| `_a` / `LBLTool` | 834938 | Ferramenta especializada e `updateLinkedToolsFromLBL`. |
| `Uh` / `CrescenticSaw` | 882909 | Corte, serras ligadas e reposicionador filho. |
| `Cd` / `Angle` | 922054 | Cruzamento, agrupamento temporário e quadrantes. |
| `Wy` / `MeasuringLine` | 932911 | Atualização de cruzamentos e independência da seleção. |
| `_4` / `AnatomicAxis` | 949520 | Linha interna e ajustadores de eixo. |
| `Wde`, `Xf` | 980406, 980646 | Classes reconhecidas como selecionáveis. |
| `Ny` | 987113 | Normalização/validação de propriedades da cena. |
| `ehe` | 991059 | Expansão das exclusões relacionadas. |
| `q7`, `hi` | 1042399, 1045568 | Seleção compartilhada e bloqueio por `disableDeselect`. |
| `Xme`, `wQ` | 1144833, 1145642 | Histórico por radiografia. |
| `dO`, `CQ` | 1145804, 1146259 | Posição inicial e fábrica de objetos. |
| `_Q` | 1152521 | Reconstrução, `positionAfterLoad`, relações e falhas. |
| `Jme`, `pO`, `mO` | 1154303, 1154514, 1154913 | Escala, propriedades de cena e visibilidade. |
| `xi` | 1155954 | Criação, atualizações, exclusão, histórico e PUT. |
| `wZ` | 2516454 | Teclado contextual, histórico e copiar/colar. |
| `dIe` | 2523734 | Hit-test e arbitragem de gestos. |
| `CZ` | 2533983 | Inicialização do projeto/raster e reconstrução de objetos. |
| `QMe` | 2689983 | Menu de criação, Measurement e Cut / Move. |
| `NBe`, `jBe` | 2718640, 2722399 | Painéis de reposicionamento e linha. |
| `cee`, `PUe` | 2733594, 2768920 | Painéis de cunha e cruzamento. |
| `bee` | 2771116 | Despacho do painel contextual por classe/estado. |
| `Yk` | 3097287 | Composição da tela e gatilhos de salvamento. |

Não houve alteração no código do produto nesta investigação. Os pontos acima
formam a base para um plano de migração posterior, com aceite visual pelo usuário.
