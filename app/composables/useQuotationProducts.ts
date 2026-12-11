import { ref } from 'vue'

export interface QuotationProductVariation {
  id: number
  sku: string
  barcode: string
  price: number
  resolved_price: number
  is_active: boolean
  is_available: boolean
  label: string
  tiered_prices: Array<{
    quantity_from: number
    quantity_to: number
    price: number
  }>
}

export interface QuotationProductOption {
  id: number
  name_ar: string
  name_en: string
  barcode: string
  price: number
  is_available: boolean
  is_combo: boolean
  /** 140×140 thumbnail (shown at 70×70); null until generated. */
  thumbnail_url?: string | null
  main_image_url?: string | null
  variations: QuotationProductVariation[]
  /** The product exactly as the API returned it, for screens that need fields not normalized here. */
  raw?: Record<string, unknown>
}

export interface ProductListPage {
  products: QuotationProductOption[]
  currentPage: number
  lastPage: number
  hasMore: boolean
}

const toNumber = (value: unknown, fallback = 0): number => {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

const toBool = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true'

const toOptionalUrl = (value: unknown): string | null => {
  const url = typeof value === 'string' ? value.trim() : ''
  return url || null
}

const normalizeVariation = (raw: Record<string, unknown>): QuotationProductVariation => ({
  id: toNumber(raw.id, 0),
  sku: String(raw.sku ?? ''),
  barcode: String(raw.barcode ?? ''),
  price: toNumber(raw.price, 0),
  resolved_price: toNumber(raw.resolved_price ?? raw.price, 0),
  is_active: toBool(raw.is_active),
  is_available: raw.is_available === undefined ? true : toBool(raw.is_available),
  label: String(raw.label ?? raw.sku ?? `#${toNumber(raw.id, 0)}`),
  tiered_prices: (Array.isArray(raw.tiered_prices) ? raw.tiered_prices : []).map((row) => {
    const tier = row as Record<string, unknown>
    return {
      quantity_from: toNumber(tier.quantity_from, 0),
      quantity_to: toNumber(tier.quantity_to, 0),
      price: toNumber(tier.price, 0),
    }
  }),
})

const normalizeProduct = (raw: Record<string, unknown>): QuotationProductOption => ({
  id: toNumber(raw.id, 0),
  name_ar: String(raw.name_ar ?? ''),
  name_en: String(raw.name_en ?? ''),
  barcode: String(raw.barcode ?? ''),
  price: toNumber(raw.price, 0),
  is_available: raw.is_available === undefined ? true : toBool(raw.is_available),
  is_combo: toBool(raw.is_combo),
  thumbnail_url: toOptionalUrl(raw.thumbnail_url),
  main_image_url: toOptionalUrl(raw.main_image_url),
  variations: (Array.isArray(raw.variations) ? raw.variations : [])
    .map(row => normalizeVariation(row as Record<string, unknown>))
    .filter(variation => variation.id > 0 && variation.is_active && variation.is_available),
  raw,
})

const extractProductsList = (payload: unknown): QuotationProductOption[] => {
  if (!payload || typeof payload !== 'object') return []
  const root = payload as Record<string, unknown>
  const nested = root.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : null
  const candidates = [root.products, root.data, nested?.products, nested?.data]
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate
        .map(row => normalizeProduct((row ?? {}) as Record<string, unknown>))
        .filter(product => product.id > 0)
    }
  }
  return []
}

const extractProductDetail = (payload: unknown): QuotationProductOption | null => {
  if (!payload || typeof payload !== 'object') return null
  const root = payload as Record<string, unknown>
  const nested = root.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : null
  const productCandidate = (nested?.product ?? root.product ?? null) as Record<string, unknown> | null
  if (!productCandidate) return null
  const normalized = normalizeProduct(productCandidate)
  return normalized.id > 0 ? normalized : null
}

const extractPagination = (payload: unknown): { current_page: number, last_page: number } | null => {
  if (!payload || typeof payload !== 'object') return null
  const root = payload as Record<string, unknown>
  const nested = root.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : null
  const raw = (nested?.pagination ?? root.pagination) as Record<string, unknown> | undefined
  if (!raw || typeof raw !== 'object') return null
  const current = Number(raw.current_page)
  const last = Number(raw.last_page)
  if (!Number.isFinite(current) || !Number.isFinite(last)) return null
  return { current_page: current, last_page: last }
}

const isSellable = (product: QuotationProductOption) => !product.is_combo && product.is_available

export interface SearchProductsOptions {
  warehouseId?: number
  categoryId?: number
}

const appendListFilter = (
  params: Record<string, string | number>,
  index: number,
  column: string,
  value: string | number,
) => {
  params[`filters[${index}][column]`] = column
  params[`filters[${index}][value]`] = value
  params[`filters[${index}][condition]`] = '='
  params[`filters[${index}][operator]`] = 'and'
}

export const useQuotationProducts = () => {
  const { $api } = useApi()
  const loadingProducts = ref(false)
  const resolvingBarcode = ref(false)

  const searchProducts = async (
    query: string,
    options?: SearchProductsOptions,
  ): Promise<QuotationProductOption[]> => {
    const text = query.trim()
    loadingProducts.value = true
    try {
      const params: Record<string, string | number> = {
        page: 1,
        per_page: 50,
      }
      if (text) {
        params.search = text
        params.name = text
      }
      let filterIndex = 0
      if (options?.warehouseId) {
        appendListFilter(params, filterIndex++, 'warehouse_id', options.warehouseId)
      }
      if (options?.categoryId) {
        appendListFilter(params, filterIndex++, 'category_id', options.categoryId)
      }
      const res = await $api('/products', {
        params,
      })
      return extractProductsList(res)
        .filter(product => !product.is_combo && product.is_available)
    }
    finally {
      loadingProducts.value = false
    }
  }

  /**
   * Server-side filters shared by the product picker: non-combo, available and,
   * when a warehouse is given, stocked in it (null = any warehouse).
   */
  const pickerParams = (warehouseId: number | null, page: number, perPage: number): Record<string, string | number> => {
    const params: Record<string, string | number> = { page, per_page: perPage }
    let filterIndex = 0
    if (warehouseId) appendListFilter(params, filterIndex++, 'warehouse_id', warehouseId)
    appendListFilter(params, filterIndex++, 'is_combo', 0)
    appendListFilter(params, filterIndex++, 'is_available', 1)
    return params
  }

  /** Top sellers by quantity sold (default picker view). */
  const fetchBestSelling = async (warehouseId: number | null, limit = 12): Promise<QuotationProductOption[]> => {
    const params = pickerParams(warehouseId, 1, limit)
    params.best_selling = 1
    const res = await $api('/products', { params })
    return extractProductsList(res).filter(isSellable)
  }

  /** Paginated product list for the picker; pass `search` to page through search results. */
  const listProducts = async (
    warehouseId: number | null,
    page = 1,
    options?: { search?: string, perPage?: number },
  ): Promise<ProductListPage> => {
    const perPage = options?.perPage ?? 24
    const params = pickerParams(warehouseId, page, perPage)
    const text = options?.search?.trim()
    if (text) {
      params.search = text
      params.name = text
    }
    const res = await $api('/products', { params })
    const all = extractProductsList(res)
    const products = all.filter(isSellable)
    const pagination = extractPagination(res)
    const currentPage = pagination?.current_page ?? page
    const lastPage = pagination?.last_page ?? (all.length >= perPage ? page + 1 : page)
    return { products, currentPage, lastPage, hasMore: currentPage < lastPage }
  }

  const getProductById = async (productId: number): Promise<QuotationProductOption | null> => {
    if (!productId) return null
    const res = await $api(`/products/${productId}`)
    const product = extractProductDetail(res)
    if (!product) return null
    return !product.is_combo && product.is_available ? product : null
  }

  const lookupBarcode = async (
    barcode: string,
    options?: SearchProductsOptions,
  ): Promise<{ product: QuotationProductOption; variationId: number | null } | null> => {
    const normalizedBarcode = barcode.trim()
    if (!normalizedBarcode) return null
    resolvingBarcode.value = true
    try {
      const matches = await searchProducts(normalizedBarcode, options)
      for (const match of matches) {
        const full = await getProductById(match.id)
        if (!full) continue
        const matchedVariation = full.variations.find(v => v.barcode === normalizedBarcode)
        if (matchedVariation) {
          return { product: full, variationId: matchedVariation.id }
        }
        if (full.barcode === normalizedBarcode && full.variations.length <= 1) {
          return { product: full, variationId: full.variations[0]?.id ?? null }
        }
      }
      return null
    }
    finally {
      resolvingBarcode.value = false
    }
  }

  return {
    loadingProducts,
    resolvingBarcode,
    searchProducts,
    fetchBestSelling,
    listProducts,
    getProductById,
    lookupBarcode,
  }
}
