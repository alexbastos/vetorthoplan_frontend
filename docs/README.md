# Documentação

Este diretório mantém contratos, decisões de produto e roteiros de validação
que continuam necessários. Relatórios de execução e comparações substituídas
ficam no histórico do Git; não manter uma nova cópia a cada rodada de trabalho.

Caminhos `tmp/` citados nos handoffs identificam evidências locais de investigação,
não versionadas nem necessárias ao build. Os resultados resumidos, hashes das fontes,
contratos e testes reproduzíveis permanecem nos arquivos do repositório; os anexos
de referência externos precisam ser obtidos separadamente para uma nova comparação.

## Produto e arquitetura

- [PRD](./prd-vetorthoplan.md): escopo, requisitos e validação clínica.
- [Vocabulário do domínio](../CONTEXT.md): casos, arquivos, radiografias e calibração.
- [Sistema de design](./design-system-inventory.md) e [movimento de autenticação](./auth-motion-contract.md).
- [OAuth/PKCE](./oauth-pkce.md) e [segurança HTTP](./security-http-surface-audit.md).
- [Contrato do token de organização](./organization-token-contract.md).

## Integração e trabalho pendente

- [Estado da integração](./clinical-remote-integration-status.md): entregue, pendências operacionais e débitos a revalidar.
- [Roadmap TPLO](./tplo-frontend-implementation-study-2026-10-27.md): próximos comandos, medidas, simulação, revisão e relatórios.
- [Plano de Distância](./distance-tool-implementation-plan.md): etapas curtas, arquitetura e critérios de aceite da primeira ferramenta de medição.
- [Plano de Ângulo](./angle-tool-implementation-plan.md): contrato conferido, etapas de integração e roteiro de aceite manual da próxima ferramenta de medição.
- [Plano de Círculo](./circle-tool-implementation-plan.md) com contrato, reaproveitamento e etapas da integração de raio, diâmetro e circunferência.
- [Plano de Referências anatômicas](./anatomical-references-implementation-plan.md): conjunto de quatro pontos, TPA, arquitetura compartilhada e etapas de integração/aceite manual.
- [Estudo de TPA — VPOP e projeto atual](./tpa-reference-comparison.md): fluxo da referência, comparação matemática e de interação, distinção de LBL e pontos para retomada.
- [Estudo da cena compartilhada do VPOP](./reference-shared-scene-study.md): coexistência, seleção contextual, relações entre ferramentas, operações parciais, histórico e salvamento.
- [Plano de reestruturação do salvamento](./workspace-saving-restructure-plan.md): comparação com a referência, alterações locais acumuladas, commit consolidado, ACK, histórico e etapas para migrar a cena.
- [Bloco B — cena persistente e seleção contextual](./workspace-scene-selection-implementation-plan.md): fonte integral da referência, etapas de visibilidade/seleção e validações automatizadas limitadas ao essencial, com aceite manual.
- [Plano de Osteotomia e simulação TPLO](./tplo-simulation-implementation-plan.md): contrato, transformação do fragmento, tabela de correção e etapas de integração/aceite manual.
- [Plano de navegação e gestos](./viewer-navigation-gestures-implementation-plan.md): reprodução da infraestrutura da referência com Hammer/Paper, câmera comum, seleção contextual, zoom, toque e compatibilidade com o backend.
- [Backend — persistência do estado visual](./backend-viewer-state.md): campos, unidades, câmera/filtros, CAS, compatibilidade e aceite de reabertura.
- [Plano de orientação do paciente](./patient-orientation-implementation-plan.md): controles na calibração e imagem, estado compartilhado, histórico e ativação coordenada da persistência.
- [Backend — orientação do paciente](./backend-patient-orientation.md): campo proposto, GET/PUT existentes, compatibilidade, preservação e critérios de aceite.
- [Backend — resumo das pendências de persistência](./backend-pendencias-persistencia.md): nota breve para encaminhar à equipe sobre estado visual e selectedQuads.
- [Backend — reset completo do plano](./backend-plan-reset.md): estado vazio, invalidação clínica, CAS e aceite da ação Reload.
- [Backend — histórico global](./backend-history-global.md): responsabilidades de persistência, CAS e resultados na restauração pelo fluxo existente.
- [Backend — selectedQuads](./backend-selected-quads.md): campo de quadrantes entre linhas, validação, reciprocidade e round-trip.
- [Contrato da calibração](./calibration-contract-2026-10-23.md): coordenadas, escala, revisão e restrição DICOM.
- [Implementação VPOP da calibração](./calibration-vpop-implementation-2026-12-01.md) e [revisão técnica](./calibration-vpop-review-2026-12-01.md): evidências da referência, adaptações ao contrato e regressões corrigidas.
- [Aceite da calibração](./calibration-acceptance-2026-10-26.md): roteiro visual e autenticado atualizado.
- [Checklist clínico](./clinical-api-0.9.0-manual-test-checklist.md): jornada integrada, upload, duplicidade, exclusão e isolamento.
- [Checklist OAuth](./testing/oauth-pkce-manual-test-matrix.md).

Detalhes de implementação ficam junto das features:
[casos](../apps/web/src/features/cases/README.md),
[autenticação](../apps/web/src/features/auth/README.md),
[configurações](../apps/web/src/features/settings/README.md) e
[cliente da API](../packages/api-client/README.md).

## Contratos e evidências que devem permanecer

| Arquivo em `openapi/` | Uso |
| --- | --- |
| `authentication-api.openapi.json` | Geração dos tipos de autenticação. |
| `authentication-api.snapshot.json` | Origem, versão e hash desse contrato. |
| `authentication-api.audit-2026-10-22.openapi.json` | Evidência da rota de token de organização, ainda ausente do canônico de autenticação. |
| `clinical-api.openapi.json` | Geração dos tipos clínicos e testes de contrato. |
| `clinical-api.snapshot.json` | Proveniência, hashes e contagens validados por `verify:clinical`. |
| `clinical-api.published-2026-12-03.openapi.json` | Fonte pública usada no canônico atual, com `viewer_state` e `selectedQuads`. |
| `clinical-api.published-2026-10-29.openapi.json` | Fonte anterior preservada para manter a proveniência do contrato de 29/10/2026. |
| `clinical-api.published-2026-10-28.openapi.json` | Contrato anterior usado nos testes de evolução dos campos de apresentação do plano. |
| `clinical-api.duplicate-2026-10-23.openapi.json` | Contrato original dos cálculos geométricos de calibração; usado nos testes e na reprodução da evidência. |

A fixture `testing/calibration-contract-fixtures-2026-10-23.json` contém
resultados do backend fixado por commit. O script
`testing/capture-calibration-contract.py` reproduz essa captura. Não substituir
seus hashes por um contrato novo: os testes precisam conservar a origem real
dos resultados.

## Testes e manutenção

`apps/web/test/` contém testes automatizados em uso e duas fixtures compartilhadas.
`pnpm --filter web test` descobre todos os `test/*.test.mjs`; os arquivos API,
BFF e workspace verificam camadas diferentes do mesmo fluxo.

Antes de remover um arquivo, conferir imports, leituras de fixtures, scripts e
links Markdown. Remover um teste apenas quando sua responsabilidade deixou de
existir ou sua cobertura foi substituída. Para novos trabalhos, atualizar o
documento de referência correspondente em vez de criar relatórios datados de
cada execução. Resultados automatizados não aprovam, por si só, o aceite real.
