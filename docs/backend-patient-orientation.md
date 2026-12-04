# Persistência da orientação do paciente

Adicionar ao estado visual do plano uma preferência por radiografia com duas
opções, `left` e `right`. O frontend terá controles para essa escolha na
calibração e nas opções da imagem. A propriedade deve sobreviver a salvamentos,
troca de ferramentas e reabertura, usando o fluxo de plano já existente.

**Status: extensão proposta, ainda não disponível no contrato verificado em
03/12/2026.** Implementar e publicar o contrato antes de ativar o envio no frontend.

## Campo a adicionar

Caminho JSON exato:

```text
document.viewer_state.patient_orientation
```

Estender o schema `ViewerState` existente:

```ts
type PatientOrientation = "left" | "right";

type ViewerState = {
  version: 1;
  camera: ViewerCamera | null; // contrato atual, sem alteração
  display: ViewerDisplay;     // contrato atual, sem alteração
  patient_orientation?: PatientOrientation;
};
```

`patient_orientation` fica na raiz de `viewer_state`, ao lado de `camera` e
`display`. É opcional para compatibilidade com planos antigos. Quando presente,
aceitar somente as duas strings minúsculas indicadas. Rejeitar `null`, string
vazia, `LEFT`, `RIGHT`, números, booleanos e demais valores com o erro de
validação existente. Manter a rejeição de propriedades desconhecidas; adicionar
esse campo à lista permitida em vez de abrir o schema inteiro.

Não alterar `version: 1` nesta extensão aditiva. Os leitores estritos precisam
ser atualizados de forma coordenada antes da exposição do campo.

## Significado e independência clínica

O valor representa a opção de orientação visual da cena escolhida pelo usuário.
O default efetivo é `left`. Não inferir o valor a partir de lateralidade ou dos
metadados DICOM.

Não reutilizar nem modificar:

- `image_orientation_patient`, que representa orientação DICOM com seis números;
- `tplo.laterality`, que identifica lateralidade clínica;
- `clinical_validation.orientation_confirmed`, que registra confirmação clínica;
- `viewer_state.camera.mirrored` ou `rotation_degrees`, que transformam a câmera;
- `image_transform`, os pontos de medidas, a calibração ou os resultados oficiais.

Mudar somente essa preferência não deve recalcular medidas nem invalidar
aprovação/validação clínica. Trata-se de uma propriedade de apresentação. Caso
existam regras internas que impeçam essa separação, informar antes de implementar
um efeito clínico diferente.

## Rotas existentes

Estender os modelos usados por:

```text
GET /api/v1/images/{image_id}/plan
PUT /api/v1/images/{image_id}/plan
```

O PUT continua recebendo `{base_revision, document}`. Não criar endpoint novo.
O comando `viewer-state-set` existe apenas entre o navegador e o BFF; não é um
novo `kind` a implementar na API clínica.

Exemplo de **fragmento do documento** em uma escrita válida:

```json
{
  "viewer_state": {
    "version": 1,
    "camera": null,
    "display": {
      "brightness": 100,
      "contrast": 100,
      "inverted": false
    },
    "patient_orientation": "right"
  }
}
```

O frontend/BFF acrescenta esse fragmento ao documento completo mais recente e
envia a revisão atual. Não substituir o documento clínico inteiro pelo exemplo.
Permitir a escolha com `camera: null`, antes de haver câmera mensurada ou
calibração concluída, respeitando as permissões gerais de edição do plano.

## Ausência, atualização e reset

| Situação | Regra solicitada |
| --- | --- |
| Plano legado sem `viewer_state`, ou com `viewer_state: null` | Orientação efetiva `left`; leitura não escreve nem avança revisão. |
| Estado visual existente sem a propriedade nova | Orientação efetiva `left`; continuar aceitando o documento legado. |
| PUT com `patient_orientation: "left"` ou `"right"` | Gravar exatamente a opção recebida. |
| PUT com objeto `viewer_state` válido que omite apenas `patient_orientation` | Preservar o valor já armazenado; se não houver, manter o default efetivo `left`. Isso evita perda em uma escrita de câmera/filtros feita por cliente anterior. |
| PUT com `viewer_state: null` | Limpeza explícita do estado visual inteiro; orientação efetiva volta a `left`, conforme o reset existente. |
| PUT que omite `viewer_state` inteiro | Manter as regras atuais desse campo; a extensão não autoriza apagá-lo implicitamente. |

A regra de preservação da propriedade omitida é parte desta proposta de
compatibilidade. Ela deve ser aplicada sob o mesmo controle atômico de revisão
do PUT. O cliente novo envia a opção explicitamente nas escritas visuais; para
voltar de `right` para `left`, envia `left`.

GET e resposta do PUT devem conservar um valor explicitamente persistido.
Para documentos legados, a ausência pode continuar ausente; os consumidores
interpretam essa ausência como `left`. Não converter valor inválido em default
nem descartar a propriedade na serialização.

## Persistência e concorrência

1. Incluir a propriedade nos DTOs/schemas de entrada e saída, armazenamento e
   em todos os caminhos que reconstruam o documento do plano.
2. Escritas de medidas, calibração e outros campos devem preservar o estado
   visual confirmado, incluindo a orientação. O reset completo limpa o estado
   conforme o contrato já existente.
3. Manter autorização e isolamento atuais por organização, caso e imagem.
4. Validar `base_revision` atomicamente. Sucesso avança uma revisão; conflito
   retorna o 409 existente sem escrita parcial. Não salvar a preferência fora do
   mesmo controle de revisão do plano.
5. Validar antes da escrita. Uma entrada inválida não deve mudar orientação,
   revisão, câmera, medidas ou resultados.
6. Uma escrita visual anterior ao reset não pode ressuscitar a escolha antiga.
7. Atualizar o OpenAPI publicado, exemplos e os modelos relacionados. Informar
   ambiente, versão/identificador do contrato e disponibilidade da implantação
   para que o frontend regenere o cliente e ative o recurso.

## Aceite solicitado à equipe

- [ ] Campo presente no OpenAPI, validadores, armazenamento, GET e resposta PUT.
- [ ] Plano antigo continua legível e não sofre escrita só por ser consultado.
- [ ] Salvar `right` e consultar GET devolve `right`, inclusive com `camera: null`.
- [ ] Salvar `left` após `right` troca a opção sem alterar os dados clínicos.
- [ ] Salvar câmera/filtros ou uma medida preserva a orientação existente.
- [ ] Omitir apenas a propriedade em uma escrita visual preserva `right` já salvo.
- [ ] Valores inválidos retornam validação sem escrita parcial ou avanço de revisão.
- [ ] Alteração visual isolada preserva resultados e validação clínica.
- [ ] Reset com `viewer_state: null` limpa a orientação e respeita CAS.
- [ ] Concorrência e isolamento seguem o mesmo comportamento do restante do plano.

Retornar a disponibilidade da extensão e qualquer divergência dessas regras
antes da ativação do envio no frontend. A adição é independente da investigação
do HTTP 422 no salvamento de rotação; não assumir que ela corrige aquele erro.
