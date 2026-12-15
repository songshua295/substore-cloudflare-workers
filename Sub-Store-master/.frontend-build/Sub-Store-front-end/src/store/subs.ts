import { useSubsApi } from '@/api/subs';
import { useFilesApi } from '@/api/files';
import { useArtifactsApi } from '@/api/artifacts';
import { useShareApi } from '@/api/share';
import i18n from '@/locales';
import { useAppNotifyStore } from '@/store/appNotify';
import { useArtifactsStore } from '@/store/artifacts';
import { getFlowsUrlList } from '@/utils/getFlowsUrlList';
import { isAbortError, runFrontendRequestTask } from '@/utils/requestConcurrency';
import { isShareExpirationMode, isShareExpirationUnit } from '@/utils/share';
import { normalizeTagArray } from '@/utils/shareTags';
import { defineStore } from 'pinia';

const { t } = i18n.global;
const subsApi = useSubsApi();
const filesApi = useFilesApi();
const artifactsApi = useArtifactsApi();
const shareApi = useShareApi();

const fetchFlowsAbortControllers = new Set<AbortController>();
const fetchFlowAbortControllers = new Map<string, AbortController>();
const latestFlowRequestVersions = new Map<string, number>();
let flowRequestSequence = 0;

// 到期自动停用/删除 惰性检查防重入标记
let isExpiryActionsRunning = false;

// 本地日期字符串（YYYY-MM-DD），与后端到期清理逻辑一致
const getLocalDateString = () => {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  const day = `${now.getDate()}`.padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

// 到期判断：'YYYY-MM-DD' 字符串比较即为日期先后比较
const isExpiryDue = (date?: string | null, today?: string) => {
  if (!date) return false;
  return (today ?? getLocalDateString()) >= date;
};

const canFetchFlowsForCurrentPage = () => window.location.pathname === '/subs';

const createFlowRequestState = (flowKey: string, parentSignal: AbortSignal) => {
  fetchFlowAbortControllers.get(flowKey)?.abort();

  const version = ++flowRequestSequence;
  const abortController = new AbortController();
  const abortCurrentFlow = () => abortController.abort();

  fetchFlowAbortControllers.set(flowKey, abortController);
  latestFlowRequestVersions.set(flowKey, version);

  if (parentSignal.aborted) {
    abortController.abort();
  } else {
    parentSignal.addEventListener('abort', abortCurrentFlow, { once: true });
  }

  return {
    signal: abortController.signal,
    version,
    clear: () => {
      parentSignal.removeEventListener('abort', abortCurrentFlow);
      if (fetchFlowAbortControllers.get(flowKey) === abortController) {
        fetchFlowAbortControllers.delete(flowKey);
      }
      clearFlowRequestVersion(flowKey, version);
    },
  };
};

const isLatestFlowRequest = (flowKey: string, version: number, signal?: AbortSignal) => {
  return !signal?.aborted && latestFlowRequestVersions.get(flowKey) === version;
};

const clearFlowRequestVersion = (flowKey: string, version: number) => {
  if (latestFlowRequestVersions.get(flowKey) === version) {
    latestFlowRequestVersions.delete(flowKey);
  }
};

type FetchFlowsOptions = {
  cancelPrevious?: boolean;
  missingOnly?: boolean;
  priority?: number;
};

const normalizeShare = (share: Share): Share => {
  const expiresAt = share?.expiresAt == null ? null : Number(share.expiresAt);
  const exp = share?.exp == null ? null : Number(share.exp);
  const count = share?.count == null ? null : Number(share.count);
  const usedCount = share?.usedCount == null ? null : Number(share.usedCount);
  const mode = isShareExpirationMode(share?.mode) ? share.mode : null;
  const expiresValue = share?.expiresValue == null ? null : Number(share.expiresValue);
  const expiresUnit = isShareExpirationUnit(share?.expiresUnit) ? share.expiresUnit : null;

  return {
    ...share,
    tag: normalizeTagArray(share?.tag),
    mode,
    expiresValue: Number.isFinite(expiresValue) && expiresValue > 0 ? String(expiresValue) : null,
    expiresUnit,
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    exp: Number.isFinite(exp) ? exp : null,
    count: Number.isSafeInteger(count) ? count : null,
    usedCount: Number.isSafeInteger(usedCount) ? usedCount : null,
  };
};

type ShareUpdateResult =
  | {
      status: 'success';
      token: string | null;
    }
  | {
      status: 'retry_create';
    }
  | {
      status: 'failed';
    };
// class TaskProcessor {
//   #fulfilledIndexes; // 已完成任务的索引集合
//   #results; // 所有任务的执行结果
//   #shouldStopAll; //停止所有任务
//   #stopCount; //已停止任务的数量

//   /**
//    * 状态初始化函数
//    * @private
//    */

//   #initializeState() {
//     this.#fulfilledIndexes = new Set();
//     this.#results = [];
//     this.#shouldStopAll = false;
//     this.#stopCount = 0;
//   }

//   /**
//    * 停止所有任务
//    * @param {string} [message]
//    */
//   stopAll(message = "") {
//     this.#shouldStopAll = true;
//     throw new Error(message);
//   }

//   /**
//    * 停止单个任务
//    * @param {string} [message]
//    */
//   stop(message = "") {
//     this.#stopCount++;
//     throw new Error(message);
//   }

//   /**
//    * 创建延时Promise
//    * @param {number} seconds - 延时秒数
//    * @returns {Promise<void>}
//    */
//   #delay(seconds) {
//     return seconds
//       ? new Promise((resolve) => setTimeout(resolve, seconds * 1000))
//       : Promise.resolve();
//   }

//   /**
//    * 检查值是否为Promise
//    * @param {any} value
//    * @returns {boolean}
//    */
//   #isPromise(value) {
//     return Boolean(value && typeof value.then === "function");
//   }

//   /**
//    * 任务标准化
//    * @param {Function|Promise|any} task
//    * @returns {Function}
//    */
//   #normalizeTask(task) {
//     if (this.#isPromise(task)) return task;
//     if (typeof task === "function") return task;
//     return () => task;
//   }

//   /**
//    * 处理Promise数组，分类收集成功和失败结果
//    * @param {Array<Promise>} promiseArray - Promise数组
//    * @returns {Promise<{resolve?: Array, reject?: Array}>}
//    */
//   async #resolvePromises(promiseArray) {
//     const reject = [];
//     const resolve = [];

//     for (const promise of promiseArray) {
//       try {
//         resolve.push(await promise);
//       } catch (error) {
//         reject.push(error);
//       }
//     }

//     if (resolve.length && !reject.length) return { resolve };
//     if (reject.length && !resolve.length) return { reject };
//     return { resolve, reject };
//   }

//   /**
//    * 执行限制并发数的任务组
//    * @param {Array} tasks - 任务数组
//    * @param {number} concurrencyLimit - 并发限制
//    * @returns {Promise<boolean>} 是否所有任务都已完成
//    */
//   async #executeTasksWithLimit(tasks, concurrencyLimit) {
//     const executing = new Set();

//     for (let i = 0; i < tasks.length; i++) {
//       // 检查是否需要中断所有任务处理
//       if (this.#shouldStopAll) return false;
//       // 如果该任务已完成，继续下一个任务
//       if (this.#fulfilledIndexes.has(i)) continue;

//       const task = tasks[i];
//       const p = this.#isPromise(task) ? task : Promise.resolve().then(task);
//       this.#results[i] = p;

//       const e = p.then(() => {
//         executing.delete(e);
//         this.#fulfilledIndexes.add(i);
//       });

//       executing.add(e);

//       console.log('并发数', executing.size)

//       executing.size >= concurrencyLimit &&
//         (await Promise.race(executing).catch(() => {}));
//     }

//     await Promise.allSettled(this.#results);
//     return this.#fulfilledIndexes.size + this.#stopCount >= tasks.length;
//   }

//   /**
//    * 处理并发任务的主函数
//    * @param {Array} tasks - 任务数组
//    * @param {number} [concurrencyLimit=10] - 并发限制
//    * @param {number} [maxRetry=2] - 最大重试次数
//    * @param {number} [waitTime=0] - 重试等待时间(秒)
//    * @returns {Promise<{resolve?: Array, reject?: Array}>}
//    */
//   async runTasks({ tasks = [], concurrencyLimit = 10, maxRetry = 2, waitTime = 0 }) {
//     this.#initializeState();
//     tasks = tasks.map(this.#normalizeTask, this);

//     while (maxRetry-- && !this.#shouldStopAll) {
//       const isFulfilled = await this.#executeTasksWithLimit(tasks, concurrencyLimit);
//       if (isFulfilled) break;
//       maxRetry && (await this.#delay(waitTime));
//     }

//     return this.#resolvePromises(this.#results);
//   }
// }
export const useSubsStore = defineStore('subsStore', {
  state: (): SubsStoreState => {
    return {
      subs: [],
      collections: [],
      flows: {},
      files: [],
      shares: [],
    };
  },
  getters: {
    hasSubs: ({ subs }): boolean => subs.length > 0,
    hasCollections: ({ collections }): boolean => collections.length > 0,
    getOneSub:
      ({ subs }): GetOne<Sub> =>
      (name: string) =>
        subs.find(sub => sub.name === name),
    getOneCollection:
      ({ collections }): GetOne<Collection> =>
      (name: string): Collection =>
        collections.find(collection => collection.name === name),
    hasFiles: ({ files }): boolean => files.length > 0,
    getOneFile:
      ({ files }): GetOne<any> =>
      (name: string) =>
        files.find(file => file.name === name),
    hasShares: ({ shares }): boolean => shares.length > 0,
    getOneShare:
      ({ shares }): GetOne<Share> =>
      (token: string) =>
        shares.find(share => share.token === token),
  },
  actions: {
    async fetchSubsData() {
      await Promise.allSettled([
        runFrontendRequestTask(async () => {
          const res = await subsApi.getSubs();
          if ('data' in res.data) {
            this.subs = res.data.data.map(i => {
              // 兼容历史数据中的字符串标签（如 "a,b"），规范化为数组而不是丢弃
              i.tag = normalizeTagArray(i.tag);
              return i
            });
          }
        }, 'subs.getSubs'),
        runFrontendRequestTask(async () => {
          const res = await subsApi.getCollections();
          if ('data' in res.data) {
            this.collections = res.data.data.map(i => {
              // 同上：字符串标签规范化为数组
              i.tag = normalizeTagArray(i.tag);
              return i
            });
          }
        }, 'subs.getCollections'),
        runFrontendRequestTask(async () => {
          const res = await filesApi.getWholeFiles();
          if ('data' in res.data) {
            this.files = res.data.data;
          }
        }, 'files.getWholeFiles'),
        runFrontendRequestTask(async () => {
          const res = await shareApi.getShares();
          if ('data' in res.data) {
            this.shares = res.data.data.map(normalizeShare);
          }
        }, 'share.getShares'),
      ]);
    },
    setOneData(type: string, name: string, data: any) {
      const index = this[type].findIndex(item => item.name === name);
      if (index !== -1) {
        this[type][index] = data;
      }
    },
    async updateOneData(type: string, name: string) {
      try {
        let res;
        if (type === 'subs') {
          res = await subsApi.getOne('sub', name);
        } else if (type === 'collections') {
          res = await subsApi.getOne('collection', name);
        } else if (type === 'files') {
          res = await filesApi.getWholeFile(name);
        }
        if (res?.data?.status === 'success') {
          const index = this[type].findIndex(item => item.name === name);
          if (index === -1) return;
          const previous = this[type][index];
          const next = res.data.data;
          if (!previous || !next) return;
          // 服务端未返回 status 时保留本地值，避免圆点状态丢失
          if (next.status === undefined && previous.status !== undefined) {
            next.status = previous.status;
          }
          // 原地更新，保持数组项位置与引用稳定（顺序由列表层控制）
          Object.assign(previous, next);
        } 
      } catch (error) {
        console.log('updateOneData error', error);
      }
    },
    cancelFetchFlows() {
      if (
        fetchFlowsAbortControllers.size === 0
        && fetchFlowAbortControllers.size === 0
        && latestFlowRequestVersions.size === 0
      ) return;

      fetchFlowsAbortControllers.forEach(controller => controller.abort());
      fetchFlowsAbortControllers.clear();
      fetchFlowAbortControllers.forEach(controller => controller.abort());
      fetchFlowAbortControllers.clear();
      latestFlowRequestVersions.clear();
      console.log('[frontend-request-concurrency] cancel fetchFlows');
    },
    async fetchFlows(sub?: Sub[], options: FetchFlowsOptions = {}) {
      type FlowUrlItem = [string, string, boolean, boolean, boolean];
      if (!canFetchFlowsForCurrentPage()) {
        this.cancelFetchFlows();
        console.log('[frontend-request-concurrency] skip fetchFlows outside /subs');
        return;
      }

      const isTargetedFetch = Boolean(sub);
      const {
        cancelPrevious = !isTargetedFetch,
        missingOnly = false,
        priority = isTargetedFetch ? 100 : 0,
      } = options;

      if (cancelPrevious) {
        this.cancelFetchFlows();
      }

      const abortController = new AbortController();
      fetchFlowsAbortControllers.add(abortController);
      const { signal } = abortController;

      const asyncGetFlow = async (
        [url, name, noFlow, hideExpire, showRemaining],
        index,
        requestVersion: number,
        requestSignal: AbortSignal,
        clearRequest: () => void,
      ) => {
        console.log(`[START] ${index} ${url}fetching flow`)
        try {
          if (!isLatestFlowRequest(url, requestVersion, requestSignal)) {
            console.log(`[SKIP] ${index} ${url} stale flow`)
            return;
          }

          if (noFlow) {
            this.flows[url] = { status:'noFlow' };
          } else {
            const res = await subsApi.getFlow(name, requestSignal);
            if (!isLatestFlowRequest(url, requestVersion, requestSignal)) {
              console.log(`[SKIP] ${index} ${url} stale flow`)
              return;
            }

            const data = res?.data;
            if (data) {
              this.flows[url] = {...data, hideExpire, showRemaining };
            }
          }
        } catch (e) {
          if (isAbortError(e) || requestSignal.aborted) {
            throw e;
          }
        } finally {
          clearRequest();
          console.log(`[END] ${index} ${url} fetching flow`)
        }
      };
      // const subs = sub || this.subs;
      // getFlowsUrlList(subs).forEach(asyncGetFlow);
      // 多次反复开启 容易爆内存 尝试分批请求 3/100ms
      const flowsUrlList = (getFlowsUrlList(sub || this.subs) as FlowUrlItem[])
        .filter(([url]) => !missingOnly || !(url in this.flows));
      // const processor = new TaskProcessor();
      // await processor.runTasks({
      //   tasks: flowsUrlList.map((item, index) => async() => {
      //     await asyncGetFlow(item, index);
      //   }),
      //   concurrencyLimit: 3,
      //   maxRetry: 1,
      //   waitTime: 0,
      // });

      const flowTasks = [] as Array<{ label: string; signal: AbortSignal; task: () => Promise<void> }>;

      flowsUrlList.forEach((item, index) => {
        const [url, , noFlow] = item;
        const requestState = createFlowRequestState(url, signal);
        if (noFlow) {
          if (isLatestFlowRequest(url, requestState.version, requestState.signal)) {
            this.flows[url] = { status:'noFlow' };
          }
          requestState.clear();
          return;
        }
        flowTasks.push({
          label: `subs.getFlow:${item[1]}`,
          signal: requestState.signal,
          task: () => asyncGetFlow(
            item,
            index,
            requestState.version,
            requestState.signal,
            requestState.clear,
          ),
        });
      });

      try {
        await Promise.all(flowTasks.map(({ label, signal: flowSignal, task }) => (
          runFrontendRequestTask(task, label, { priority, signal: flowSignal })
            .catch((error) => {
              if (!isAbortError(error) && !flowSignal.aborted) {
                throw error;
              }
            })
        )))
      } catch (error) {
        if (!isAbortError(error) && !signal.aborted) {
          throw error;
        }
      } finally {
        fetchFlowsAbortControllers.delete(abortController);
      }
  
      // const batches = [];

      // for (let i = 0; i < flowsUrlList.length; i += 4) {
      //   const batch = flowsUrlList.slice(i, i + 4);
      //   batches.push(batch);
      // }

      // for (const batch of batches) {
      //   const promises = batch.map(asyncGetFlow);
      //   await Promise.all(promises);
      //   // await new Promise((resolve) => setTimeout(resolve, 150));
      // }
    },
    async deleteSub(
      type: SubsType,
      name: string,
      mode?: DeleteMode,
      isShowNotify: boolean = true,
    ) {
      try {
        const { showNotify } = useAppNotifyStore();

        const { data } = await subsApi.deleteSub(type, name, mode);
        if (data.status === 'success') {
          await this.fetchSubsData();
          isShowNotify && showNotify({
            type: mode === 'archive' ? 'success' : 'danger',
            title:
              mode === 'archive'
                ? t('archivePage.liveDelete.succeedNotify')
                : t('subPage.deleteSub.succeedNotify'),
          });
          return true;
        }
      } catch (error) {
        console.log('deleteSub error', error);
      }

      return false;
    },
    async fetchFiles() {
      await runFrontendRequestTask(() => filesApi.getWholeFiles(), 'files.getWholeFiles').then(res => {
        if ('data' in res.data) {
          this.files = res.data.data;
        }
      }).catch((err) => {
        console.log('fetchFiles err', err);
      });
    },
    async deleteFile(
      name: string,
      mode?: DeleteMode,
      isShowNotify: boolean = true,
    ) {
      try {
        const { showNotify } = useAppNotifyStore();

        const { data } = await filesApi.deleteFile(name, mode);
        if (data.status === 'success') {
          await this.fetchFiles();
          isShowNotify && showNotify({
            type: mode === 'archive' ? 'success' : 'danger',
            title:
              mode === 'archive'
                ? t('archivePage.liveDelete.succeedNotify')
                : t('filePage.deleteFile.succeedNotify'),
          });
          return true;
        }
      } catch (error) {
        console.log('deleteFile error', error);
      }

      return false;
    },
    // 到期自动停用/删除（惰性检查）：扫描订阅/组合订阅/文件/远程配置四类对象
    // 今天 >= deleteDate → 删除；今天 >= disableDate 且未停用 → 停用
    // 应用启动/数据加载后调用一次，防重入
    async applyExpiryActions() {
      if (isExpiryActionsRunning) return;
      isExpiryActionsRunning = true;
      try {
        const today = getLocalDateString();
        let disabledCount = 0;
        let deletedCount = 0;
        let hasChange = false;

        // 订阅与组合订阅处理
        const handleExpiryItem = async (
          type: 'sub' | 'collection',
          item: Sub | Collection,
        ) => {
          if (isExpiryDue(item?.deleteDate, today)) {
            deletedCount++;
            hasChange = true;
            await subsApi
              .deleteSub(type, item.name)
              .catch((err) => console.log('expiry deleteSub error', err));
            return;
          }
          if (isExpiryDue(item?.disableDate, today) && item.status !== 'disabled') {
            disabledCount++;
            hasChange = true;
            await subsApi
              .editSub(type, item.name, {
                name: item.name,
                status: 'disabled',
              } as Sub)
              .catch((err) => console.log('expiry disableSub error', err));
          }
        };

        // 文件处理
        const handleExpiryFile = async (file: any) => {
          if (isExpiryDue(file?.deleteDate, today)) {
            deletedCount++;
            hasChange = true;
            await filesApi
              .deleteFile(file.name)
              .catch((err) => console.log('expiry deleteFile error', err));
            return;
          }
          if (isExpiryDue(file?.disableDate, today) && file.status !== 'disabled') {
            disabledCount++;
            hasChange = true;
            await filesApi
              .editFile(file.name, { name: file.name, status: 'disabled' })
              .catch((err) => console.log('expiry disableFile error', err));
          }
        };

        // 远程配置处理
        const artifactsStore = useArtifactsStore();
        const handleExpiryArtifact = async (artifact: Artifact) => {
          if (isExpiryDue(artifact?.deleteDate, today)) {
            deletedCount++;
            hasChange = true;
            await artifactsApi
              .deleteArtifact(artifact.name)
              .catch((err) => console.log('expiry deleteArtifact error', err));
            return;
          }
          if (isExpiryDue(artifact?.disableDate, today) && artifact.status !== 'disabled') {
            disabledCount++;
            hasChange = true;
            await artifactsApi
              .editArtifact(artifact.name, {
                name: artifact.name,
                status: 'disabled',
              } as Artifact)
              .catch((err) => console.log('expiry disableArtifact error', err));
          }
        };

        await Promise.all([
          ...this.subs.map((item) => handleExpiryItem('sub', item)),
          ...this.collections.map((item) => handleExpiryItem('collection', item)),
          ...this.files.map((file) => handleExpiryFile(file)),
          ...artifactsStore.artifacts.map((artifact) => handleExpiryArtifact(artifact)),
        ]);

        if (hasChange) {
          // 有变更时刷新列表数据后再提示
          await this.fetchSubsData();
          await artifactsStore.fetchArtifactsData();
          const { showNotify } = useAppNotifyStore();
          const parts: string[] = [];
          if (disabledCount > 0) {
            parts.push(t('subPage.expiryNotify.disabled', { n: disabledCount }));
          }
          if (deletedCount > 0) {
            parts.push(t('subPage.expiryNotify.deleted', { n: deletedCount }));
          }
          if (parts.length > 0) {
            showNotify({ type: 'warning', title: parts.join(' / ') });
          }
        }
      } finally {
        isExpiryActionsRunning = false;
      }
    },
    async fetchShareData() {
      await runFrontendRequestTask(() => shareApi.getShares(), 'share.getShares').then((res) => {
        if ("data" in res.data) {
          this.shares = res.data.data.map(normalizeShare);
        }
      }).catch((err) => {
        console.log('fetchShareData err', err);
      });
    },
    async deleteShare(
      token: string,
      type: string,
      name: string,
      mode?: DeleteMode,
      isShowNotify: boolean = true,
    ) {
      try {
        const { showNotify } = useAppNotifyStore();

        const { data } = await shareApi.deleteShare(token, type, name, mode);
        if (data.status === "success") {
          await this.fetchShareData();
          isShowNotify && showNotify({
            type: mode === 'archive' ? 'success' : "danger",
            title:
              mode === 'archive'
                ? t('archivePage.liveDelete.succeedNotify')
                : t("sharePage.deleteShare.succeedNotify"),
          });
          return true;
        }
      } catch (error) {
        console.log('deleteShare error', error);
      }

      return false;
    },
    async updateShare(
      token: string,
      type: string,
      name: string,
      data: ShareToken,
      isShowNotify: boolean = true,
    ): Promise<ShareUpdateResult> {
      let deleteSucceeded = false;
      try {
        const { showNotify } = useAppNotifyStore();

        const deleteRes = await shareApi.deleteShare(token, type, name);
        if (deleteRes.data.status !== 'success') {
          throw new Error('deleteShare failed');
        }
        deleteSucceeded = true;

        const createRes = await shareApi.createShare(data);
        if (createRes.data.status === 'success') {
          await this.fetchShareData();
          isShowNotify && showNotify({
            type: 'success',
            title: t('sharePage.editor.edit.succeedNotify'),
          });
          return {
            status: 'success',
            token: createRes.data.data?.token || null,
          };
        }

        return {
          status: 'retry_create',
        };
      } catch (error) {
        console.log('updateShare error', error);
      }

      if (isShowNotify) {
        const { showNotify } = useAppNotifyStore();
        showNotify({
          type: 'danger',
          title: t('sharePage.editor.failNotify'),
        });
      }

      return {
        status: deleteSucceeded ? 'retry_create' : 'failed',
      };
    },
  },
});
