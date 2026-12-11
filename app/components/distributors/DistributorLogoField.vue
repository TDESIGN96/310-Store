<script setup lang="ts">
import { ref, watch } from 'vue'
import { ImageIcon, Loader2, Trash2, Upload } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'
import { normalizeApiLocale } from '@/utils/apiLocale'

/**
 * Distributor logo, printed on the distributor's invoices instead of the company logo.
 * The file is uploaded as soon as it is picked, so the form only carries its URL.
 */
const props = defineProps<{
  error?: string
}>()

const logo = defineModel<string | null>({ default: null })
const uploading = defineModel<boolean>('uploading', { default: false })

const MAX_BYTES = 5 * 1024 * 1024
const ACCEPTED_TYPES = ['image/png', 'image/jpeg']

const { t, locale } = useI18n()
const config = useRuntimeConfig()
const authStore = useAuthStore()

const fileInput = ref<HTMLInputElement | null>(null)
const localError = ref('')
const previewFailed = ref(false)

watch(logo, () => {
  previewFailed.value = false
})

const chooseFile = () => fileInput.value?.click()

const onFileSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  localError.value = ''
  if (!ACCEPTED_TYPES.includes(file.type)) {
    localError.value = t('distributors_form.logo_invalid_type')
    return
  }
  if (file.size > MAX_BYTES) {
    localError.value = t('distributors_form.logo_too_large')
    return
  }

  const formData = new FormData()
  formData.append('file', file)
  uploading.value = true
  try {
    // Not `$api`: it forces a JSON Content-Type, which breaks multipart uploads.
    const base = String(config.public.apiBase ?? '').replace(/\/$/, '')
    const response = await $fetch<{ data?: { file?: { url?: string, path?: string } } }>(`${base}/files`, {
      method: 'POST',
      body: formData,
      headers: {
        Authorization: `Bearer ${authStore.token}`,
        Accept: 'application/json',
        'Accept-Language': normalizeApiLocale(locale.value),
      },
    })
    const url = response?.data?.file?.url || response?.data?.file?.path
    if (!url) throw new Error('Upload response had no URL')
    logo.value = url
  }
  catch {
    localError.value = t('distributors_form.logo_upload_failed')
  }
  finally {
    uploading.value = false
  }
}

const removeLogo = () => {
  logo.value = null
  localError.value = ''
}
</script>

<template>
  <div class="space-y-2">
    <label class="text-sm font-medium">{{ t('distributors_form.logo') }}</label>
    <div class="flex flex-wrap items-center gap-3">
      <div
        class="flex h-16 w-32 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40"
        :class="(props.error || localError) ? 'border-destructive' : ''"
      >
        <img
          v-if="logo && !previewFailed"
          :src="logo"
          :alt="t('distributors_form.logo')"
          class="max-h-full max-w-full object-contain"
          @error="previewFailed = true"
        >
        <ImageIcon v-else class="size-6 text-muted-foreground opacity-60" aria-hidden="true" />
      </div>

      <div class="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" class="gap-2" :disabled="uploading" @click="chooseFile">
          <Loader2 v-if="uploading" class="size-4 animate-spin" />
          <Upload v-else class="size-4" />
          {{ uploading ? t('distributors_form.logo_uploading') : (logo ? t('distributors_form.logo_change') : t('distributors_form.logo_upload')) }}
        </Button>
        <Button
          v-if="logo"
          type="button"
          variant="ghost"
          size="sm"
          class="gap-2 text-red-600 hover:text-red-700"
          :disabled="uploading"
          @click="removeLogo"
        >
          <Trash2 class="size-4" />
          {{ t('distributors_form.logo_remove') }}
        </Button>
      </div>

      <input
        ref="fileInput"
        type="file"
        accept="image/png,image/jpeg"
        class="hidden"
        @change="onFileSelected"
      >
    </div>
    <p class="text-xs text-muted-foreground">{{ t('distributors_form.logo_hint') }}</p>
    <p v-if="props.error || localError" class="text-xs text-red-500">{{ props.error || localError }}</p>
  </div>
</template>
