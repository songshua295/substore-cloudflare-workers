export const SCHEMA_VERSION_KEY = 'schemaVersion';
export const SETTINGS_KEY = 'settings';
export const SUBS_KEY = 'subs';
export const COLLECTIONS_KEY = 'collections';
export const FILES_KEY = 'files';
export const MODULES_KEY = 'modules';
export const ARTIFACTS_KEY = 'artifacts';
export const RULES_KEY = 'rules';
export const TOKENS_KEY = 'tokens';
export const ARCHIVES_KEY = 'archives';
export const PLATFORMS_KEY = 'platforms';
export const GIST_BACKUP_KEY = 'Auto Generated Sub-Store Backup';
export const GIST_BACKUP_FILE_NAME = 'Sub-Store';
export const GIST_DOWNLOAD_TOKEN_STRATEGIES = ['ask', 'overwrite', 'keep'];
export const ARTIFACT_REPOSITORY_KEY = 'Sub-Store Artifacts Repository';
export const RESOURCE_CACHE_KEY = '#sub-store-cached-resource';
export const HEADERS_RESOURCE_CACHE_KEY = '#sub-store-cached-headers-resource';
export const SCRIPT_RESOURCE_CACHE_KEY = '#sub-store-cached-script-resource';
export const LOGS_KEY = '#sub-store-logs';
// 回收站：软删除的订阅等对象暂存于此，支持恢复与彻底删除
export const RECYCLE_BIN_KEY = '#recycle-bin';
// 回收站容量上限，超出时丢弃最旧的条目
export const RECYCLE_BIN_MAX_COUNT = 200;
export const DEFAULT_CACHE_TTL = 60 * 60 * 1000; // 1 hour
export const DEFAULT_HEADERS_CACHE_TTL = 60 * 1000; // 1 min
export const DEFAULT_SCRIPT_CACHE_TTL = 48 * 3600 * 1000; // 48 hours
export const DEFAULT_LOGS_MAX_COUNT = 0;

export const DEFAULT_ARTIFACT_CACHE_TTL = 60 * 1000; // 60s，产物级缓存默认 TTL
