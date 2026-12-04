# Serra crescente (lâmina) — plano de implementação

Plano para outro agente, preparado em 04/12/2026. Ainda não há código desta
entrega. **Implementar somente a Etapa 1.** As etapas 2 e 3 estão descritas para
orientar as escolhas e só começam depois que o usuário testar a anterior.

## Resultado esperado

Na referência, TPA e TPLO não são ferramentas. O médico traça duas linhas de
Medida, lê o ângulo entre elas (TPA = 90° − ângulo), posiciona a lâmina, corta e
gira o fragmento. Vamos chegar a esse fluxo em três etapas:

| Etapa | Entrega | Situação |
| --- | --- | --- |
| 1 | Criar, mover, girar e dimensionar a lâmina, sempre por **raio** | **Fazer agora** |
| 2 | Cortar partindo do arco da lâmina e girar o fragmento | Depois do teste da etapa 1 |
| 3 | Retirar do menu a ferramenta TPA e remover o código sem uso | Depois do teste da etapa 2 |

## Decisões do usuário

- A referência é a fonte de verdade para o comportamento. Mantemos nosso visual,
  nossos objetos clínicos e o nosso backend.
- O tamanho da lâmina passa a ser raio desde a etapa 1.
- Uma etapa de cada vez, com teste do usuário entre elas.

Proposta a confirmar com o usuário: descontinuar o TPA calculado pelo backend a
partir de quatro pontos.

## Regras de trabalho

- Executar somente as verificações essenciais do final. O usuário testa a tela.
  Não abrir abas, automatizar o navegador ou rodar baterias gerais de testes.
- Não executar nem importar código da referência. Apenas leitura.
- Trabalhar **nesta mesma pasta e branch** (`feat/paper-measurements-autosave`).
  Quase tudo que este plano usa ainda não foi commitado; outro worktree não teria
  esses arquivos. Preservar as alterações existentes e não fazer commit ou push.
- Não criar toasts de seleção, alteração ou salvamento, nem botões no Sonner.
- Nunca perder medidas não salvas. Manter a proteção contra conflito de sessões.
- Declarar toda diferença intencional em relação à referência e não afirmar que
  algo foi verificado visualmente.
- Responder ao usuário em português, de forma simples e direta.

## Onde ler na referência

Arquivo `tmp/reference-scene-study/original-reference.js`, SHA-256
`7bac2a6b7faae935833bf537f3d3a6da33c434a8870503e62776ba7b2427c344`. A pasta `tmp/`
não vai para o Git. As posições são de caracteres; ler só o trecho necessário.

| Assunto | Posição | O que confirmar |
| --- | --- | --- |
| Tamanhos de lâmina (`B7`, `P5`) | 751188 | 13 raios, espessura 0,6 mm, arco de 90° |
| Classe da lâmina (`Uh`/`Ds`) | 882842–922400 | Desenho, alças, arco, modos e seleção |
| Criação | 1146380 | Posição e valores iniciais |
| Menu de ferramentas | 2689300 | Grupo "Cut / Move"; não existe TPA |
| Painel da lâmina (`lee`) | 2723898 | Raio, controle de tamanho e "Start Cutting" |
| Mover e girar (`Jc`) | `Jc-727073.js` | Área de arraste, alça de giro e arraste natural |
| Corte (`RepositionTool`) e painel (`NBe`) | 799568 e `NBe-2718640.js` | Etapa 2 |

## Comportamento da referência a reproduzir na etapa 1

1. **Criação:** exige calibração. A lâmina aparece no centro da área visível, com
   raio de 15 mm e arco de 90°, já selecionada. Não há marcação de pontos. O trecho
   que copiaria a lâmina anterior usa `.length` em um item único e não é acionado.
2. **Tamanhos (raio em mm):** 8; 8,5; 9,5; 10; 12; 15; 18; 20; 21; 24; 27; 30; 33.
3. **Desenho:** círculo fino, ponto central e arco de corte com 0,6 mm de espessura
   real. Com seleção, aparecem também as duas pontas do arco e as linhas até o centro.
4. **Seleção:** clicar em qualquer ponto dentro do círculo seleciona a lâmina.
5. **Mover:** área de arraste de 75 px de raio no centro. Arrastar mais longe do
   centro move e gira ao mesmo tempo (método `A3` de `Jc`).
6. **Girar:** alça de 20 px de raio, a 150 px do centro. O giro é em torno do centro.
7. **Abertura do arco:** arrastar cada ponta muda o arco, arredondado para graus
   inteiros. O raio não muda.
8. **Painel:** título, raio em mm, controle deslizante de tamanhos, "Iniciar corte" e
   excluir. Mudar o tamanho mantém o centro e a direção.
9. **Recalibração:** a lâmina fica no lugar e mantém o tamanho em mm; o corte é desfeito.

Medidas em px são de tela e não mudam com o zoom.

## Como representar no nosso plano

A lâmina é o objeto `TPLO` que já existe. Não criar outro tipo.

| Dado | Campo |
| --- | --- |
| Centro | `center` |
| Início do arco e raio | `edge` |
| Fim do arco | `edge` girado em torno do centro pela abertura, no sentido horário da imagem original |
| Abertura do arco | Ainda sem campo no backend. Guardar em `ImageDisplaySettings`, por ID, como `lockedLineAngles` |
| Giro do fragmento | `rotation_degrees`. Fica em 0 até o corte; girar a lâmina altera `edge` |
| Contorno | `fragment`, `null` até o corte |

Calcular em pixels da imagem original, pois as coordenadas normalizadas distorcem
ângulos quando largura e altura são diferentes.

Limites enquanto o backend não publica os ajustes de
[backend-crescentic-saw.md](./backend-crescentic-saw.md):

- uma abertura diferente de 90° volta a 90° ao recarregar a página;
- `center` e `edge` precisam ficar dentro da imagem. Impedir o movimento no limite,
  sem diminuir a lâmina.

Não enviar campos novos antes de o backend de homolog aceitá-los. Conferir em
`https://90u8x9culb.execute-api.us-east-2.amazonaws.com/openapi.json`.

## Etapa 1 — passos

### 1.1 Raio no lugar de diâmetro

Trocar em toda a área de TPLO: `tploWithDiameter` em `lib/tplo-geometry.ts`,
`setCutDiameter` em `hooks/use-image-tplo.ts`, `lib/local-calibration.ts`, os
componentes `case-image-tplo-*` e os textos em `pt-BR` e `en`. Cuidado para não
aplicar o fator 2 duas vezes. A geometria salva não muda, só o número exibido e
digitado. Círculo e calibração continuam com diâmetro.

A consulta clínica (`CaseImageTploReference` e `CaseImageTploParameters`) usa diâmetro,
mas nenhum botão a abre hoje. Não mexer nela nesta etapa; sai na etapa 3.

### 1.2 Geometria da lâmina

Criar `lib/crescentic-saw.ts`, sem React e sem Paper: catálogo de raios, lâmina
inicial, fim do arco, mover, girar, trocar raio e mudar abertura.

### 1.3 Criação pronta

Em `hooks/use-image-tplo.ts`, criar já com `center` e `edge`, no centro da área
visível. Seguir o que a Medida faz em `placeLine` (`hooks/use-image-distance.ts`)
e `newDistance` (`components/case-image-workspace.tsx`). Sem calibração, usar o
caminho existente de `openTool` → `startCalibration`.

No menu, "Lâmina" ocupa o lugar de "Simulação TPLO". São o mesmo objeto; duas
entradas abririam painéis diferentes para ele. "TPA" continua até a etapa 3.

### 1.4 Desenho e gestos

Atualizar `lib/paper-tplo-layer.ts`, `lib/tplo-interaction.ts` e o gesto em
`components/case-image-viewer.tsx`. A seleção passa por `requestScene`; não criar
outro controle de foco. Durante o gesto, atualizar só o Paper.

Ao soltar, concluir a edição no acumulador local, como Medida e Círculo, sem botão
de confirmar e sem chamada HTTP por gesto. Desfazer e refazer continuam funcionando.

### 1.5 Painel

- Sem contorno: painel novo da lâmina.
- Com contorno, ou desenhando um: controles atuais de contorno e giro.
- "Iniciar corte" abre o desenho de contorno atual (`beginTploFragment`). Assim nada
  deixa de funcionar até a etapa 2.

Um objeto antigo com raio fora do catálogo mantém o valor salvo. O tamanho só muda
quando o usuário mexer no controle.

### 1.6 Verificações essenciais

Criar `test/crescentic-saw.test.mjs` cobrindo: raio de 15 mm em imagem não quadrada;
arco de 90°; giro preserva raio e abertura; troca de raio preserva centro e direção;
recalibração preserva o raio em mm.

A máquina tem pouca memória. Em `apps/web`, um comando por vez:

```text
node --max-old-space-size=1400 --max-semi-space-size=8 node_modules/typescript/bin/tsc --noEmit
node --no-warnings --max-old-space-size=900 --experimental-transform-types --test test/crescentic-saw.test.mjs
```

Rodar também, um a um: `paper-tplo`, `tplo-placement`, `tplo-viewer-placement`,
`scene-selection` e `workspace-plan-saving`. Atualizar testes que descrevem a marcação
em dois pontos, que deixa de existir. Não encerrar o servidor do usuário e não rodar
`test/calibration-workspace.test.mjs`.

### Roteiro para o usuário testar

1. Sem calibração, escolher "Lâmina": deve abrir a calibração.
2. Com calibração, criar: aparece no centro, com 15 mm de raio.
3. Conferir o tamanho: uma Medida do centro até a borda deve marcar 15 mm.
4. Mover, girar, abrir e fechar o arco e trocar o tamanho.
5. Selecionar uma Medida e voltar: a lâmina continua na tela.
6. Sair do caso e voltar: posição, direção e tamanho se mantêm.
7. "Iniciar corte": contorno e giro atuais funcionam.
8. Recalibrar: a lâmina mantém o raio em mm.

## Etapa 2 — cortar e girar (não iniciar)

- O arco da lâmina é o primeiro trecho do contorno. O usuário arrasta para desenhar o
  restante, e "Concluir" fecha com uma linha reta.
- O fragmento só gira, em torno do centro da lâmina.
- O painel mostra raio, rotação, circunferência (`2πr × graus / 360`) e corda
  (`2r × sen(graus / 2)`). "Reset" desfaz o corte e volta à lâmina.
- O contorno salvo aceita de 3 a 500 pontos.

## Etapa 3 — retirar o TPA antigo (não iniciar)

- Remover a entrada "TPA", a tabela de rotação e o protocolo clínico, com o código
  que ficar sem uso.
- Planos antigos continuam abrindo e seus dados não são apagados.

## Fora deste plano

Duas lâminas ligadas, LBL, cunha, reposicionador avulso, "Move Pivot / ACA" e implantes.
