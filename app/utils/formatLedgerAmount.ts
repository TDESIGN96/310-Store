interface FormatLedgerAmountOptions {
  fallback?: string
}

// Ledger amounts are shown exactly as posted (distributor invoices are charged
// unrounded company prices), so keep up to 2 decimals instead of the app-wide
// whole-number display.
const ledgerNumberFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
  numberingSystem: 'latn',
})

export function formatLedgerAmount(
  value: unknown,
  fallbackOrOptions: string | FormatLedgerAmountOptions = '—',
): string {
  const options: FormatLedgerAmountOptions = typeof fallbackOrOptions === 'string'
    ? { fallback: fallbackOrOptions }
    : fallbackOrOptions
  const fallback = options.fallback ?? '—'

  if (value == null || value === '') {
    return fallback
  }

  const num = Number(value)
  if (!Number.isFinite(num)) {
    return fallback
  }

  const formatted = ledgerNumberFormat.format(Math.abs(num))

  if (num > 0) {
    return `+${formatted}`
  }
  if (num < 0) {
    return `-${formatted}`
  }

  return formatted
}

export function ledgerAmountClass(value: unknown): string {
  const num = Number(value)
  if (!Number.isFinite(num) || num === 0) {
    return 'tabular-nums text-foreground'
  }
  if (num > 0) {
    return 'tabular-nums text-green-700 dark:text-green-400'
  }

  return 'tabular-nums text-red-700 dark:text-red-400'
}
