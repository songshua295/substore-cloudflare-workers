import request from '@/api';
import { AxiosPromise } from 'axios';

export function usePlatformsApi() {
  return {
    getPlatforms: (): AxiosPromise<MyAxiosRes> => {
      return request({
        url: '/api/platforms',
        method: 'get',
      });
    },
    getOnePlatform: (id: string): AxiosPromise<MyAxiosRes> => {
      return request({
        url: `/api/platform/${encodeURIComponent(id)}`,
        method: 'get',
      });
    },
    createPlatform: (data: SyncPlatform): AxiosPromise<MyAxiosRes> => {
      return request({
        url: '/api/platforms',
        method: 'post',
        data,
      });
    },
    editPlatform: (
      id: string,
      data: SyncPlatform,
    ): AxiosPromise<MyAxiosRes> => {
      return request({
        url: `/api/platform/${encodeURIComponent(id)}`,
        method: 'patch',
        data,
      });
    },
    deletePlatform: (id: string): AxiosPromise<MyAxiosRes> => {
      return request({
        url: `/api/platform/${encodeURIComponent(id)}`,
        method: 'delete',
      });
    },
  };
}
