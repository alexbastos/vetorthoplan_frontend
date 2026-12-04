# Inventario do design system

Este documento registra a base visual importada e orienta sua migracao para o
Orthovet. A direcao visual adotada e a referencia Aqua Voice: superficies
quase brancas, hierarquia tipografica leve, controles compactos e um unico azul
saturado como sinal funcional.
As marcações sobre radiografias têm uma paleta semântica própria, separada
dos estados e cores da interface.

As fontes pagas da referencia nao fazem parte do projeto. Geist Sans substitui
PP Neue Montreal e Geist Mono permanece nos usos tecnicos.

## Fundacao atual

- Tailwind CSS 4, shadcn e primitivas Radix.
- Geist Sans e Geist Mono no shell; TTFs locais adicionais usados apenas em uma
  visualizacao Three.js da landing page.
- Temas claro e escuro controlados por classe `.dark`.
- Escala de espacamento de `0.25rem` a `4rem`.
- Raios de `0.25rem`, `0.5rem`, `0.75rem`, `1rem` e `full`.
- Duracoes de movimento de 100, 150, 200 e 300 ms, com suporte global a
  `prefers-reduced-motion`.
- Breakpoints padrao do Tailwind, com uso adicional de container queries.
- Tokens de componentes para Button, Input, InputField, Checkbox e Card.

## Contrato semantico

Os componentes novos devem preferir os tokens padrao `background`, `foreground`,
`card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`,
`border`, `input` e `ring`.

Textos principais usam Obsidian `#171719` no tema claro por meio de
`--color-text-primary`, incluindo o alias `foreground`. No tema escuro,
esse token continua usando Paper White. Abas ativas herdam `foreground`
no texto, sublinhado e preenchimento do contador.

As extensoes necessarias ao shell usam nomes de funcao, nao de cor ou produto:
`workspace`, `stage`, `raised`, `inverse`, `hover`, `selected`,
`content-secondary`, `content-disabled`, `success`, `warning` e `info`.

O namespace visual legado `capta-*` foi removido. Componentes e features usam
somente tokens semanticos; identificadores internos de SVG e o componente de
logo antigo permanecem ate a etapa dedicada a assets de marca.

## Componentes reutilizaveis

### Marcações radiográficas

A paleta fornecida para o produto fica em `globals.css`, no namespace
`--radiograph-mark-*`. Seus valores são iguais nos temas claro e escuro;
o tema do aplicativo não muda a cor de uma marcação sobre a mesma imagem.

| Token | Cor | Uso visual |
| --- | --- | --- |
| `--radiograph-mark-attention` | Vermelho `#FF3B30` | Marcações de atenção. |
| `--radiograph-mark-interest` | Amarelo suave `#D6C66B` | Círculo de calibração, áreas de interesse e contornos. |
| `--radiograph-circle-stroke-width` | `1.25px` | Espessura dos contornos circulares, constante durante o zoom. |
| `--radiograph-mark-anatomy` | Verde `#00E676` | Referências anatômicas e segmentações. |
| `--radiograph-mark-measurement` | Ciano `#00D9FF` | Calibração, ângulos e alinhamentos; linhas de medida usam os tokens de seleção abaixo. |
| `--radiograph-mark-line-selected` | Ciano `#00DBFE` | Linha de medida e seu valor quando selecionada/destacada, inclusive as duas linhas de um cruzamento selecionado. |
| `--radiograph-mark-line-unselected` | Verde `#86FF7A` | Linha de medida e seu valor sem destaque, mesmo sem nenhuma seleção na cena. |
| `--radiograph-mark-accent` | Laranja `#FF9500` | Destaque complementar reservado. |

O `@theme inline` expõe os aliases `radiograph-attention`, `radiograph-interest`,
`radiograph-anatomy`, `radiograph-measurement` e `radiograph-accent` para classes
Tailwind. SVGs podem consumir os tokens diretamente. Essas cores são convenções
visuais do produto; não atribuem achados ou diagnósticos automaticamente.

Linha de calibração, diâmetro e suas alças usam
`--radiograph-mark-measurement` (ciano) em todas as etapas. Na Distância, a linha
ativa e suas alças usam `--radiograph-mark-line-selected`; linhas deselecionadas
usam `--radiograph-mark-line-unselected`, sem depender de quantidade de linhas,
ferramenta ativa ou confirmação remota. Ao selecionar um cruzamento, ambas as
linhas envolvidas recebem destaque ciano. Linha e valor compartilham a cor de
seleção; a espessura da linha permanece em 2 pixels de tela. O contorno circular
usa `--radiograph-mark-interest` (amarelo), inclusive durante ajustes.
Não usar tokens de seleção da interface nos desenhos da radiografia.
Na Distância, linha, extremidades e valor não têm contorno de contraste.
O rótulo acompanha o ângulo do segmento, com tamanho visual constante e correção
de espelhamento para continuar legível. Seleção de botões/cards e notificações
mantêm seus próprios tokens. Os demais usos da paleta entram nas respectivas
ferramentas. O antigo token exclusivo de círculo permanece removido; a cor
amarela vem da paleta compartilhada de marcações radiográficas.

### Ordem dos objetos na radiografia

`PaperSceneOrder` estabelece a pilha padrão, de trás para frente: radiografia e
textura do fragmento → cortes/serras TPLO → medidas de distância e círculos →
referências anatômicas → ângulos → cruzamentos → marcador ativo de calibração/medida.
Círculos ocupam o nível das medidas; o conjunto de landmarks ocupa o nível
anatômico. São as correspondências das ferramentas existentes no produto com
a ordenação por classe observada na referência.

Ao selecionar um objeto, somente seus desenhos, valores e controles passam
temporariamente ao grupo `selected-tools`, acima da pilha padrão. Um cruzamento
selecionado leva junto suas duas linhas. Os outros objetos da mesma ferramenta
permanecem em seu nível. Na troca ou remoção da seleção, os itens retornam aos
pais e posições originais, conservando identidade e coordenadas. Quadros locais
de um mesmo gesto não refazem essa troca de pais.

O clique considera a ordem do Paper. Um cruzamento atrás de um controle
selecionado de outra ferramenta não captura seu clique; interiores transparentes
não escondem os objetos desenhados dentro deles. A textura do fragmento permanece
no grupo de rasters, abaixo das marcações, inclusive ao selecionar um corte.
Essa ordem é apenas de apresentação e não muda o contrato de persistência.

### Interface e componentes

No quadro de planejamento, o botão Menu na barra superior do visualizador abre
Ferramentas e Imagem em `CaseWorkspacePanel`, retomando a última opção usada.
O seletor aparece somente nesse menu; informações do caso e arquivos conservam
seus próprios cabeçalhos e acessos laterais. As duas opções ocupam toda a largura
do cabeçalho, sem espaço reservado para reload. A calibração reúne espelhamento
do raio-x sob o rótulo Orientação, forma do marcador, escala e Cancelar/Confirmar
logo abaixo dos controles, sem o cabeçalho antigo nem o botão de recarregar.
Linha e Círculo usam opções compactas de texto com o mesmo hover, seleção e
bordas de Medidas. Inverter cores fica somente nas opções de Imagem.
O seletor usa `aria-pressed`,
foco visível e os tokens neutros do projeto. O conteúdo rola abaixo do cabeçalho.
Os estilos ficam em `case-workspace-panel.module.css`; espelhamento e inversão
ficam em `image-display-controls.tsx`; a calibração usa somente espelhamento.

Na area autenticada, Sidebar e Header compartilham a superficie Neutral 50
`#FAFAFA`, enquanto o palco principal usa Neutral 0 `#FFFFFF`. Os botoes
primarios usam Neutral 800 no tema claro e Neutral 200 no tema escuro, sempre
com raio completo; a variante secundaria preserva a hierarquia por meio de
borda e fundo transparente. Cards usam a mesma superficie do palco, com borda
e sem sombra de preenchimento, e controles interativos compartilham o token de
hover da Sidebar. Abas inativas usam `#8F8F8F`, descricoes usam Neutral 400
`#A3A3A3` e os icones da navegacao de Configuracoes seguem a familia SVG
preenchida de 20 px com `currentColor`: `#BBBBBB` no estado inativo e `#555555`
no estado ativo. A superficie de hover identifica permanentemente somente a
aba ativa; passar o cursor por abas inativas nao altera fundo, texto ou icone.
A busca global usa uma superficie Neutral 100 dedicada no tema claro e uma
superficie neutra equivalente no tema escuro. Quando ativa, muda para a
superficie branca do palco e recebe somente uma sombra leve, sem borda. Aneis e
bordas de foco usam o token semantico `--color-border-focus`: Neutral 800 no
tema claro e Neutral 200 no tema escuro, sem reutilizar o azul funcional da
marca. O alias `muted` inteiro foi neutralizado: Neutral 100 para superficies e
Neutral 500 para conteudo no tema claro; Neutral 800 e Neutral 400 cumprem os
mesmos papeis no tema escuro, eliminando o antigo cinza azulado dos consumidores.
Os icones da Sidebar formam uma familia distinta das abas internas: SVGs de
contorno de 20 px, `viewBox` 24, traco de 1.5 px e extremidades arredondadas.
Eles usam tokens proprios para os estados padrao e ativo; os icones das abas
continuam preenchidos.

`Button` oferece `pill` para acoes neutras em superficie branca, com sombra
suave e hover cinza, e `pillOption` para opcoes de acesso com borda leve,
sombra mais projetada e sem alteracao no hover. O tamanho `lg` mede 56 px de
altura, usa texto de 16 px e padding horizontal de 24 px; o tamanho padrao
permanece em 40 px. `Input`, `InputField` e `PasswordInputField` aceitam
`variant="pill"`: altura de 36 px, raio completo e borda cinza de 1 px que
passa a 2 px no foco. Os valores de superficie, borda, sombra e medidas ficam
nos tokens `--control-pill-*`, `--button-pill-*` e `--input-pill-*` em
`globals.css`.

O editor focado de casos usa os tokens `--case-editor-canvas`,
`--case-editor-input-surface`, `--case-editor-input-border`,
`--case-editor-input-border-focus`, `--case-editor-placeholder` e
`--case-editor-radio-active`. No tema claro, o canvas usa Neutral 100
(`#F5F5F5`), os campos usam Neutral 50 (`#FAFAFA`), a borda usa `#F0F0F0`, o
foco usa `#D0D0D0` e o placeholder usa `#C0C0C0` em 13 px. Os radios
selecionados preservam o anel externo e usam um núcleo azul amplo. O escopo
`data-case-editor` mantém essas decisões isoladas dos formulários de outras
áreas do produto.

O icone de femea nos detalhes do paciente usa o token semantico
`--color-patient-sex-female`: Pink 600 (`#DB2777`) no tema claro e Pink 400
(`#F472B6`) no tema escuro. Esses tons ficam na paleta como
`--color-pink-600` e `--color-pink-400`; o icone de macho conserva o azul
funcional do editor.

`Sonner` usa os tokens `--toast-*`: superficie branca, titulo e icone Obsidian,
descricao Pewter, borda Linen e sombra de baixa opacidade para notificacoes
neutras e legiveis.

Erros de upload usam esse Sonner com o título “Envio não concluído” e a
descrição da falha. A linha do arquivo mantém o status curto, tentar novamente
e remover, sem descrição longa nem ícone de alerta. Atualizações da fila não
repetem o mesmo aviso; uma nova tentativa que falha pode notificá-lo novamente.

Ordem de migracao:

1. Button.
2. Input e InputField.
3. Card.
4. Select, Dropdown e Checkbox.
5. DatePicker e Calendar.
6. Feedback, Sonner e estados vazios.
7. Modais e loaders.
8. Shell, header, sidebar e navegacao.
9. Autenticacao.
10. Paginas completas.

## Padrão de HTML/JSX conciso

Adotado em 03/12/2026. A concisão deve vir de semântica clara, estilos
encapsulados e atributos com função comprovada. O objetivo é simplificar
a manutenção, preservando comportamento, acessibilidade e integração.

### Exemplo implementado: controle de rotação

Arquivos de referência para a revisão dos demais componentes:

- [ViewerRotationDial](../apps/web/src/features/cases/components/viewer-toolbar.tsx).
- [CSS Module do dial](../apps/web/src/features/cases/components/viewer-rotation-dial.module.css).

Antes, o botão misturava a classe do componente com várias utilitárias,
um atributo de diagnóstico e um tooltip extenso. Exemplo representativo:

```html
<button
  type="button"
  aria-label="Girar imagem"
  data-viewer-rotation-dial="true"
  data-rotation-degrees="0"
  title="Arraste o dial para girar a imagem. Setas movem a imagem; vírgula e ponto giram 1°. (0°)"
  class="dial shrink-0 cursor-grab touch-none bg-[var(--color-obsidian)] outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
  style="transform: rotate(0deg);"
>
  <div aria-hidden="true" class="handle"></div>
</button>
```

Agora, a estrutura tem uma classe por elemento, com os estados visuais
definidos no CSS Module:

```html
<button
  type="button"
  aria-label="Girar imagem"
  data-viewer-rotation-dial=""
  class="dial"
  style="transform: rotate(0deg);"
>
  <div aria-hidden="true" class="handle"></div>
</button>
```

Os nomes `dial` e `handle` nos exemplos são lógicos; o Next.js gera nomes
de classe com escopo e hash no HTML real. Esses nomes gerados são esperados.
O atributo nativo `disabled` também aparece quando o controle está indisponível.

| Elemento | Critério aplicado |
| --- | --- |
| `button` e `type="button"` | Semântica e comportamento nativos. |
| `aria-label` | Nome acessível do controle sem texto visível. |
| `aria-hidden` | Oculta o marcador puramente decorativo dos leitores de tela. |
| `data-viewer-rotation-dial` | Mantido porque o visualizador o usa para direcionar os atalhos de teclado. |
| `data-rotation-degrees` | Removido: era diagnóstico redundante com a rotação aplicada ao botão. |
| `title` e props auxiliares | Removidos desse componente: eram texto auxiliar excessivo e formatação usada apenas no tooltip. |
| `class` | Uma classe de componente; cores continuam usando os tokens do projeto. |
| `style` | Mantido apenas para a transformação dinâmica calculada durante o arraste. |
| Foco, hover, active e disabled | Preservados no CSS, incluindo foco visível e aparência indisponível. |

### Como aplicar esse padrão na revisão geral

1. Começar pelo elemento semântico correto e manter a árvore mínima que
   sustenta layout, interação e acessibilidade. Remover wrappers após
   conferir suas funções de posicionamento, portal, foco e eventos.
2. Usar CSS Modules ou componentes compartilhados para conjuntos extensos
   e recorrentes de estilos. Tailwind continua adequado para composições
   simples; a revisão não exige converter toda a aplicação para CSS Modules.
3. Manter props e atributos com finalidade concreta. Antes de remover IDs,
   `data-*` ou `aria-*`, verificar consumidores em seletores, eventos,
   bibliotecas e testes. Atributos gerados por Radix ou pelo framework não
   devem ser removidos por parecerem verbosos.
4. Separar instruções necessárias ao usuário de metadados de diagnóstico.
   Preservar labels, descrições de formulário e mensagens de validação.
   Avaliar tooltips redundantes ou extensos no contexto de cada controle.
5. Reservar estilos inline para valores dinâmicos, como transformações e
   posições calculadas. Definir os estados visuais no componente ou CSS.
6. Trabalhar por família de componentes, mantendo cálculos, eventos,
   salvamento e contratos da API. Apresentar antes/depois e os motivos dos
   atributos mantidos ou retirados.

Neste exemplo, o ajuste é estrutural: mantém o ponto de 12 px, os eventos
de mouse, o teclado comum do visualizador e o encaixe em zero de até 2°.
A validação funcional e visual permanece manual, conforme solicitado pelo
usuário; a checagem estática de tipos continua aplicável.

## Divida visual identificada

- Classes `capta-*` ainda aparecem em componentes e features legadas.
- Landing e home concentram cores, medidas, sombras e layouts arbitrarios.
- Existem assets especificos de governo em landing, home e autenticacao.
- O componente de logo referencia `logo_currentColor.svg`, que nao existe.
- A landing combina GSAP, WebGL/Three.js e CSS, aumentando o custo de uma troca
  visual ampla.
- Textos legais e de produto precisam de revisao editorial/juridica, nao de
  substituicao automatica.

## Direcao recebida

- Canvas Paper White `#fafbfc`, palco neutro Showcase `#f4f4f4`, bandas Mist
  `#f3f7fa` e cards Fog `#f2f6fa`.
- Inkstone `#292c3d` para titulos, Slate `#3e4150` para corpo e Pewter
  `#686a76` para texto secundario.
- Neutral 800 `#262626` como preenchimento de acao principal no tema claro e
  Neutral 200 `#e5e5e5` no tema escuro.
- Sky Signal `#67beff` permanece como sinal funcional da marca.
- Electric Iris `#4288ff` fica reservado aos acentos funcionais da marca;
  links de texto usam a variante acessivel `#3270db` sobre Paper White. Foco e
  selecao de controles usam o token neutro `--color-border-focus`.
- Bordas Linen `#e5e8ec`, sombras de baixa opacidade e raios entre 8 e 20 px.
- Titulos Geist Sans peso 200, sem tracking negativo.
- Layout de ate 1200 px, blocos de leitura de ate 680 px e ritmo vertical de
  80 a 120 px.

Os botoes primarios usam texto branco sobre Neutral 800 no tema claro e
Neutral 900 sobre Neutral 200 no tema escuro, preservando contraste WCAG AA.

## Insumos ainda pendentes

- Logo principal e suas variantes para fundos claros e escuros.
- Referencias visuais ou arquivo de design com estados responsivos.
- Direcao para ilustracoes, iconografia, fotografia e motion.
- Confirmacao sobre o futuro do dark mode; ele permanece compativel por ora.
- Cores finais para estados de sucesso, alerta e erro. Os tons funcionais atuais
  ficam restritos a feedback ate essa definicao.

Enquanto esses itens estiverem pendentes, a migracao nao deve inventar logo,
fotografia ou ilustracao proprietaria.
