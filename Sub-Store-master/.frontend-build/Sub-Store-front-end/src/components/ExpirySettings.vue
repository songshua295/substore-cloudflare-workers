<template>
  <div class="expiry-settings">
    <!-- 已停用提示（仅展示，不做阻塞性修改） -->
    <div v-if="isDisabled" class="expiry-settings__disabled-hint">
      {{ t("editorPage.subConfig.expiry.disabledHint") }}
    </div>

    <!-- 到期自动停用 -->
    <nut-form-item
      :label="t('editorPage.subConfig.expiry.autoDisable')"
      class="expiry-row"
    >
      <div class="switch-wrapper">
        <nut-switch v-model="disableEnabled" :disable="isDisabled" />
      </div>
    </nut-form-item>
    <nut-form-item
      v-if="disableEnabled"
      :label="t('editorPage.subConfig.expiry.disableDate')"
      class="expiry-row expiry-row--date"
    >
      <VueDatePicker
        v-model="disableDateModel"
        class="expiry-settings__picker"
        model-type="yyyy-MM-dd"
        :locale="datePickerLocale"
        :enable-time-picker="false"
        :auto-apply="true"
        :clearable="false"
        :hide-input-icon="true"
        :disabled="isDisabled"
        :month-change-on-scroll="false"
        :start-date="minStartDate"
        :format="dateFormat"
        teleport="body"
        position="right"
      />
    </nut-form-item>

    <!-- 到期自动删除 -->
    <nut-form-item
      :label="t('editorPage.subConfig.expiry.autoDelete')"
      class="expiry-row"
    >
      <div class="switch-wrapper">
        <nut-switch v-model="deleteEnabled" :disable="isDisabled" />
      </div>
    </nut-form-item>
    <nut-form-item
      v-if="deleteEnabled"
      :label="t('editorPage.subConfig.expiry.deleteDate')"
      class="expiry-row expiry-row--date"
    >
      <VueDatePicker
        v-model="deleteDateModel"
        class="expiry-settings__picker"
        model-type="yyyy-MM-dd"
        :locale="datePickerLocale"
        :enable-time-picker="false"
        :auto-apply="true"
        :clearable="false"
        :hide-input-icon="true"
        :disabled="isDisabled"
        :month-change-on-scroll="false"
        :start-date="minStartDate"
        :format="dateFormat"
        teleport="body"
        position="right"
      />
    </nut-form-item>
  </div>
</template>

<script setup lang="ts">
import VueDatePicker from "@vuepic/vue-datepicker";
import "@vuepic/vue-datepicker/dist/main.css";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

// 到期设置值：status 为对象启用状态；disableDate/deleteDate 为 'YYYY-MM-DD'
interface ExpirySettingsValue {
  status?: "enabled" | "disabled";
  disableDate?: string | null;
  deleteDate?: string | null;
}

const props = defineProps<{
  modelValue: ExpirySettingsValue;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: ExpirySettingsValue): void;
}>();

const { t, locale } = useI18n();
const dateFormat = "yyyy-MM-dd";

const isDisabled = computed(() => props.modelValue?.status === "disabled");

// 统一更新入口：保持未涉及字段不变
const patchValue = (patch: Partial<ExpirySettingsValue>) => {
  emit("update:modelValue", { ...props.modelValue, ...patch });
};

// 默认日期：今天 + 30 天（YYYY-MM-DD，本地时区）
const getDefaultDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

// 日期选择起始限制在当天之前不可选（允许选择今天及以后）
const minStartDate = computed(() => {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
});

const datePickerLocale = computed(() => {
  const value = String(locale.value || "en-US");
  if (value.toLowerCase().startsWith("zh")) return "zh-CN";
  if (value.toLowerCase().startsWith("ru")) return "ru-RU";
  return "en-US";
});

// 到期自动停用开关（开启时默认今天+30天，关闭时清除日期）
const disableEnabled = computed({
  get: () => Boolean(props.modelValue?.disableDate),
  set: (value: boolean) => {
    if (value) {
      patchValue({ disableDate: props.modelValue?.disableDate || getDefaultDate() });
    } else {
      patchValue({ disableDate: null });
    }
  },
});

const disableDateModel = computed<string | null>({
  get: () => props.modelValue?.disableDate ?? null,
  set: (value) => {
    if (value) {
      patchValue({ disableDate: value });
    }
  },
});

// 到期自动删除开关
const deleteEnabled = computed({
  get: () => Boolean(props.modelValue?.deleteDate),
  set: (value: boolean) => {
    if (value) {
      patchValue({ deleteDate: props.modelValue?.deleteDate || getDefaultDate() });
    } else {
      patchValue({ deleteDate: null });
    }
  },
});

const deleteDateModel = computed<string | null>({
  get: () => props.modelValue?.deleteDate ?? null,
  set: (value) => {
    if (value) {
      patchValue({ deleteDate: value });
    }
  },
});
</script>

<style lang="scss" scoped>
.expiry-settings {
  display: flex;
  flex-direction: column;
  width: 100%;
}

.expiry-settings__disabled-hint {
  margin-bottom: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--divider-color);
  color: var(--second-text-color);
  font-size: 12px;
  line-height: 18px;
}

// 与编辑页同层级条目（ignore-failed-wrapper）保持一致的行样式
.expiry-row {
  flex-direction: row;
  justify-content: space-between;
  :deep(.nut-form-item__label) {
    width: auto;
  }
  .switch-wrapper {
    display: flex;
    justify-content: flex-end;
  }
}

.expiry-row--date .switch-wrapper {
  justify-content: flex-end;
}

.expiry-settings__picker {
  width: 180px;
  max-width: 180px;
}

:deep(.dp__main) {
  font-family: inherit;
}

:deep(.dp__theme_light) {
  --dp-background-color: var(--card-color);
  --dp-border-color: var(--divider-color);
  --dp-text-color: var(--primary-text-color);
  --dp-primary-color: var(--main-color);
  --dp-primary-text-color: #fff;
  --dp-secondary-color: var(--second-text-color);
  --dp-menu-border-color: var(--divider-color);
  --dp-border-color-hover: var(--main-color);
  --dp-scroll-bar-background: var(--divider-color);
  --dp-scroll-bar-color: var(--lowest-text-color);
}

:deep(.dp__theme_dark) {
  --dp-background-color: var(--card-color);
  --dp-border-color: var(--divider-color);
  --dp-text-color: var(--primary-text-color);
  --dp-primary-color: var(--main-color);
  --dp-primary-text-color: #fff;
  --dp-secondary-color: var(--second-text-color);
  --dp-menu-border-color: var(--divider-color);
  --dp-border-color-hover: var(--main-color);
  --dp-scroll-bar-background: var(--divider-color);
  --dp-scroll-bar-color: var(--lowest-text-color);
}

:deep(.dp--menu-wrapper) {
  z-index: 11000;
}
</style>
