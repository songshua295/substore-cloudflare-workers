<template>
  <div class="recycle-page-wrapper">
    <!-- 子功能入口卡片列表（数组驱动，后续新增子功能只需追加数组项） -->
    <div class="entry-list">
      <div
        v-for="entry in moduleEntries"
        :key="entry.key"
        class="entry-card"
        @click="router.push(entry.route)"
      >
        <div class="entry-icon">
          <font-awesome-icon :icon="entry.icon" />
        </div>
        <div class="entry-content">
          <div class="entry-title-row">
            <span class="entry-title">{{ entry.title }}</span>
            <span
              v-if="entry.count > 0"
              class="entry-count"
            >{{ entry.count }}</span>
          </div>
          <p class="entry-desc">{{ entry.desc }}</p>
        </div>
        <nut-icon
          class="entry-arrow"
          name="right"
        />
      </div>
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
        @click="fetchSubRecycleCount"
      >
        {{ $t('subPage.loadFailed.btn') }}
      </nut-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { useRecycleApi } from '@/api/recycle';
import { useAppNotifyStore } from '@/store/appNotify';

const recycleApi = useRecycleApi();
const { t } = useI18n();
const router = useRouter();
const { showNotify } = useAppNotifyStore();

const pageLoading = ref(true);
const pageFetchResult = ref(true);
const subRecycleCount = ref(0);

// 回收站子功能入口：数组驱动，后续新增子功能（如文件回收/配置回收）在此追加
const moduleEntries = computed(() => [
  {
    key: 'subs',
    icon: 'fa-solid fa-link',
    title: t('recyclePage.entry.subsTitle'),
    desc: t('recyclePage.entry.subsDesc'),
    route: '/recycle/subs',
    count: subRecycleCount.value,
  },
]);

// 查询回收站条目数，用于入口卡片徽标
const fetchSubRecycleCount = async () => {
  pageLoading.value = true;
  try {
    const res = await recycleApi.getEntries();
    if (res?.data?.status === 'success') {
      const entries: RecycleEntry[] = res.data.data || [];
      subRecycleCount.value = entries.filter(
        entry => entry?.type === 'sub',
      ).length;
      pageFetchResult.value = true;
      return;
    }
  } catch (error) {
    console.log('fetchRecycleEntries error', error);
    showNotify({
      title: t('subPage.loadFailed.title'),
      type: 'danger',
    });
  }
  pageFetchResult.value = false;
  pageLoading.value = false;
};

onMounted(() => {
  fetchSubRecycleCount();
});
</script>

<style lang="scss" scoped>
.recycle-page-wrapper {
  width: calc(100% - 1.5rem);
  margin-left: auto;
  margin-right: auto;
}

.entry-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 4px;
}

.entry-card {
  cursor: pointer;
  display: flex;
  align-items: center;
  padding: 14px 16px;
  border-radius: var(--item-card-radios);
  background: var(--card-color);
  transition: transform 0.2s ease;

  &:active {
    transform: scale(0.99);
  }

  .entry-icon {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    margin-right: 14px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--primary-color);
    background: var(--second-button-color, rgba(0, 0, 0, 0.06));

    svg {
      width: 18px;
      height: 18px;
    }
  }

  .entry-content {
    flex: 1;
    min-width: 0;
  }

  .entry-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .entry-title {
    color: var(--primary-text-color);
    font-size: 16px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .entry-count {
    flex-shrink: 0;
    min-width: 18px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--danger-color);
    color: #fff;
    font-size: 11px;
    line-height: 1.5;
    text-align: center;
  }

  .entry-desc {
    margin-top: 4px;
    color: var(--comment-text-color);
    font-size: 12px;
    line-height: 1.5;
    word-break: break-all;
  }

  .entry-arrow {
    flex-shrink: 0;
    color: var(--lowest-text-color);
  }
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
</style>
