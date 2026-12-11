import { usePlatformsApi } from '@/api/platforms';
import i18n from '@/locales';
import { useAppNotifyStore } from '@/store/appNotify';
import { defineStore } from 'pinia';

const { t } = i18n.global;
const platformsApi = usePlatformsApi();

export const usePlatformStore = defineStore('platformsStore', {
  state: (): SyncPlatformStoreState => {
    return {
      platforms: [],
      fetched: false,
    };
  },
  getters: {},
  actions: {
    async fetchPlatforms() {
      try {
        const { data } = await platformsApi.getPlatforms();
        if (data.status === 'success') {
          this.platforms = data.data;
        }
      } finally {
        this.fetched = true;
      }
    },
    async createPlatform(data: SyncPlatform) {
      const { showNotify } = useAppNotifyStore();
      const res = await platformsApi.createPlatform(data);
      if (res?.data?.status === 'success') {
        await this.fetchPlatforms();
        showNotify({
          title: t('syncPage.platformEditor.succeedNotify'),
          type: 'success',
        });
        return true;
      }
      return false;
    },
    async editPlatform(id: string, data: SyncPlatform) {
      const { showNotify } = useAppNotifyStore();
      const res = await platformsApi.editPlatform(id, data);
      if (res?.data?.status === 'success') {
        await this.fetchPlatforms();
        showNotify({
          title: t('syncPage.platformEditor.succeedNotify'),
          type: 'success',
        });
        return true;
      }
      return false;
    },
    async deletePlatform(id: string) {
      const { showNotify } = useAppNotifyStore();
      const res = await platformsApi.deletePlatform(id);
      if (res?.data?.status === 'success') {
        await this.fetchPlatforms();
        showNotify({
          title: t('syncPage.platformEditor.deleteSucceedNotify'),
          type: 'success',
        });
        return true;
      }
      return false;
    },
  },
});
