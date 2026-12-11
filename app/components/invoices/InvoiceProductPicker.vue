<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Check, ImageIcon, LayoutGrid, Loader2, Search, TrendingUp, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import type { QuotationProductOption } from '@/composables/useQuotationProducts'

const props = withDefaults(defineProps<{
  warehouseId?: number | null
  disabled?: boolean
  /** When false, products from every warehouse are listed until one is chosen. */
  requireWarehouse?: boolean
}>(), {
  warehouseId: null,
  disabled: false,
  requireWarehouse: true,
})

const emit = defineEmits<{
  select: [product: QuotationProductOption]
}>()

const BEST_SELLERS_LIMIT = 12
const PAGE_SIZE = 24
const SEARCH_DEBOUNCE_MS = 350

type PickerMode = 'best' | 'all' | 'search'

const { t, locale } = useI18n()
const { getErrorMessage } = useApiError()
const { fetchBestSelling, listProducts } = useQuotationProducts()

const searchText = ref('')
const appliedSearch = ref('')
const showAll = ref(false)
const products = ref<QuotationProductOption[]>([])
const loading = ref(false)
const loadingMore = ref(false)
const loadError = ref('')
const page = ref(1)
const hasMore = ref(false)
const brokenImages = ref(new Set<string>())
const justAddedId = ref<number | null>(null)

let requestToken = 0
let searchTimer: ReturnType<typeof setTimeout> | null = null
let addedTimer: ReturnType<typeof setTimeout> | null = null

const noWarehouse = computed(() => props.requireWarehouse && !props.warehouseId)
const controlsDisabled = computed(() => noWarehouse.value || Boolean(props.disabled))
const mode = computed<PickerMode>(() => {
  if (appliedSearch.value) return 'search'
  return showAll.value ? 'all' : 'best'
})

const heading = computed(() => {
  if (mode.value === 'search') return t('invoices_page.picker_search_results')
  if (mode.value === 'all') return t('invoices_page.picker_all_products')
  return t('invoices_page.picker_best_sellers')
})

const emptyMessage = computed(() => (
  mode.value === 'search' ? t('invoices_page.picker_search_empty') : t('invoices_page.picker_empty')
))

const productName = (product: QuotationProductOption): string => {
  if (locale.value === 'ar') return product.name_ar || product.name_en || `#${product.id}`
  return product.name_en || product.name_ar || `#${product.id}`
}

/** Thumbnail first, then the full main image; a URL that fails to load drops to the next one. */
const productImage = (product: QuotationProductOption): string | null => {
  const candidates = [product.thumbnail_url, product.main_image_url]
  return candidates.find((url): url is string => Boolean(url) && !brokenImages.value.has(url as string)) ?? null
}

const markImageBroken = (url: string | null) => {
  if (!url) return
  const next = new Set(brokenImages.value)
  next.add(url)
  brokenImages.value = next
}

const load = async (append = false) => {
  const warehouseId = props.warehouseId ?? null
  if (noWarehouse.value) {
    products.value = []
    hasMore.value = false
    loadError.value = ''
    return
  }

  const token = ++requestToken
  const nextPage = append ? page.value + 1 : 1
  if (append) loadingMore.value = true
  else loading.value = true
  loadError.value = ''

  try {
    if (mode.value === 'best') {
      const rows = await fetchBestSelling(warehouseId, BEST_SELLERS_LIMIT)
      if (token !== requestToken) return
      products.value = rows
      page.value = 1
      hasMore.value = false
      return
    }

    const result = await listProducts(warehouseId, nextPage, {
      perPage: PAGE_SIZE,
      search: mode.value === 'search' ? appliedSearch.value : undefined,
    })
    if (token !== requestToken) return
    if (append) {
      const seen = new Set(products.value.map(row => row.id))
      products.value = [...products.value, ...result.products.filter(row => !seen.has(row.id))]
    }
    else {
      products.value = result.products
    }
    page.value = result.currentPage
    hasMore.value = result.hasMore
  }
  catch (error: unknown) {
    if (token !== requestToken) return
    if (!append) products.value = []
    loadError.value = getErrorMessage(error) || t('invoices_page.picker_load_error')
  }
  finally {
    if (token === requestToken) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

const loadMore = () => {
  if (loading.value || loadingMore.value || !hasMore.value) return
  load(true)
}

const toggleShowAll = () => {
  showAll.value = !showAll.value
  if (mode.value !== 'search') load()
}

const clearSearch = () => {
  searchText.value = ''
}

const onSelect = (product: QuotationProductOption) => {
  if (controlsDisabled.value) return
  emit('select', product)
  justAddedId.value = product.id
  if (addedTimer) clearTimeout(addedTimer)
  addedTimer = setTimeout(() => { justAddedId.value = null }, 1200)
}

watch(searchText, (value) => {
  if (searchTimer) clearTimeout(searchTimer)
  const text = value.trim()
  if (text === appliedSearch.value) return
  // Clearing the search returns to the previous view immediately; typing waits for a pause.
  const delay = text ? SEARCH_DEBOUNCE_MS : 0
  searchTimer = setTimeout(() => {
    appliedSearch.value = text
    load()
  }, delay)
})

watch(
  () => props.warehouseId,
  () => {
    if (searchTimer) clearTimeout(searchTimer)
    searchText.value = ''
    appliedSearch.value = ''
    load()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  if (addedTimer) clearTimeout(addedTimer)
})
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div class="relative flex-1">
        <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          v-model="searchText"
          type="search"
          class="ps-9 pe-9 [&::-webkit-search-cancel-button]:hidden"
          :placeholder="t('invoices_page.product_search_placeholder')"
          :disabled="controlsDisabled"
          :aria-label="t('invoices_page.product_search_placeholder')"
        />
        <button
          v-if="searchText"
          type="button"
          class="absolute end-2 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          :aria-label="t('invoices_page.picker_clear_search')"
          @click="clearSearch"
        >
          <X class="size-3.5" />
        </button>
      </div>
      <Button
        type="button"
        variant="outline"
        class="gap-2 sm:w-auto"
        :disabled="controlsDisabled"
        :aria-pressed="showAll"
        @click="toggleShowAll"
      >
        <TrendingUp v-if="showAll" class="size-4" />
        <LayoutGrid v-else class="size-4" />
        {{ showAll ? t('invoices_page.picker_show_best_sellers') : t('invoices_page.picker_show_all') }}
      </Button>
    </div>

    <div
      v-if="noWarehouse"
      class="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
    >
      {{ t('invoices_page.picker_select_warehouse_first') }}
    </div>

    <template v-else>
      <div class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <TrendingUp v-if="mode === 'best'" class="size-3.5" />
        <Search v-else-if="mode === 'search'" class="size-3.5" />
        <LayoutGrid v-else class="size-3.5" />
        <span>{{ heading }}</span>
        <Loader2 v-if="loading && products.length" class="size-3.5 animate-spin" />
      </div>

      <div
        v-if="loading && !products.length"
        class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4"
        aria-busy="true"
      >
        <div
          v-for="n in BEST_SELLERS_LIMIT"
          :key="n"
          class="flex flex-col items-center gap-2 rounded-lg border p-2.5"
        >
          <Skeleton class="size-[70px] rounded-md" />
          <Skeleton class="h-3 w-3/4" />
          <Skeleton class="h-3 w-1/2" />
        </div>
      </div>

      <div
        v-else-if="loadError"
        class="flex flex-col items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-6 text-center text-sm text-red-600 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400"
      >
        <p>{{ loadError }}</p>
        <Button type="button" variant="outline" size="sm" @click="load()">
          {{ t('common.retry') }}
        </Button>
      </div>

      <div
        v-else-if="!products.length"
        class="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
      >
        <ImageIcon class="size-6 opacity-60" />
        <p>{{ emptyMessage }}</p>
      </div>

      <div v-else class="max-h-[min(60vh,30rem)] overflow-y-auto overscroll-contain p-0.5">
        <ul
          class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4"
          :class="{ 'opacity-60 transition-opacity': loading }"
        >
          <li v-for="product in products" :key="product.id">
            <button
              type="button"
              :disabled="disabled"
              class="group relative flex h-full w-full flex-col items-center gap-2 rounded-lg border bg-card p-2.5 text-center shadow-xs transition-[background-color,border-color,box-shadow,transform] duration-150 hover:border-primary/40 hover:bg-muted/40 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100"
              :class="{ 'border-emerald-400 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/30': justAddedId === product.id }"
              :title="productName(product)"
              :aria-label="t('invoices_page.picker_add_product', { name: productName(product) })"
              @click="onSelect(product)"
            >
              <img
                v-if="productImage(product)"
                :src="productImage(product)!"
                alt=""
                loading="lazy"
                decoding="async"
                width="70"
                height="70"
                class="size-[70px] shrink-0 rounded-md bg-muted object-cover"
                @error="markImageBroken(productImage(product))"
              >
              <span
                v-else
                class="flex size-[70px] shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
                aria-hidden="true"
              >
                <ImageIcon class="size-6 opacity-60" />
              </span>
              <span class="line-clamp-2 w-full break-words text-xs font-medium leading-snug sm:text-sm">
                {{ productName(product) }}
              </span>
              <span
                v-if="justAddedId === product.id"
                class="absolute end-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                role="status"
              >
                <Check class="size-3" />
                {{ t('invoices_page.picker_added') }}
              </span>
            </button>
          </li>
        </ul>

        <div v-if="hasMore" class="flex justify-center pt-3">
          <Button type="button" variant="outline" size="sm" class="gap-2" :disabled="loadingMore" @click="loadMore">
            <Loader2 v-if="loadingMore" class="size-4 animate-spin" />
            {{ t('invoices_page.picker_load_more') }}
          </Button>
        </div>
      </div>
    </template>
  </div>
</template>
