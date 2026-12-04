# Lâmina de TPLO — ajustes no backend

## O que estamos ajustando

A "Simulação TPLO" passa a ser uma lâmina que o médico posiciona, gira e dimensiona
direto na radiografia. Ela continua sendo o objeto `TPLO` em `document.objects[]`.
O TPA passa a ser lido pelo ângulo entre duas linhas de medida, sem os quatro pontos
anatômicos.

Rotas: `GET` e `PUT /api/v1/images/{image_id}/plan`. Nenhuma rota nova é necessária.

## 1. Criar o campo `cutting_arc_degrees` no objeto `TPLO`

Abertura do arco de corte, em graus.

- Número maior que 0 e menor que 360.
- Opcional. Quando não vier, considerar `90`, para os planos antigos continuarem válidos.
- Salvar e devolver o valor. Não entra em nenhum cálculo.

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "type": "TPLO",
  "center": { "x": 0.42, "y": 0.31 },
  "edge": { "x": 0.47, "y": 0.36 },
  "rotation_degrees": 0,
  "cutting_arc_degrees": 90,
  "fragment": null
}
```

## 2. Aceitar a lâmina parcialmente fora da imagem

Em objetos `TPLO`, aceitar valores negativos e maiores que 1 em `center.x`, `center.y`,
`edge.x` e `edge.y`. É o mesmo ajuste já pedido para os extremos de `LINE`. Os pontos de
`fragment` continuam entre 0 e 1.

## 3. Tamanho da lâmina em raio

O frontend passa a usar raio. O objeto `TPLO` não precisa mudar: o raio é a distância
entre `center` e `edge`, e `simulation.radius_mm` já é devolvido em raio.

O campo `tplo.blade_diameter_mm` deixará de ser preenchido pelo frontend.

## 4. Descontinuar o TPA calculado pelos quatro pontos

O frontend deixará de enviar `tplo_landmarks` em planos novos e de consultar
`/api/v1/tplo/rotation-table` e `/api/v1/tplo/clinical-protocol`.

- Manter `tplo_landmarks`, `tplo_measurement` e `tplo_correction` opcionais.
- Não apagar esses dados dos planos existentes.
- Confirmar que `validate`, `review` e `finalize` aceitam um plano sem esses campos.

As rotas e os campos podem ser removidos depois, quando avisarmos que o frontend não os
usa mais.

## Prioridade

Os itens 1 e 2 são os necessários para a lâmina. O item 4 só precisa da confirmação por
enquanto.
