<template>
  <div class="editor-action-card">
    <p class="des-label">
      {{ $t(`editorPage.subConfig.nodeActions['${type}'].position.des`) }}
    </p>
    <nut-radiogroup direction="horizontal" v-model="value.position">
      <nut-radio
        v-for="(key, index) in positionList"
        :label="key"
        :key="index"
      >
        {{
          $t(
            `editorPage.subConfig.nodeActions['${type}'].position.options[${index}]`
          )
        }}
      </nut-radio>
    </nut-radiogroup>
    <p class="des-label">
      {{ $t(`editorPage.subConfig.nodeActions['${type}'].separator.des`) }}
    </p>
    <div class="input-wrapper">
      <nut-input
        label=""
        :placeholder="
          $t(
            `editorPage.subConfig.nodeActions['${type}'].separator.placeholder`
          )
        "
        v-model="value.separator"
      />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { inject, onMounted, reactive, toRaw, watch } from 'vue';

const { type, id } = defineProps<{
  type: string;
  id: string;
}>();

const form = inject<Sub | Collection>('form');
const positionList = ['front', 'back'];

const value = reactive({
  position: 'front',
  separator: ' ',
});

onMounted(() => {
  const item = form.process.find((item) => item.id === id);
  if (item) {
    value.position = item.args?.position ?? 'front';
    value.separator = item.args?.separator ?? ' ';
  }
});

watch(value, () => {
  const item = form.process.find((item) => item.id === id);
  if (item) item.args = toRaw(value);
});
</script>

<style lang="scss" scoped>
.des-label {
  font-size: 12px;
  margin-bottom: 8px;
  color: var(--comment-text-color);

  &:not(:first-child) {
    margin-top: 16px;
  }
}

.nut-radiogroup {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
}

.input-wrapper {
  display: flex;
  align-items: center;

  > view.nut-input {
    background: transparent;
    padding: 8px 12px;
    margin-right: 16px;
    border-bottom: 1px solid var(--lowest-text-color);
    color: var(--second-text-color);
  }
}
</style>
