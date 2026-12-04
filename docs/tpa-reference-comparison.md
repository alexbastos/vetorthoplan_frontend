# Estudo de TPA: referência VPOP e implementação atual

Estudo realizado em 03/12/2026. Guardado a pedido do usuário para retomada
posterior. Esta investigação não alterou a implementação de TPA.

## Conclusão

Foram encontradas diferenças importantes de fluxo, interação e apresentação,
mas não foi identificado erro na fórmula da prévia local de TPA.

O fluxo demonstrado pelo VPOP usa duas linhas genéricas de medida e o ângulo
entre elas. Nosso projeto possui um conjunto anatômico próprio de quatro
pontos, uma prévia local e resultados oficiais fornecidos pelo backend.
Essas estruturas não são idênticas, e suas diferenças não demonstram, por si
só, um erro clínico ou matemático no nosso projeto.

As prioridades sugeridas para uma futura revisão são representar geometricamente
o TPA, manter suas marcações disponíveis ao trocar de ferramenta e aproximar
a interação das duas linhas do padrão de medidas. O método anatômico precisa
ser alinhado com o médico antes de alterar as orientações de posicionamento.

## Fontes e limites

- Bundle enviado pelo usuário: `Texto colado.txt`, originalmente em
  `C:/Users/Gabriel/.codex/attachments/19416912-6cbe-45aa-9f67-1f971fc527a3/Texto colado.txt`.
- SHA-256 do bundle:
  `7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`.
- [Tutorial oficial: How to Plan a TPLO in VPOP PRO](https://vpop-pro.com/how-to-plan-a-tplo-in-vpop-pro/),
  especialmente as etapas de delineação do eixo e medição do TPA.
- Código atual do frontend deste repositório, relacionado abaixo.

O tutorial descreve a versão para Mac. O bundle foi analisado estaticamente;
não houve reprodução autenticada da interface VPOP nesta investigação.
O backend da referência não foi fornecido: encontrar cálculos no frontend
não prova ausência de cálculos ou validações adicionais no servidor deles.
Também não foi verificado nesta rodada o cálculo executado pelo nosso
backend implantado.

Os extratos de código e a evidência numérica ficaram em
`tmp/tpa-reference-study/`. Esse diretório é uma evidência local auxiliar;
o resumo necessário para retomar o trabalho está neste documento.

## Como a referência organiza o processo

### Fluxo demonstrado no tutorial

Depois da calibração, o usuário posiciona uma linha entre o centro do tálus
e a eminência intercondilar. Uma segunda linha acompanha o platô tibial.
O cruzamento permite consultar o ângulo entre essas linhas. O TPA é a
diferença em relação à perpendicular ao eixo tibial, não simplesmente
qualquer valor exibido no cruzamento. Fonte: [tutorial oficial](https://vpop-pro.com/how-to-plan-a-tplo-in-vpop-pro/).

No bundle, a fábrica de `MeasuringLine` cria linhas inicialmente posicionadas
na cena; o usuário ajusta suas pontas. Não foi identificado um assistente
equivalente ao nosso procedimento sequencial de quatro pontos anatômicos.
Isso não é detecção automática de anatomia: o posicionamento depende do usuário.

### MeasuringLine e Angle

- `MeasuringLine` aparece como classe minificada `Wy`, posteriormente usada
  pelo alias `uc`.
- Cada linha guarda `point1`, `point2` e propriedades de interação e exibição.
- `showCrossingAngles()` usa `line.getCrossings()` para identificar os
  cruzamentos e criar ou atualizar os objetos de ângulo.
- `Angle`, classe minificada `Cd`, usa `getIntersections()` para localizar
  o encontro e os vetores das linhas para determinar os setores.
- Os quadrantes alternam entre o ângulo e seu suplementar. A escolha fica
  registrada em `selectedQuads`, associada ao identificador da outra linha.
- A representação possui arco, círculo contextual e valor com uma casa decimal.
- As linhas permanecem objetos da cena; seleção e visibilidade são conceitos
  distintos, sujeitos também às configurações de camadas.

O arco de `Angle` representa o setor escolhido entre as duas linhas.
Não foi identificado nesse fluxo um arco perpendicular auxiliar que
automaticamente transforme esse cruzamento em uma medição dedicada de TPA.

### AnatomicAxis não é o mesmo objeto que nosso TPA

`AnatomicAxis`, classe minificada `_4`, contém uma `MeasuringLine` interna e
dois ajustadores. O código inicia os ajustadores em 25% e 50% e oferece também
o preset de 33,3% e 66,7%, além de posições configuráveis e trava de orientação.
A linha interna participa da infraestrutura de cruzamentos.

Essa infraestrutura pode inspirar ferramentas auxiliares de eixo, mas não é
uma implementação equivalente ao nosso conjunto de platô e eixo mecânico
com quatro referências anatômicas nomeadas.

### LBL é uma ferramenta adicional de planejamento

`LBLTool`, classe minificada `_a`, possui geometria adicional com pontos
`point1` a `point10`, linhas derivadas e integração com outras ferramentas.
A fábrica impede criar um segundo LBL na mesma cena.

Foram encontrados:

- `calculateAnglePoint4_1_2()`: calcula, por produto escalar e `acos`, o
  ângulo entre vetores originados em `point1`.
- A propriedade `PreOperativeTPAText` fornece esse ângulo intermediário;
  o painel `Hk` exibe o TPA pré-operatório como `90 - k`.
- O mesmo painel apresenta TPA alvo, mCaPTA e informações pré/pós-operatórias.
- Métodos de atualização sincronizam ferramentas ligadas ao LBL e à osteotomia.

Portanto, não devemos interpretar a migração das nossas duas linhas como
reprodução completa de LBL. Tampouco se deve copiar um ângulo intermediário
do código deles diretamente para nosso campo oficial de TPA. Nosso contrato
atual de TPA é não orientado e limitado a 0–90°; equivalências com outros
ângulos ou convenções do LBL exigem análise específica.

## Como o nosso projeto funciona hoje

### Entrada e posicionamento

- [landmarks-editor.ts](../apps/web/src/features/cases/lib/landmarks-editor.ts)
  define a ordem: `plateau_cranial`, `plateau_caudal`,
  `intercondylar_midpoint` e `talus_center`.
- O usuário posiciona os quatro pontos em sequência. O rascunho parcial
  permanece local; o comando de salvamento exige o conjunto completo.
- [landmarks-geometry.ts](../apps/web/src/features/cases/lib/landmarks-geometry.ts)
  organiza duas duplas: platô e eixo mecânico.
- [landmarks-interaction.ts](../apps/web/src/features/cases/lib/landmarks-interaction.ts)
  permite mover pontos, uma linha isolada ou o conjunto; limita a geometria
  aos limites da imagem.

O [schema](../apps/web/src/features/cases/schemas/image-plan.schema.ts)
suporta os métodos `MEDIAL_CONDYLE_CRANIAL_CRUCIATE_FULL_AXIS_V1` e
`CONVENTIONAL_FULL_MECHANICAL_AXIS_V1`. O primeiro é o padrão de criação.
O [diálogo atual](../apps/web/src/features/cases/components/case-image-landmarks-method-dialog.tsx)
oferece somente a opção “Platô medial”, com orientações específicas para
as referências cranial e caudal.

Isso difere de linhas genéricas posicionadas livremente. Não comprova
que o método esteja errado, mas a escolha dos pontos deve ser validada
com o médico antes de substituir o fluxo ou seus rótulos.

### Matemática da prévia e resultado oficial

Em [landmarks-preview.ts](../apps/web/src/features/cases/lib/landmarks-preview.ts),
as diferenças de coordenadas normalizadas são convertidas para pixels
originais, usando largura e altura separadamente:

```text
p = ((plateau_caudal.x - plateau_cranial.x) × largura,
     (plateau_caudal.y - plateau_cranial.y) × altura)

a = ((talus_center.x - intercondylar_midpoint.x) × largura,
     (talus_center.y - intercondylar_midpoint.y) × altura)

dot = p.x × a.x + p.y × a.y
cross = p.x × a.y - p.y × a.x

TPA = atan2(abs(dot), abs(cross)) × 180 / π
```

Para vetores não degenerados, isso equivale a `90° - θ`, sendo `θ` o
ângulo agudo entre as direções das duas linhas. A calibração participa
dos comprimentos em milímetros, não desse ângulo geométrico.

Exemplo sintético confirmado:

```text
Ângulo agudo entre as linhas: 63,43494882292201°
TPA:                         26,56505117707799°
```

O resultado oficial continua sendo lido de `document.tplo_measurement`.
[landmarks-result.ts](../apps/web/src/features/cases/lib/landmarks-result.ts)
verifica disponibilidade, método e estados do resultado. A prévia local
não substitui essa fonte oficial.

O conjunto de entrada fica em `document.tplo_landmarks`, não como duas
LINEs independentes em `document.objects`. O salvamento usa o writer
compartilhado e o controle de revisão existentes.

### Desenho e visibilidade

[paper-landmarks-layer.ts](../apps/web/src/features/cases/lib/paper-landmarks-layer.ts)
já usa Paper.js para as duas linhas, alças, numeração e valor. A implementação
não desenha uma perpendicular auxiliar nem um arco que expresse o TPA.
Migrar para Paper, por si só, não acrescentou essa construção geométrica.

Em [case-image-workspace.tsx](../apps/web/src/features/cases/components/case-image-workspace.tsx),
`landmarksVisible` exige que a ferramenta ativa seja `landmarks`. Esse valor
também condiciona `landmarksOverlay`. Assim, as marcações salvas de TPA
deixam de aparecer ao selecionar outra ferramenta; isso não significa
que tenham sido removidas do plano.

[use-landmarks-save-actions.ts](../apps/web/src/features/cases/hooks/use-landmarks-save-actions.ts)
já utiliza o autosave compartilhado das medidas. Não foi encontrada nesta
revisão uma necessidade de substituir todo o transporte para aproximar a UX.

## Comparação resumida

| Aspecto | Referência | Nosso projeto |
| --- | --- | --- |
| Criação | Linhas prontas na cena, ajustadas pelas pontas. | Assistente sequencial de quatro pontos. |
| Organização | Fluxo demonstrado usa medidas e cruzamentos genéricos. | Conjunto anatômico próprio de TPA. |
| Método | Posicionamento manual de linhas genéricas. | Método nomeado; criação atual oferece Platô medial. |
| Ângulo exibido | O cruzamento mostra o setor entre as linhas. | O campo TPA mostra seu complemento agudo. |
| Construção visual | Arco e quadrantes no cruzamento. | Duas linhas e valor, sem arco/perpendicular de TPA. |
| Troca de ferramenta | Objetos persistem na cena, sujeitos à visibilidade. | Marcações de TPA dependem da seleção dessa ferramenta. |
| Cálculo | Há cálculos no frontend; backend não fornecido. | Prévia local e resultado oficial do backend. |
| Persistência | Objetos e dados gráficos integram a cena do raio-X. | Pontos anatômicos integram o documento do plano. |
| LBL | Ferramenta adicional com geometria e planejamento próprios. | Não equivale ao conjunto atual de quatro pontos. |

## Verificações executadas

1. Comparação da fórmula local com `90° - ângulo agudo`, usando vetores
   `Paper.Point.getDirectedAngle()`, em 10.000 geometrias sintéticas
   determinísticas numa imagem de 2000 × 1000 pixels.
2. Maior diferença absoluta: `4.263256414560601e-14°`.
3. No exemplo acima, inversão da dupla do platô e espelhamento horizontal
   conservaram o TPA de `26.56505117707799°`.
4. Uma dupla degenerada retornou ausência de prévia, sem inventar um ângulo.
5. Segmentos sem cruzamento físico ainda podem definir um TPA pela orientação
   de suas retas. Nosso cálculo não depende de existir interseção dentro
   dos segmentos; o cruzamento genérico da referência depende dessa geometria.
6. Os seis testes existentes de `apps/web/test/paper-landmarks.test.mjs`
   passaram, incluindo interação das duas linhas, rascunho parcial, origem
   dos valores e preservação de ajustes novos diante de resposta antiga.

As verificações são geométricas e técnicas, não validação clínica nem teste
do cálculo no backend implantado. A evidência numérica local está em
`tmp/tpa-reference-study/numeric-evidence.json`.

## Pontos para retomar posteriormente

1. Definir com o médico se a entrada continua pelo método atual ou se
   será oferecida outra forma de posicionar os mesmos pontos anatômicos.
2. Representar o TPA de forma inequívoca: avaliar perpendicular auxiliar
   ao eixo mecânico e arco correspondente ao complemento. Não rotular
   como TPA o ângulo bruto de um cruzamento genérico.
3. Manter as referências salvas visíveis ao trocar de ferramenta,
   separando visibilidade de seleção e edição.
4. Aproximar a criação e o ajuste das duas linhas da infraestrutura comum
   de medidas, mantendo a semântica dos quatro pontos e a persistência atual.
5. Preservar a distinção entre prévia local e resultado oficial do backend.
6. Tratar uma eventual reprodução de LBL como estudo e escopo separados.

Melhorias apenas gráficas e de interação podem manter o contrato atual.
Mudanças no método, semântica dos pontos, convenção angular ou inclusão
de planejamento LBL exigem nova conferência com a equipe responsável.

Este documento registra o estudo para retomada. Nenhuma dessas propostas
foi implementada nesta investigação. O erro 422 de salvamento da câmera
é uma investigação separada e não foi atribuído à ferramenta de TPA.
