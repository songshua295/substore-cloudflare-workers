interface ArtifactsStoreState {
  artifacts: Artifact[];
}

type ArtifactsPlatform =
  | 'Surge'
  | 'SurgeMac'
  | 'QX'
  | 'Loon'
  | 'Clash'
  | 'Surfboard'
  | 'Stash'
  | 'ShadowRocket'
  | 'Egern'
  | 'ClashMeta'
  | 'sing-box'
  | 'V2Ray'
  | 'URI'
  | 'JSON';

type ArtifactType = 'collection' | 'subscription' | 'file';

interface Artifact {
  name: string;
  displayName?: string;
  remark?: string;
  icon?: string;
  isIconColor?: boolean;
  iconFit?: ImageFit | null;
  type: ArtifactType;
  source: string;
  platform: ArtifactsPlatform;
  tag?: string[];
  sync?: boolean;
  cron?: string;
  syncInterval?: number;
  nextRunAt?: number;
  platformId?: string;
  syncPath?: string;
  upload?: boolean;
  includeUnsupportedProxy?: boolean;
  prettyYaml?: boolean;
  'age-public-key'?: string;
  updated?: number;
  url?: string;
  // 到期自动停用/删除相关字段
  status?: 'enabled' | 'disabled';
  disableDate?: string;
  deleteDate?: string;
}

interface ArtifactForm {
  name: string;
  displayName?: string;
  remark?: string;
  icon?: string;
  iconFit?: ImageFit | null;
  type: ArtifactType;
  source: [string, string];
  platform: ArtifactsPlatform;
  tag?: string[];
  sync?: boolean;
  cron?: string;
  syncInterval?: number;
  nextRunAt?: number;
  platformId?: string;
  syncPath?: string;
  upload?: boolean;
  includeUnsupportedProxy?: boolean;
  prettyYaml?: boolean;
  'age-public-key'?: string;
  updated?: number;
  url?: string;
}

type SyncPlatformType = 'gist' | 's3';

interface S3PlatformConfig {
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  pathStyle?: boolean;
  publicBaseUrl?: string;
}

interface SyncPlatform {
  id: string;
  label?: string;
  type: SyncPlatformType;
  gistToken?: string;
  syncPlatform?: 'github' | 'gitlab';
  gistRepository?: string;
  s3?: S3PlatformConfig;
  createdAt?: number;
  updatedAt?: number;
}

interface SyncPlatformStoreState {
  platforms: SyncPlatform[];
  fetched: boolean;
}
