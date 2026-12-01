# Revisão da calibração VPOP — 01/12/2026

Revisão posterior à implementação das etapas 0–6, conferida contra o pedido original, o [handoff da implementação](./calibration-vpop-implementation-2026-12-01.md), seu diff e as evidências da referência. Os hashes dos arquivos entregues anteriormente coincidiam com o início desta revisão. A branch e as alterações dos outros trabalhos foram preservadas; não existe índice `.codegraph`.

## Problemas comprovados e corrigidos

| Prioridade | Antes | Depois | Evidência / adaptação |
| --- | --- | --- | --- |
| P2 | O ponteiro era limitado ao retângulo da imagem antes de aplicar o offset da captura e as restrições do círculo. Um círculo com centro `(500,250)`, borda `(600,250)`, capturado em `(500,320)` e levado a `(500,570)` parava em `y=430`, embora o contrato permitisse `y=500`. Alças capturadas fora do centro também podiam parar antes da borda. | Durante um arraste já capturado, a conversão mantém o ponto original sem corte; a geometria aplica seus próprios limites depois do offset. Criação continua limitada à imagem. A ponta oposta do diâmetro pode cruzar a borda, com centro/borda válidos. | Regressão com Paper real falhou antes e passou depois; cobre translação, ponta oposta externa e alças de linha/círculo até a borda inclusiva. Reutilizado `image-coordinate-map`, sem duplicar a inversa da câmera. |
| P2 | O editor recusava ajustes de linha abaixo de 2 px e círculo abaixo de 1 px de raio, embora o contrato aceite pontos distintos e a própria calibração pudesse ser salva com esses tamanhos. | Arraste e teclado exigem tamanho finito e positivo. Resultados degenerados continuam recusados. | Teste real de Paper reproduziu o bloqueio; regressão de teclado cobre ajustes subpixel e recusa de tamanho zero. Não foi inventado mínimo físico ou mínimo de geometria a partir do tamanho visual das alças. |
| P2 | Durante a prévia de arraste/seta, Salvar continuava disponível e poderia capturar a geometria anterior, pois a prévia só é consolidada na soltura/último key-up. | Calibração participa do canal de atividade já existente do viewer. O painel bloqueia confirmação/controles durante a atividade; `save()` também verifica um ref síncrono e vinculado à identidade. A soltura consolida a geometria antes de liberar Salvar. | Regressão de workspace falhou antes. Verifica ponteiro e teclado, zero PUT durante a prévia e um PUT com a geometria final após a soltura. Não foi criado autosave de calibração. |
| P2 | Após erro de leitura, o retry assíncrono de Calibrar verificava montagem/contador, mas não o QueryClient/caso/imagem capturados. | A resposta do retry só pode abrir o editor na mesma identidade e entrada. | Guard alinhado ao de confirmação e foco. Regressão troca QueryClients com os mesmos IDs enquanto a resposta antiga está pendente. |
| P2 | Em imagens grandes, diferenças de ponto flutuante no percurso original → normalizado → original podiam exceder a tolerância absoluta de `1e-12` da cena. O ACK local não encerrava o estado pendente, e uma restauração posterior do histórico podia ser ignorada visualmente. | A igualdade usada para reconciliar a cena considera a magnitude dos números (`4 × Number.EPSILON`), mantendo uma tolerância absoluta mínima. Os próprios pontos continuam sem arredondamento. | Regressão com matriz 50001 × 27003 reproduziu `pending:true` após o ACK e passou após a correção. Verifica também a aceitação da geometria restaurada pelo histórico. |

As restrições de borda, revisão/CAS e recuperação pertencem ao contrato local. A soma de delta preservando a captura, os raios 20/100, o traço 2 e o ciclo temporário têm evidência na referência já registrada no handoff. Nenhum comportamento novo foi atribuído ao VPOP por inferência.

## Conferências sem alteração de contrato

- O payload continua `baseRevision` + `calibration`, com pontos normalizados pela largura/altura originais e sem resultados calculados pelo frontend.
- `REFERENCE_CIRCLE` continua enviando centro/borda e diâmetro conhecido; a extremidade oposta do diâmetro não passou a ser exigida pelo backend.
- O fator oficial não recebe compensação adicional de raster/câmera. O caso 25,5 mm / 100 px → 0,255 mm/px e 400 px → 102 mm permanece coberto.
- Confirmação válida, cancelamento, conflito, resposta incerta, recuperação por GET e isolamento entre imagens permanecem pelo writer existente.
- O enquadramento continua consumível uma vez, preserva orientação/espelhamento e não executa reset do plano.
- As duas leituras independentes não encontraram gravação incidental de distância no handoff atual. Abrir ferramenta e criar rascunho intocado continuam diferentes de persistir uma LINE.

## Validação

**Revisão técnica concluída: 247 testes distintos aprovados.** Logs em `tmp/calibration-review-20261201/`:

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Geometria, Paper, interação, câmera, raster, API/BFF e histórico — 11 arquivos completos | 223/223 | `regressions-final.log` |
| Cenários pertinentes do workspace, incluindo as regressões de confirmação/sessão e os sete testes antigos atualizados | 24/24 | `workspace-final.log` |
| Rodada isolada dos sete testes antigos após atualização | 7/7, já incluídos nos 24; não somados novamente | `migrated-workspace.log` |
| TypeScript do app | Exit 0 | `typescript-final.log` |
| ESLint dos arquivos de produção e testes alterados | Exit 0 | `eslint-final.log`, `eslint-workspace-final.log` |
| Whitespace do diff | Sem erros | `git diff --check` nos arquivos alterados |

Os sete testes antigos exigiam `initialDistance`/`distanceId` no comando de calibração, comportamento já retirado do schema de produção antes desta revisão. Foram atualizados para verificar: preservação de qualidade/objetos, retry após erro e remount, linha/círculo sem objeto incidental, criação de LINE somente por comando explícito de distância, recuperação por GET e calibração de plano cheio sem criação de distância. O simulador de backend dos testes também deixou de aceitar a antiga criação incidental. Isso não foi uma migração da API nem dos dados clínicos.

O teste de sessão substituída mantém um observador do QueryClient antigo e verifica que sua leitura realmente terminou com sucesso, evitando aprovar o caso apenas porque uma requisição foi cancelada ao desmontar o observer do workspace. O editor da sessão nova permanece fechado e nenhum PUT/PATCH é emitido.

As execuções usam Node 24 com `--experimental-transform-types` por causa das parameter properties preexistentes. O ESLint foi executado com as regras locais e o parser TypeScript já instalado, como no handoff anterior; a configuração padrão do projeto continua sem esse parser. Alguns testes existentes emitem avisos de `act`. Não foi declarado aceite da suíte completa de todo o repositório ou de rasterização no navegador/dispositivo.

Backend: nenhuma alteração necessária ou executada. Não foram instaladas dependências. Aceite visual, dispositivos e integração remota autenticada continuam pendentes; testes headless e transporte sintético não os substituem.
