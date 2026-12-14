import type { AxiosPromise } from 'axios';

import request from '@/api';

export function useRecycleApi() {
  return {
    getEntries: (): AxiosPromise<MyAxiosRes> => {
      return request({
        url: '/api/recycle',
        method: 'get',
      });
    },
    restoreEntries: (data: { ids: string[] }): AxiosPromise<MyAxiosRes> => {
      return request({
        url: '/api/recycle/restore',
        method: 'post',
        data,
      });
    },
    purgeEntries: (data?: { ids?: string[] }): AxiosPromise<MyAxiosRes> => {
      return request({
        url: '/api/recycle/purge',
        method: 'post',
        data,
      });
    },
  };
}
