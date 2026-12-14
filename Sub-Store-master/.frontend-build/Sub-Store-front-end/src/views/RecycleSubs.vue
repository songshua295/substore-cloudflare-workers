<template>
  <div style="overflow: hidden; -webkit-user-select: none; user-select: none">
    <!-- 顶部全选工具栏 -->
    <div
      v-if="entries.length > 0"
      class="select-toolbar"
    >
      <div
        class="select-all-control"
        @click="toggleSelectAll"
      >
        <nut-checkbox
          :model-value="isAllSelected"
          class="select-checkbox"
          @click.stop="toggleSelectAll"
        />
        <span class="select-all-label">
          {{ isAllSelected
            ? $t('recyclePage.subsPage.selectMode.clearAll')
            : $t('recyclePage.subsPage.selectMode.selectAll') }}
        </span>
      </div>
      <span
        v-if="selectedCount > 0"
        class="selected-summary"
      >
        {{ $t('recyclePage.subsPage.selectMode.selectedCount', { count: selectedCount }) }}
      </span>
    </div>

    <!-- 回收站订阅列表 -->
    <div
      v-if="entries.length > 0"
      class="recycle-list-wrapper"
      :style="selectedCount > 0 ? { paddingBottom: `${bottomSafeArea + 108}px` } : {}"
    >
      <div
        v-for="entry in entries"
        :key="entry.id"
        class="recycle-item"
        :class="{ selected: isSelected(entry) }"
      >
        <div
          class="recycle-checkbox"
          @click.stop="toggleSelection(entry)"
        >
          <nut-checkbox
            :model-value="isSelected(entry)"
            class="select-checkbox"
            @click.stop="toggleSelection(entry)"
          />
        </div>
        <div class="recycle-item-icon">
          <img
            :src="displayIcon(entry)"
            alt=""
            :style="{ opacity: iconIsColor(entry) ? 1 : 0.8 }"
          >
        </div>
        <div class="recycle-item-content">
          <div class="item-title-row">
            <h3
              class="item-title"
              :title="displayName(entry)"
            >
              {{ displayName(entry) }}
            </h3>
            <div class="item-actions">
              <button
                type="button"
                class="item-action-btn"
                :title="$t('recyclePage.subsPage.entry.restore')"
                @click.stop="restoreOne(entry)"
              >
                <font-awesome-icon icon="fa-solid fa-reply" />
              </button>
              <button
                type="button"
                class="item-action-btn danger"
                :title="$t('recyclePage.subsPage.entry.delete')"
                @click.stop="confirmPurgeOne(entry)"
              >
                <font-awesome-icon icon="fa-solid fa-trash-can" />
              </button>
            </div>
          </div>
          <p
            v-if="tags(entry).length > 0"
            class="item-tags"
          >
            <span
              v-for="tag in tags(entry)"
              :key="tag"
              class="tag"
            >
              <nut-tag>{{ tag }}</nut-tag>
            </span>
          </p>
          <p class="item-detail">
            {{ deletedAtLine(entry) }}
          </p>
          <p
            v-if="expiryLine(entry)"
            class="item-detail"
          >
            {{ expiryLine(entry) }}
          </p>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <div
      v-if="!pageLoading && pageFetchResult && entries.length === 0"
      class="empty-state-wrapper"
    >
      <nut-empty image="empty">
        <template #description>
          <h3>{{ $t('recyclePage.subsPage.empty.title') }}</h3>
          <p>{{ $t('recyclePage.subsPage.empty.desc') }}</p>
        </template>
      </nut-empty>
    </div>

    <!-- 加载失败状态 -->
    <div
      v-if="!pageLoading && !pageFetchResult"
      class="empty-state-wrapper"
    >
      <nut-empty
        image="error"
        style="padding: 32px 30px"
      >
        <template #description>
          <h3>{{ $t('subPage.loadFailed.title') }}</h3>
          <p>{{ $t('subPage.loadFailed.desc') }}</p>
        </template>
      </nut-empty>
      <nut-button
        icon="refresh"
        type="primary"
        @click="init"
      >
        {{ $t('subPage.loadFailed.btn') }}
      </nut-button>
    </div>

    <!-- 底部批量操作栏（有选中项时出现） -->
    <div
      v-if="selectedCount > 0"
      class="selection-actions"
      :style="{ bottom: `${bottomSafeArea + 12}px` }"
    >
      <div class="selection-summary">
        {{ $t('recyclePage.subsPage.selectMode.selectedCount', { count: selectedCount }) }}
      </div>
      <nut-button
        plain
        size="small"
        type="primary"
        :disabled="isHandling"
        :loading="isRestoringSelected"
        @click="restoreSelected"
      >
        {{ $t('recyclePage.subsPage.selectMode.restore') }}
      </nut-button>
      <nut-button
        size="small"
        type="danger"
        :disabled="isHandling"
        :loading="isPurgingSelected"
        @click="confirmPurgeSelected"
      >
        {{ $t('recyclePage.subsPage.selectMode.delete') }}
      </nut-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, createVNode, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';

import logoIcon from '@/assets/icons/logo.png';
import logoRedIcon from '@/assets/icons/logo-red.png';
import { useRecycleApi } from '@/api/recycle';
import { useAppNotifyStore } from '@/store/appNotify';
import { useGlobalStore } from '@/store/global';
import { useSettingsStore } from '@/store/settings';
import { useSubsStore } from '@/store/subs';
import { openClosableDialog } from '@/utils/archive';
import { createGithubProxyUrlRewriter } from '@/utils/githubProxy';
import { normalizeTagArray } from '@/utils/shareTags';
import { storeToRefs } from 'pinia';

const recycleApi = useRecycleApi();
const { t } = useI18n();
const { showNotify } = useAppNotifyStore();
const subsStore = useSubsStore();
const globalStore = useGlobalStore();
const settingsStore = useSettingsStore();
const { bottomSafeArea } = storeToRefs(globalStore);
const { appearanceSetting, githubProxy, githubProxyRegex } = storeToRefs(settingsStore);

const pageLoading = ref(false);
const pageFetchResult = ref(true);
const entries = ref<RecycleEntry[]>([]);
const selectedIds = ref<string[]>([]);
const isRestoringSelected = ref(false);
const isPurgingSelected = ref(false);
const isHandling = computed(() => isRestoringSelected.value || isPurgingSelected.value);

const selectedIdSet = computed(() => new Set(selectedIds.value));
const selectedCount = computed(() => selectedIds.value.length);
const isAllSelected = computed(
  () => entries.value.length > 0 && selectedCount.value === entries.value.length,
);

// 条目展示信息
const displayName = (entry: RecycleEntry) => {
  return entry?.data?.displayName
    || entry?.data?.['display-name']
    || entry?.name
    || entry?.id;
};
const tags = (entry: RecycleEntry) => normalizeTagArray(entry?.data?.tag);
const iconIsColor = (entry: RecycleEntry) => entry?.data?.isIconColor !== false;
const displayIcon = (entry: RecycleEntry) => {
  const rawIcon = entry?.data?.icon || (appearanceSetting.value.isDefaultIcon ? logoIcon : logoRedIcon);
  const rewriter = createGithubProxyUrlRewriter(githubProxy.value, githubProxyRegex.value);
  return rewriter(rawIcon) || rawIcon;
};
const deletedAtLine = (entry: RecycleEntry) => {
  const time = entry?.deletedAt ? dayjs(entry.deletedAt).format('YYYY-MM-DD HH:mm') : '';
  return time
    ? t('recyclePage.subsPage.entry.deletedAt', { time })
    : '';
};
const expiryLine = (entry: RecycleEntry) => {
  const parts: string[] = [];
  if (entry?.data?.deleteDate) {
    parts.push(t('recyclePage.subsPage.entry.deleteDate', { date: entry.data.deleteDate }));
  }
  if (entry?.data?.disableDate) {
    parts.push(t('recyclePage.subsPage.entry.disableDate', { date: entry.data.disableDate }));
  }
  return parts.join(' · ');
};

// 多选
const isSelected = (entry: RecycleEntry) => selectedIdSet.value.has(entry.id);
const toggleSelection = (entry: RecycleEntry) => {
  if (selectedIdSet.value.has(entry.id)) {
    selectedIds.value = selectedIds.value.filter(id => id !== entry.id);
    return;
  }
  selectedIds.value = [...selectedIds.value, entry.id];
};
const toggleSelectAll = () => {
  if (isAllSelected.value) {
    selectedIds.value = [];
    return;
  }
  selectedIds.value = entries.value.map(entry => entry.id);
};

// 数据加载
const fetchEntries = async () => {
  try {
    const res = await recycleApi.getEntries();
    if (res?.data?.status === 'success') {
      const allEntries: RecycleEntry[] = res.data.data || [];
      // 后端已按删除时间倒序，这里只保留订阅类型
      entries.value = allEntries.filter(entry => entry?.type === 'sub');
      pageFetchResult.value = true;
      return true;
    }
  } catch (error) {
    console.log('fetchRecycleEntries error', error);
  }
  pageFetchResult.value = false;
  entries.value = [];
  return false;
};

const init = async () => {
  pageLoading.value = true;
  await fetchEntries();
  pageLoading.value = false;
};

// 列表刷新：回收站 + 主订阅列表
const refreshAfterChange = async () => {
  selectedIds.value = selectedIds.value.filter(id =>
    entries.value.some(entry => entry.id === id),
  );
  const tasks: Promise<unknown>[] = [fetchEntries()];
  tasks.push(subsStore.fetchSubsData());
  await Promise.all(tasks);
};

// 恢复
const applyRestoreResult = (result: RecycleRestoreResult) => {
  const successCount = result?.restored?.length ?? 0;
  const failedCount = result?.failed?.length ?? 0;

  if (failedCount === 0) {
    showNotify({
      type: 'success',
      title: t('recyclePage.subsPage.restore.succeedNotify', { count: successCount }),
    });
  } else {
    showNotify({
      type: 'danger',
      title: t('recyclePage.subsPage.restore.failNotify'),
      content: t('recyclePage.subsPage.restore.result', {
        success: successCount,
        failed: failedCount,
      }),
    });
  }

  // 重名自动重命名提示
  for (const item of result?.renamed ?? []) {
    showNotify({
      type: 'warning',
      title: t('recyclePage.subsPage.restore.renamedNotify', {
        from: item.from,
        to: item.to,
      }),
    });
  }
};

const restoreEntries = async (ids: string[]) => {
  try {
    const res = await recycleApi.restoreEntries({ ids });
    if (res?.data?.status === 'success') {
      applyRestoreResult(res.data.data as RecycleRestoreResult);
      await refreshAfterChange();
      return;
    }
  } catch (error) {
    console.log('restoreRecycleEntries error', error);
  }
  showNotify({
    type: 'danger',
    title: t('recyclePage.subsPage.restore.failNotify'),
  });
};

const restoreOne = (entry: RecycleEntry) => {
  restoreEntries([entry.id]);
};

const restoreSelected = async () => {
  if (selectedCount.value === 0 || isHandling.value) {
    return;
  }
  isRestoringSelected.value = true;
  await restoreEntries([...selectedIds.value]);
  isRestoringSelected.value = false;
};

// 彻底删除（二次确认）
const openPurgeConfirmDialog = (count: number, displayNameText: string, onOk: () => void) => {
  openClosableDialog({
    title: count === 1
      ? t('recyclePage.subsPage.delete.title')
      : t('recyclePage.subsPage.delete.batchTitle'),
    content: createVNode(
      'span',
      { style: 'white-space: pre-line;' },
      count === 1
        ? t('recyclePage.subsPage.delete.desc', { displayName: displayNameText })
        : t('recyclePage.subsPage.delete.batchDesc', { count }),
    ),
    popClass: 'auto-dialog',
    cancelText: t('recyclePage.subsPage.delete.btn.cancel'),
    okText: t('recyclePage.subsPage.delete.btn.confirm'),
    closeOnPopstate: true,
    lockScroll: false,
    closeable: true,
    closeIcon: 'close-little',
    onOk,
  });
};

const purgeEntries = async (ids: string[]) => {
  try {
    const res = await recycleApi.purgeEntries({ ids });
    if (res?.data?.status === 'success') {
      showNotify({
        type: 'danger',
        title: t('recyclePage.subsPage.delete.succeedNotify'),
      });
      await refreshAfterChange();
      return;
    }
  } catch (error) {
    console.log('purgeRecycleEntries error', error);
  }
  showNotify({
    type: 'danger',
    title: t('recyclePage.subsPage.delete.failNotify'),
  });
};

const confirmPurgeOne = (entry: RecycleEntry) => {
  openPurgeConfirmDialog(1, displayName(entry), () => purgeEntries([entry.id]));
};

const confirmPurgeSelected = () => {
  if (selectedCount.value === 0 || isHandling.value) {
    return;
  }
  const ids = [...selectedIds.value];
  openPurgeConfirmDialog(ids.length, '', () => {
    isPurgingSelected.value = true;
    purgeEntries(ids).finally(() => {
      isPurgingSelected.value = false;
    });
  });
};

onMounted(() => {
  init();
});
</script>

<style lang="scss" scoped>
.select-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 8px;
}

.select-all-control {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;

  .select-all-label {
    color: var(--second-text-color);
    font-size: 13px;
  }
}

.selected-summary {
  color: var(--comment-text-color);
  font-size: 12px;
}

.recycle-list-wrapper {
  width: calc(100% - 1.5rem);
  margin-left: auto;
  margin-right: auto;
}

.recycle-item {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  margin-bottom: 12px;
  padding: 14px 12px 14px 6px;
  border-radius: var(--item-card-radios);
  background: var(--card-color);
  overflow: hidden;

  &.selected {
    box-shadow: 0 0 8px var(--primary-color);
  }
}

.select-checkbox {
  flex-shrink: 0;
  padding-left: 6px;
}

.recycle-item-icon {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 10px;
  }
}

.recycle-item-content {
  flex: 1;
  min-width: 0;
  line-height: 1.5;
}

.item-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.item-title {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--primary-text-color);
  font-size: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-actions {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;

  .item-action-btn {
    background-color: transparent;
    border: none;
    padding: 10px 6px;
    margin: -10px 0;
    cursor: pointer;
    display: inline-flex;
    justify-content: center;
    align-items: center;

    svg {
      width: 16px;
      height: 16px;
      color: var(--comment-text-color);
    }

    &.danger svg {
      color: var(--danger-color);
    }
  }
}

.item-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;

  .tag {
    display: inline-flex;

    :deep(.nut-tag) {
      padding: 2px 3px;
      font-size: 11px;
      line-height: 1.2;
    }
  }
}

.item-detail {
  margin-top: 4px;
  color: var(--comment-text-color);
  font-size: 12px;
  line-height: 1.5;
  word-break: break-all;
}

.empty-state-wrapper {
  margin-top: 48px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;

  h3 {
    color: var(--primary-text-color);
    margin-bottom: 4px;
  }

  p {
    color: var(--comment-text-color);
  }
}

.selection-actions {
  @include centered-fixed-container;
  width: calc(100% - 1.5rem);
  max-width: calc(100% - 1.5rem);
  z-index: 1000;
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-radius: 16px;
  background: var(--popup-color);
  box-shadow: 0 8px 24px #0003;

  @media screen and (min-width: 600px) {
    max-width: calc(85% - 1.5rem);
  }

  @media screen and (min-width: 768px) {
    max-width: calc(#{$container-width-md} - 1.5rem);
  }

  @media screen and (min-width: 900px) {
    max-width: calc(#{$container-width-lg} - 1.5rem);
  }

  @media screen and (min-width: 1200px) {
    max-width: calc(#{$container-width-xl} - 1.5rem);
  }
}

.selection-summary {
  flex: 1;
  min-width: 0;
  color: var(--primary-text-color);
  font-weight: bold;
}
</style>
