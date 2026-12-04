# Medidas de distância com pontos fora da imagem

## Objetivo

Permitir salvar e recuperar linhas de distância cujos extremos ultrapassem os limites da imagem, preservando a geometria e o cálculo oficial do segmento completo.

## Caminhos da API

- `GET /api/v1/images/{image_id}/plan`
- `PUT /api/v1/images/{image_id}/plan`

O PUT mantém o corpo existente com `base_revision` e `document` completo. GET e PUT devem devolver os extremos persistidos em `document.objects[]`.

## Campos a ajustar

Em objetos com `type: "LINE"`, aceitar valores negativos e maiores que 1 nos campos:

- `start.x` e `start.y`
- `end.x` e `end.y`

Hoje esses campos usam `PlanPoint`, restrito a `[0,1]`. Criar um ponto específico para LINE, por exemplo `PlanLinePoint`, com componentes numéricos finitos. Manter as restrições atuais das demais ferramentas.

As coordenadas continuam normalizadas pela imagem original: `x × width_px` e `y × height_px`. Não representam porcentagens do viewport.

## Exemplo de LINE a aceitar

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "type": "LINE",
  "start": { "x": -0.125, "y": 0.5 },
  "end": { "x": 1.125, "y": 0.5 },
  "label": "Distância 1",
  "visible": true,
  "locked": false
}
```

É um recorte de `document.objects`; os demais campos do plano continuam presentes no PUT.

## Regras de gravação e cálculo

1. Aceitar essa geometria na criação, atualização, leitura e restauração do plano. Um PUT que altere outro campo também deve preservar as LINEs externas já salvas.
2. Gravar e devolver os extremos sem recortar nas bordas, deslocar, encurtar ou arredondar o segmento. Preservar subpixels e rejeitar extremos coincidentes, componentes inválidos e cálculos não finitos.
3. Calcular a distância completa com dimensões originais e escala oficial:

   ```text
   length_px = hypot((end.x - start.x) × width_px,
                     (end.y - start.y) × height_px)
   length_mm = length_px × mm_per_pixel
   ```

   No exemplo, para imagem de `2000 × 1000 px` e escala de `0.1 mm/px`, o resultado é **250 mm**, incluindo as partes externas.
4. Na criação, conservar o UUID fornecido e acrescentar a LINE ao fim de `objects[]`. Em alterações de geometria, preservar ID, rótulo, flags, posição no array e demais objetos. GET deve manter a ordem, inclusive de linhas ocultas ou bloqueadas.
5. Recalibrar deve atualizar os resultados oficiais sem alterar extremos, IDs ou ordem, nem criar outra LINE. `measurement`, `calibration_id`, status e unidades continuam sob responsabilidade do backend.
6. Manter gravação atômica por `base_revision`, revisão oficial na resposta e o conflito existente para revisão divergente. Após resposta perdida, GET deve permitir confirmar o UUID e a geometria exatos, sem duplicação.
7. Publicar os schemas de entrada e saída atualizados no OpenAPI. Coordenar a liberação para que consumidores incompatíveis não recebam planos que rejeitam. Planos antigos com pontos internos devem continuar válidos.

## Critérios de aceite

- Salvar a LINE do exemplo e recuperar os mesmos extremos no PUT e no GET.
- Confirmar o resultado de 250 mm e testar extremos externos nos quatro lados da imagem.
- Atualizar a LINE, editar outro campo e recalibrar sem perder geometria, identidade ou ordem.
- Aceitar limites `0/1` e segmentos positivos subpixel; rejeitar dados inválidos sem gravação parcial.
- Testar conflito de revisão e resposta perdida sem sobrescrever ou duplicar objetos.
- Continuar lendo planos antigos e disponibilizar o contrato atualizado.

Base analisada: OpenAPI `0.9.0`, capturado em 01/12/2026, com pontos de LINE limitados a `[0,1]`. A aceitação e preservação reais devem ser confirmadas por PUT seguido de GET.
