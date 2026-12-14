// 回收站条目（软删除）
// type 当前仅接入 'sub'，预留 'collection' | 'artifact' | 'file' 供后续扩展
interface RecycleEntry {
  id: string;
  type: 'sub' | 'collection' | 'artifact' | 'file';
  name?: string;
  data?: any;
  deletedAt?: string;
}

interface RecycleRestoreResultItem {
  id: string;
  type: string;
  name: string;
}

interface RecycleRestoreRenamedItem {
  id: string;
  from: string;
  to: string;
}

interface RecycleRestoreFailedItem {
  id: string;
  reason: string;
}

interface RecycleRestoreResult {
  restored: RecycleRestoreResultItem[];
  renamed: RecycleRestoreRenamedItem[];
  failed: RecycleRestoreFailedItem[];
}
