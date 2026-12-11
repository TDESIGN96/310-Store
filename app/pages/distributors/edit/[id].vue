<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowRight, Loader2, ShieldAlert } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'vue-sonner'
import DistributorLogoField from '@/components/distributors/DistributorLogoField.vue'

definePageMeta({ layout: 'default' })

interface DistributorDetailResponse {
  distributor?: Record<string, unknown>
  data?: Record<string, unknown> | { distributor?: Record<string, unknown> }
}

const route = useRoute()
const distributorId = computed(() => String(route.params.id ?? ''))

const { t } = useI18n()
const { $api } = useApi()
const { getErrorMessage, getFieldErrors, isValidationError } = useApiError()

const nameEn = ref('')
const nameAr = ref('')
const mobileNumber = ref('')
const email = ref('')
const address = ref('')
const location = ref('')
const description = ref('')
const logo = ref<string | null>(null)
const uploadingLogo = ref(false)
const status = ref('')
const adminName = ref('')
const adminMobileNumber = ref('')
const password = ref('')

const loadingDistributor = ref(false)
const fetchError = ref('')
const submitting = ref(false)
const errorMessage = ref('')

const fieldErrors = ref<Record<string, string>>({
  name_en: '',
  name_ar: '',
  mobile_number: '',
  email: '',
  address: '',
  location: '',
  status: '',
  description: '',
  logo: '',
  admin_name: '',
  admin_mobile_number: '',
  password: '',
})

const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MOBILE_RE = /^07\d{9}$/
const normalizeMobile = (value: string) =>
  value
    .trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, '')
    .replace(/[^\d]/g, '')
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object'
const getString = (value: unknown) => (typeof value === 'string' ? value : '')
const normalizeStatus = (value: unknown): 'active' | 'inactive' => {
  const statusText = getString(value).toLowerCase()
  if (statusText === 'active' || value === true || value === 1 || value === '1') return 'active'
  return 'inactive'
}

const resetFieldErrors = () => {
  fieldErrors.value = {
    name_en: '',
    name_ar: '',
    mobile_number: '',
    email: '',
    address: '',
    location: '',
    status: '',
    description: '',
  logo: '',
    admin_name: '',
    admin_mobile_number: '',
    password: '',
  }
}

const passwordHintClass = computed(() => (PASSWORD_RE.test(password.value) ? 'text-green-600' : 'text-muted-foreground'))

const loadDistributor = async () => {
  if (!distributorId.value) return
  loadingDistributor.value = true
  fetchError.value = ''
  try {
    const res = await $api<DistributorDetailResponse>(`/distributors/${distributorId.value}`)
    const rawData = res.data
    const data = (res.distributor
      ?? (isRecord(rawData) && 'distributor' in rawData ? rawData.distributor : undefined)
      ?? (isRecord(rawData) ? rawData : undefined)
      ?? null) as Record<string, unknown> | null

    if (!data) {
      fetchError.value = t('distributors_form.not_found')
      return
    }

    const admin = isRecord(data.admin) ? data.admin : null
    const user = isRecord(data.user) ? data.user : null

    nameEn.value = getString(data.name_en || data.distributor_name_en || data.name || data.company_name_en)
    nameAr.value = getString(data.name_ar || data.distributor_name_ar || data.company_name_ar)
    mobileNumber.value = getString(data.mobile || data.phone)
    email.value = getString(data.email)
    address.value = getString(data.address)
    location.value = getString(data.city || data.location)
    description.value = getString(data.description)
    logo.value = getString(data.logo_url) || null
    status.value = normalizeStatus(data.status ?? data.is_active)
    adminName.value = getString(data.admin_name || admin?.name || user?.name)
    adminMobileNumber.value = getString(data.admin_mobile || admin?.mobile || admin?.phone || user?.mobile || user?.phone)
  }
  catch (error: unknown) {
    fetchError.value = getErrorMessage(error)
  }
  finally {
    loadingDistributor.value = false
  }
}

const validateForm = (): boolean => {
  resetFieldErrors()

  if (!nameEn.value.trim()) fieldErrors.value.name_en = t('distributors_form.validation_required')
  if (!nameAr.value.trim()) fieldErrors.value.name_ar = t('distributors_form.validation_required')
  if (!mobileNumber.value.trim()) fieldErrors.value.mobile_number = t('distributors_form.validation_required')
  else if (!MOBILE_RE.test(normalizeMobile(mobileNumber.value))) fieldErrors.value.mobile_number = t('invoices_page.customer_mobile_invalid')
  if (!location.value.trim()) fieldErrors.value.location = t('distributors_form.validation_required')
  if (!status.value.trim()) fieldErrors.value.status = t('distributors_form.validation_required')
  if (!adminName.value.trim()) fieldErrors.value.admin_name = t('distributors_form.validation_required')
  if (!password.value.trim()) fieldErrors.value.password = t('distributors_form.validation_required')

  if (email.value.trim() && !EMAIL_RE.test(email.value.trim())) {
    fieldErrors.value.email = t('distributors_form.validation_email')
  }
  if (password.value.trim() && !PASSWORD_RE.test(password.value)) {
    fieldErrors.value.password = t('distributors_form.validation_password_strength')
  }

  return !Object.values(fieldErrors.value).some(Boolean)
}

const onStatusChange = (value: unknown) => {
  status.value = String(value ?? '')
  fieldErrors.value.status = ''
}

const updateDistributor = async () => {
  if (!distributorId.value) return
  errorMessage.value = ''
  if (!validateForm()) return

  const mobilePayload = normalizeMobile(mobileNumber.value)
  const adminMobilePayload = adminMobileNumber.value.trim() ? normalizeMobile(adminMobileNumber.value) : undefined
  submitting.value = true
  try {
    await $api(`/distributors/${distributorId.value}`, {
      method: 'PUT',
      body: {
        name_en: nameEn.value.trim(),
        name_ar: nameAr.value.trim(),
        mobile: mobilePayload,
        email: email.value.trim() || undefined,
        address: address.value.trim() || undefined,
        city: location.value.trim(),
        status: status.value.trim(),
        description: description.value.trim() || undefined,
        // Always sent: null removes the logo.
        logo: logo.value,
        admin_name: adminName.value.trim(),
        admin_mobile: adminMobilePayload,
        password: password.value,
      },
    })

    toast.success(t('distributors_messages.edit_success'))
    await navigateTo('/distributors')
  }
  catch (error: unknown) {
    if (isValidationError(error)) {
      const fe = getFieldErrors(error)
      fieldErrors.value = {
        name_en: fe.name_en ?? fe.distributor_name_en ?? '',
        name_ar: fe.name_ar ?? fe.distributor_name_ar ?? '',
        mobile_number: fe.mobile ?? fe.phone ?? '',
        email: fe.email ?? '',
        address: fe.address ?? '',
        location: fe.city ?? '',
        status: fe.status ?? '',
        description: fe.description ?? '',
        logo: fe.logo ?? '',
        admin_name: fe.admin_name ?? '',
        admin_mobile_number: fe.admin_mobile ?? '',
        password: fe.password ?? '',
      }
      if (!Object.values(fieldErrors.value).some(Boolean)) {
        errorMessage.value = getErrorMessage(error)
      }
    }
    else {
      errorMessage.value = getErrorMessage(error)
    }
  }
  finally {
    submitting.value = false
  }
}

onMounted(async () => {
  await loadDistributor()
})
</script>

<template>
  <div class="flex flex-col gap-5">
    <div class="flex items-center gap-3">
      <Button variant="ghost" size="icon" class="size-8" as-child>
        <NuxtLink to="/distributors">
          <ArrowRight class="size-4" />
        </NuxtLink>
      </Button>
      <div>
        <h1 class="text-2xl font-bold tracking-tight">{{ t('distributors_form.edit_title') }}</h1>
        <p class="text-sm text-muted-foreground mt-1">
          {{ t('distributors_form.edit_subtitle') }}
        </p>
      </div>
    </div>

    <div v-if="loadingDistributor" class="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
      <Loader2 class="size-5 animate-spin" />
      {{ t('distributors_form.loading') }}
    </div>

    <div
      v-else-if="fetchError"
      class="flex flex-col items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-8 text-sm text-red-600 dark:border-red-800 dark:bg-red-950/40 dark:text-red-400"
    >
      <ShieldAlert class="size-8" />
      <p class="font-medium text-center">{{ fetchError }}</p>
      <Button variant="outline" size="sm" @click="loadDistributor">{{ t('common.retry') }}</Button>
    </div>

    <div v-else class="rounded-lg border p-5 space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.name_en') }} <span class="text-red-500">*</span></label>
          <Input v-model="nameEn" :aria-invalid="Boolean(fieldErrors.name_en)" :class="fieldErrors.name_en ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.name_en = ''" />
          <p v-if="fieldErrors.name_en" class="text-xs text-red-500">{{ fieldErrors.name_en }}</p>
        </div>
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.name_ar') }} <span class="text-red-500">*</span></label>
          <Input v-model="nameAr" :aria-invalid="Boolean(fieldErrors.name_ar)" :class="fieldErrors.name_ar ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.name_ar = ''" />
          <p v-if="fieldErrors.name_ar" class="text-xs text-red-500">{{ fieldErrors.name_ar }}</p>
        </div>

        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.mobile_number') }} <span class="text-red-500">*</span></label>
          <Input v-model="mobileNumber" :aria-invalid="Boolean(fieldErrors.mobile_number)" :class="fieldErrors.mobile_number ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.mobile_number = ''" />
          <p v-if="fieldErrors.mobile_number" class="text-xs text-red-500">{{ fieldErrors.mobile_number }}</p>
        </div>
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.email') }}</label>
          <Input v-model="email" type="email" :aria-invalid="Boolean(fieldErrors.email)" :class="fieldErrors.email ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.email = ''" />
          <p v-if="fieldErrors.email" class="text-xs text-red-500">{{ fieldErrors.email }}</p>
        </div>

        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.location') }} <span class="text-red-500">*</span></label>
          <Input
            v-model="location"
            :placeholder="t('distributors_form.location_placeholder')"
            :aria-invalid="Boolean(fieldErrors.location)"
            :class="fieldErrors.location ? 'border-destructive focus-visible:ring-destructive/30' : ''"
            @input="fieldErrors.location = ''"
          />
          <p v-if="fieldErrors.location" class="text-xs text-red-500">{{ fieldErrors.location }}</p>
        </div>
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('common.status') }} <span class="text-red-500">*</span></label>
          <Select :model-value="status" @update:model-value="onStatusChange">
            <SelectTrigger
              :aria-invalid="Boolean(fieldErrors.status)"
              :class="fieldErrors.status ? 'border-destructive focus-visible:ring-destructive/30' : ''"
            >
              <SelectValue :placeholder="t('common.select_placeholder')" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">{{ t('common.active') }}</SelectItem>
              <SelectItem value="inactive">{{ t('common.inactive') }}</SelectItem>
            </SelectContent>
          </Select>
          <p v-if="fieldErrors.status" class="text-xs text-red-500">{{ fieldErrors.status }}</p>
        </div>
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.address') }}</label>
          <Input v-model="address" :aria-invalid="Boolean(fieldErrors.address)" :class="fieldErrors.address ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.address = ''" />
          <p v-if="fieldErrors.address" class="text-xs text-red-500">{{ fieldErrors.address }}</p>
        </div>

        <div class="space-y-2 md:col-span-2">
          <label class="text-sm font-medium">{{ t('distributors_form.description') }}</label>
          <Input v-model="description" :aria-invalid="Boolean(fieldErrors.description)" :class="fieldErrors.description ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.description = ''" />
          <p v-if="fieldErrors.description" class="text-xs text-red-500">{{ fieldErrors.description }}</p>
        </div>

        <div class="md:col-span-2">
          <DistributorLogoField v-model="logo" v-model:uploading="uploadingLogo" :error="fieldErrors.logo" @update:model-value="fieldErrors.logo = ''" />
        </div>
      </div>

      <Separator class="my-2" />

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.admin_name') }} <span class="text-red-500">*</span></label>
          <Input v-model="adminName" :aria-invalid="Boolean(fieldErrors.admin_name)" :class="fieldErrors.admin_name ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.admin_name = ''" />
          <p v-if="fieldErrors.admin_name" class="text-xs text-red-500">{{ fieldErrors.admin_name }}</p>
        </div>
        <div class="space-y-2">
          <label class="text-sm font-medium">{{ t('distributors_form.admin_mobile_number') }}</label>
          <Input v-model="adminMobileNumber" :aria-invalid="Boolean(fieldErrors.admin_mobile_number)" :class="fieldErrors.admin_mobile_number ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.admin_mobile_number = ''" />
          <p v-if="fieldErrors.admin_mobile_number" class="text-xs text-red-500">{{ fieldErrors.admin_mobile_number }}</p>
        </div>
        <div class="space-y-2 md:col-span-2">
          <label class="text-sm font-medium">{{ t('distributors_form.password') }} <span class="text-red-500">*</span></label>
          <Input v-model="password" type="password" :aria-invalid="Boolean(fieldErrors.password)" :class="fieldErrors.password ? 'border-destructive focus-visible:ring-destructive/30' : ''" @input="fieldErrors.password = ''" />
          <p v-if="fieldErrors.password" class="text-xs text-red-500">{{ fieldErrors.password }}</p>
          <p class="text-xs" :class="passwordHintClass">{{ t('distributors_form.password_hint') }}</p>
        </div>
      </div>

      <p v-if="errorMessage" class="text-sm text-red-600">{{ errorMessage }}</p>

      <div class="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" as-child>
          <NuxtLink to="/distributors">{{ t('common.cancel') }}</NuxtLink>
        </Button>
        <Button type="button" class="bg-primary hover:bg-primary/90" :disabled="submitting || uploadingLogo" @click="updateDistributor">
          <Loader2 v-if="submitting" class="size-4 animate-spin me-1" />
          {{ t('common.save') }}
        </Button>
      </div>
    </div>
  </div>
</template>
