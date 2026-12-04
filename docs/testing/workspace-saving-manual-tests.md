# O que testar: reestruturação do salvamento

Lista acumulada por etapa, para testar no quadro depois que todas estiverem
concluídas. Deixe o painel Network aberto, filtrando por `plan/edits`.
As Etapas 0 a 2 não mudaram o quadro.

## Etapa 3 — edição local

- [ ] Criar três linhas e alternar entre elas. Nenhuma requisição enquanto o ponteiro estiver no quadro.
- [ ] Mover uma linha, um ângulo e um círculo. Todas as alterações continuam no quadro, com seus valores.
- [ ] Sair do quadro. Em cerca de 500 ms sai um único PATCH com tudo.
- [ ] Sair e voltar em menos de 500 ms. Nada é enviado.
- [ ] Mover uma linha e criar outra durante o envio. Nada salta de volta nem perde a seleção.
- [ ] Trocar o quadrante de um cruzamento, recarregar a página e conferir que ele ficou salvo.
- [ ] Excluir uma linha, um ângulo, um círculo e as referências de TPA.
- [ ] Criar uma linha e excluí-la antes de sair do quadro. Nada fica para trás após recarregar.
- [ ] Desfazer e refazer várias vezes. Nenhuma requisição por tecla.
- [ ] Marcar só parte de um ângulo, cancelar e conferir que as outras alterações continuam.
- [ ] TPLO: criar, ajustar, clicar em Salvar, girar o fragmento e excluir.
- [ ] Recalibrar com alterações pendentes. Elas são gravadas antes e os valores usam a nova escala.
- [ ] Reiniciar o planejamento com alterações pendentes. Nada reaparece depois.
- [ ] Trocar de imagem e sair do caso com alterações pendentes. Elas são salvas antes de sair.
- [ ] Abrir a mesma imagem em duas abas e salvar nas duas. A segunda avisa do conflito e mantém as alterações.
- [ ] Ficar sem conexão, editar, reconectar. As alterações são enviadas no próximo gatilho.

## Etapa 4 — câmera e filtros no mesmo envio

- [ ] Mover uma linha, girar a imagem, mudar o brilho e sair do quadro. Sai um PATCH, não dois.
- [ ] Mudar só o zoom ou o brilho e sair do quadro. Sai um PATCH, e a visualização volta igual ao recarregar.
- [ ] Girar a imagem, sair do quadro e recarregar. A rotação volta igual.
- [ ] Só se a API recusar a visualização: as medidas são salvas em um segundo PATCH, sem ela, e o menu de recuperação do quadro oferece tentar de novo ou usar a visualização salva.
- [ ] Abrir a calibração, mover a câmera e confirmar a escala. Não aparece conflito.

## Etapa 5 — falhas, histórico e recuperação

- [ ] Derrubar a conexão durante um envio e reconectar. O quadro confere e salva no próximo gatilho, sem duplicar objetos.
- [ ] Com um salvamento em erro, continuar editando e navegando. Nada trava, e um único aviso aparece.
- [ ] No menu de recuperação, testar "Conferir", "Tentar novamente" e "Descartar alterações".
- [ ] Em duas abas, mudar só o zoom em uma e uma medida na outra. A medida é salva sem pedir descarte.
- [ ] Desfazer logo após sair do quadro, enquanto o envio está em andamento. O desfazer prevalece.

## Etapa 6 — limpeza

- [ ] Excluir um ângulo, um círculo e as referências de TPA enquanto outro envio está em andamento.
- [ ] Excluir uma osteotomia. O diálogo fecha sozinho.
- [ ] Conferir que não aparecem avisos de "salvo" a cada ajuste, só os de problema.
- [ ] Passar rapidamente por calibração, distância, ângulo, TPA e TPLO, procurando botões ou painéis faltando.
