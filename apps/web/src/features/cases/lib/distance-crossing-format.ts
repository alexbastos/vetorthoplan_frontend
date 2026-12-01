const options = { style: "unit", unit: "degree", unitDisplay: "narrow",
  minimumFractionDigits: 1, maximumFractionDigits: 1 } as const satisfies Intl.NumberFormatOptions

function formatCrossingAngle(degrees: number, number: (value: number, formatOptions: typeof options) => string) {
  return number(degrees === 0 ? 0 : degrees, options)
}

export { formatCrossingAngle }
