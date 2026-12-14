<template>
  <div class="page-wrapper">
    <div
      v-if="editorTabsEnabled"
      class="editor-section-tabs"
      :style="{ top: navBarHeight }"
    >
      <div class="editor-section-tab-list" role="tablist">
        <button
          v-for="tab in SYNC_EDITOR_TABS"
          :key="tab"
          type="button"
          class="editor-section-tab"
          :class="{ current: activeEditorTab === tab }"
          role="tab"
          :aria-selected="activeEditorTab === tab"
          @click="activeEditorTab = tab"
        >
          {{ $t(`editorPage.subConfig.editorTabs.${tab}`) }}
        </button>
      </div>
      <EditorGroupingTips />
    </div>
    <div class="form-block-wrapper">
      <div
        v-if="appearanceSetting.isShowIcon && (!editorTabsEnabled || activeEditorTab === 'display')"
        class="sticky-title-icon-container"
      >
        <nut-image
          :class="{ 'sub-item-customer-icon': !form.isIconColor }"
          :src="syncIcon"
          :fit="formIconFit"
          show-loading
          @click="showIconPopup"
        />
      </div>
      <nut-form class="form" :model-value="form" ref="ruleForm">
        <div v-show="!editorTabsEnabled || activeEditorTab === 'display'" class="editor-tab-content">
        <nut-form-item
          :label="$t(`syncPage.addArtForm.name.label`)"
          prop="name"
          required
          :rules="[
            {
              required: true,
              message: $t(`syncPage.addArtForm.name.isRequired`),
            },
            {
              validator: nameValidator,
              message: $t(`syncPage.addArtForm.name.isValid`),
            },
            {
              validator: duplicateNameValidator,
              message: $t(`syncPage.addArtForm.name.isExist`),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.addArtForm.name.placeholder`)"
            v-model.trim="form.name"
            @blur="customerBlurValidate('name')"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.addArtForm.platformId.label`)"
          prop="platformId"
          v-if="platformIdOptions.length > 0"
        >
          <nut-radiogroup
            direction="horizontal"
            v-model="form.platformId"
            class="artifact-radio-group platform-id-radio-group"
          >
            <nut-radio label="">
              {{ $t(`syncPage.addArtForm.platformId.default`) }}
            </nut-radio>
            <nut-radio v-for="platform in platformIdOptions" :key="platform.id" :label="platform.id">
              {{ platform.label }}
            </nut-radio>
          </nut-radiogroup>
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.addArtForm.syncPath.label`)"
          prop="syncPath"
          v-if="selectedPlatformType === 's3'"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.addArtForm.syncPath.placeholder`)"
            v-model.trim="form.syncPath"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.addArtForm.displayName.label`)"
          prop="displayName"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.addArtForm.displayName.placeholder`)"
            v-model.trim="form.displayName"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`editorPage.subConfig.basic.remark.label`)"
          prop="remark"
        >
          <nut-textarea
            class="nut-input-text"
            :border="false"
            v-model="form.remark"
            :placeholder="$t(`editorPage.subConfig.basic.remark.placeholder`)"
            input-align="right"
            rows="1"
            :autosize="{ maxHeight: 140 }"
            max-length="100"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`editorPage.subConfig.basic.tag.label`)"
          prop="tag"
        >
          <nut-input
            class="nut-input-text"
            v-model.trim="form.tag"
            :border="false"
            :placeholder="$t(`editorPage.subConfig.basic.tag.placeholder`)"
            type="text"
            input-align="right"
            right-icon="rect-right"
            @click-right-icon="showTagPopup"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`editorPage.subConfig.basic.icon.label`)"
          prop="icon"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`editorPage.subConfig.basic.icon.placeholder`)"
            v-model.trim="form.icon"
            type="text"
            left-icon="shop"
            @click-left-icon="showIconPopup"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`editorPage.subConfig.basic.isIconColor.label`)"
          prop="isIconColor"
          class="ignore-failed-wrapper"
        >
          <div class="switch-wrapper">
            <nut-switch v-model="form.isIconColor" />
          </div>
        </nut-form-item>
        <ImageFitPicker v-model="form.iconFit" :fallback-value="appearanceSetting.iconFit" />
        <!-- 到期自动停用/删除设置 -->
        <ExpirySettings v-model="expiryModel" />
        </div>
        <div v-show="!editorTabsEnabled || activeEditorTab === 'content'" class="editor-tab-content">

        <nut-form-item
          :label="$t(`syncPage.addArtForm.source.label`)"
          required
          prop="source"
          :rules="[
            {
              required: true,
              message: $t(`syncPage.addArtForm.source.isRequired`),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text source-input"
            :placeholder="$t(`syncPage.addArtForm.source.placeholder`)"
            v-model="sourceInput"
            readonly
            right-icon="rect-right"
            @click="sourceSelectorIsVisible = true"
            @click-right-icon="sourceSelectorIsVisible = true"
            type="text"
          />
        </nut-form-item>

        <nut-form-item prop="age-public-key">
          <template #label>
            <div class="form-label-with-tips" @click="ageOutputTips">
              <p>{{ $t("ageKey.publicKey.label") }}</p>
              <nut-icon name="tips"></nut-icon>
            </div>
          </template>
          <div class="age-key-field">
            <nut-input
              :border="false"
              input-align="right"
              class="nut-input-text"
              :placeholder="$t('ageKey.publicKey.placeholder')"
              v-model.trim="form['age-public-key']"
              type="text"
            />
            <AgeKeyHelper v-model="form['age-public-key']" />
          </div>
        </nut-form-item>

        <nut-form-item class="upload-wrapper">
          <template #label>
            <div class="label" @click="uploadTips">
              <p>{{ $t(`syncPage.addArtForm.upload.label`) }}</p>
              <nut-icon name="tips"></nut-icon>
            </div>
          </template>
          <div class="switch-wrapper">
            <nut-switch v-model="form.upload" />
          </div>
        </nut-form-item>

        <template
          v-if="
            sourceInput &&
            ['subscription', 'collection'].includes(form.type)
          "
        >
          <nut-form-item class="include-unsupported-proxy-wrapper">
            <template #label>
              <div class="label" @click="includeUnsupportedProxyTips">
                <p>{{ $t(`syncPage.addArtForm.includeUnsupportedProxy.label`) }}</p>
                <nut-icon name="tips"></nut-icon>
              </div>
            </template>
            <div class="switch-wrapper">
              <nut-switch v-model="form.includeUnsupportedProxy" />
            </div>
          </nut-form-item>

          <nut-form-item :label="$t(`syncPage.addArtForm.prettyYaml.label`)">
            <div class="switch-wrapper">
              <nut-switch v-model="form.prettyYaml" />
            </div>
          </nut-form-item>

          <nut-form-item :label="$t(`syncPage.addArtForm.platform.label`)">
            <nut-radiogroup
              direction="horizontal"
              v-model="form.platform"
              class="artifact-radio-group"
            >
              <nut-radio label="Stash">Stash</nut-radio>
              <nut-radio label="Egern">Egern</nut-radio>
              <nut-radio label="ClashMeta">mihomo</nut-radio>
              <nut-radio label="Surfboard">Surfboard</nut-radio>
              <nut-radio label="Surge">Surge</nut-radio>
              <nut-radio label="SurgeMac">
                Surge Mac
                <a
                  href="https://github.com/sub-store-org/Sub-Store/wiki/%E9%93%BE%E6%8E%A5%E5%8F%82%E6%95%B0%E8%AF%B4%E6%98%8E"
                  target="_blank"
                >
                  ⓘ
                </a>
              </nut-radio>
              <nut-radio label="Loon">Loon</nut-radio>
              <nut-radio label="ShadowRocket">Shadowrocket</nut-radio>
              <nut-radio label="QX">
                Quantumult X
                <span name="tips" @click="qxTips">&nbsp;ⓘ</span>
              </nut-radio>
              <nut-radio label="sing-box">sing-box</nut-radio>
              <nut-radio label="V2Ray">V2Ray</nut-radio>
              <nut-radio label="URI">URI</nut-radio>
              <nut-radio label="JSON">JSON</nut-radio>
              <nut-radio label="Clash">Clash(Deprecated)</nut-radio>
            </nut-radiogroup>
          </nut-form-item>
        </template>

        <nut-form-item class="schedule-wrapper" prop="cron">
          <template #label>
            <div class="form-label-with-tips" @click="scheduleTips">
              <p>{{ $t(`syncPage.addArtForm.schedule.label`) }}</p>
              <nut-icon name="tips"></nut-icon>
            </div>
          </template>
          <div class="schedule-control">
            <nut-radiogroup
              direction="horizontal"
              v-model="scheduleMode"
              class="schedule-mode-radio-group"
            >
              <nut-radio label="none">
                {{ $t(`syncPage.addArtForm.schedule.mode.none`) }}
              </nut-radio>
              <nut-radio label="interval">
                {{ $t(`syncPage.addArtForm.schedule.mode.interval`) }}
              </nut-radio>
              <nut-radio label="cron">
                {{ $t(`syncPage.addArtForm.schedule.mode.cron`) }}
              </nut-radio>
            </nut-radiogroup>

            <div v-if="scheduleMode === 'interval'" class="schedule-interval-row">
              <nut-input
                :border="false"
                input-align="right"
                class="nut-input-text schedule-interval-input"
                v-model.trim="intervalValue"
                :placeholder="$t(`syncPage.addArtForm.schedule.interval.placeholder`)"
                type="number"
              />
              <nut-radiogroup
                direction="horizontal"
                v-model="intervalUnit"
                class="schedule-unit-radio-group"
              >
                <nut-radio label="day">
                  {{ $t(`syncPage.addArtForm.schedule.interval.unit.day`) }}
                </nut-radio>
                <nut-radio label="hour">
                  {{ $t(`syncPage.addArtForm.schedule.interval.unit.hour`) }}
                </nut-radio>
                <nut-radio label="minute">
                  {{ $t(`syncPage.addArtForm.schedule.interval.unit.minute`) }}
                </nut-radio>
              </nut-radiogroup>
            </div>

            <nut-input
              v-if="scheduleMode === 'cron'"
              :border="false"
              input-align="right"
              class="nut-input-text"
              :placeholder="$t(`syncPage.addArtForm.cron.placeholder`)"
              v-model.trim="form.cron"
              type="text"
            />
          </div>
        </nut-form-item>
        </div>
      </nut-form>
    </div>

    <div class="bottom-btn-wrapper">
      <nut-button
        @click="submit"
        class="submit-btn btn"
        type="primary"
        shape="square"
      >
        <font-awesome-icon icon="fa-solid fa-floppy-disk" />
        {{ $t("editorPage.subConfig.btn.save") }}
      </nut-button>
    </div>

    <Teleport to="#ztop">
      <nut-cascader
        :title="$t('syncPage.selectSource.title')"
        v-model:visible="sourceSelectorIsVisible"
        v-model="sourceModel"
        @change="sourceChange"
        :options="sourceOptions"
      ></nut-cascader>
    </Teleport>

    <tag-popup
      v-model:visible="tagPopupVisible"
      :currentTag="currentTag"
      @setTag="setTagValue"
      type="artifact"
    />
    <icon-popup
      v-model:visible="iconPopupVisible"
      @setIcon="setIcon"
    />
  </div>
</template>

<script lang="ts" setup>
import TagPopup from "@/components/TagPopup.vue";
import AgeKeyHelper from "@/components/AgeKeyHelper.vue";
import EditorGroupingTips from "@/components/EditorGroupingTips.vue";
import ImageFitPicker from "@/components/ImageFitPicker.vue";
import ExpirySettings from "@/components/ExpirySettings.vue";
import IconPopup from "@/views/icon/IconPopup.vue";
import { useAppNotifyStore } from "@/store/appNotify";
import { useArtifactsStore } from "@/store/artifacts";
import { useGlobalStore } from "@/store/global";
import { usePlatformStore } from "@/store/platforms";
import { useSettingsStore } from "@/store/settings";
import { useSubsStore } from "@/store/subs";
import { useSystemStore } from "@/store/system";
import { resolveArtifactIcon } from "@/utils/artifactIcon";
import {
  getEditorActiveTab,
  setEditorActiveTab,
} from "@/utils/editorTabState";
import { getEditorTabForValidationErrors } from "@/utils/editorTabValidation";
import { createGithubProxyUrlRewriter } from "@/utils/githubProxy";
import { normalizeOptionalImageFit, resolveImageFit } from "@/utils/iconFit";
import { Dialog, Toast } from "@nutui/nutui";
import { storeToRefs } from "pinia";
import { computed, reactive, ref, toRaw, watch, watchEffect, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const SYNC_EDITOR_TAB_STORAGE_KEY = "sync-editor-active-tab";
const SYNC_EDITOR_TABS = ["display", "content"] as const;
type SyncEditorTab = (typeof SYNC_EDITOR_TABS)[number];
const SYNC_EDITOR_PROP_TO_TAB: Partial<Record<string, SyncEditorTab>> = {
  name: "display",
  platformId: "display",
  syncPath: "display",
  displayName: "display",
  remark: "display",
  tag: "display",
  icon: "display",
  isIconColor: "display",
  iconFit: "display",
  source: "content",
  "age-public-key": "content",
  cron: "content",
};
const configName = route.params.id as string;

const artifactsStore = useArtifactsStore();
const platformStore = usePlatformStore();
const subsStore = useSubsStore();
const globalStore = useGlobalStore();
const systemStore = useSystemStore();
const settingsStore = useSettingsStore();
const { showNotify } = useAppNotifyStore();
const { bottomSafeArea } = storeToRefs(globalStore);
const { navBarHeight } = storeToRefs(systemStore);
const { appearanceSetting, githubProxy, githubProxyRegex } = storeToRefs(settingsStore);

const padding = bottomSafeArea.value + "px";
const routeConfigName = computed(() => route.params.id as string);
const isEditMode = computed(() => routeConfigName.value !== "UNTITLED");
const editorGroupingMode = computed<EditorGroupingMode>(() => appearanceSetting.value.editorGroupingMode || "edit-only");
const editorTabsEnabled = computed(() => {
  if (editorGroupingMode.value === "disabled") return false;
  if (editorGroupingMode.value === "always") return true;
  return isEditMode.value;
});
const getSyncEditorActiveTab = (path: string) => {
  if (!isEditMode.value) {
    return "display";
  }

  return getEditorActiveTab(
    SYNC_EDITOR_TAB_STORAGE_KEY,
    path,
    SYNC_EDITOR_TABS,
    "display",
  );
};
const activeEditorTab = ref(getSyncEditorActiveTab(route.path));
watch(
  [() => route.path, isEditMode],
  ([path]) => {
    activeEditorTab.value = getSyncEditorActiveTab(path);
  },
  { immediate: true },
);
watch(activeEditorTab, (tab) => {
  if (!isEditMode.value) return;

  setEditorActiveTab(SYNC_EDITOR_TAB_STORAGE_KEY, route.path, tab);
});
const setActiveSyncEditorTab = (tab: SyncEditorTab) => {
  if (!editorTabsEnabled.value) return;

  activeEditorTab.value = tab;
};
const focusValidationErrorTab = (errors: unknown) => {
  const tab = getEditorTabForValidationErrors(errors, SYNC_EDITOR_PROP_TO_TAB);
  if (tab) {
    setActiveSyncEditorTab(tab);
  }
};
const isInit = ref(false);
const fetchReady = ref(!isEditMode.value);
const isSubmitting = ref(false);
const ruleForm = ref<any>(null);
const sourceSelectorIsVisible = ref(false);
const sourceInput = ref("");
const sourceModel = ref<string[]>([]);
const tagPopupVisible = ref(false);
const iconPopupVisible = ref(false);

const scheduleMode = ref<"none" | "interval" | "cron">("none");
const intervalValue = ref("");
const intervalUnit = ref<"day" | "hour" | "minute">("day");
const INTERVAL_UNIT_MINUTES: Record<"day" | "hour" | "minute", number> = {
  day: 1440,
  hour: 60,
  minute: 1,
};

const platformIdOptions = computed(() =>
  platformStore.platforms.map(platform => ({
    id: platform.id,
    label: platform.label || platform.id,
  }))
);
const selectedPlatformType = computed(() => {
  const platform = platformStore.platforms.find(
    item => item.id === form.platformId
  );
  return platform?.type ?? "";
});

const githubUrlRewriter = computed(() => {
  return createGithubProxyUrlRewriter(githubProxy.value, githubProxyRegex.value);
});
const rewriteGithubUrl = (url?: string | null) => {
  return githubUrlRewriter.value(url);
};

const form = reactive<any>({
  name: "",
  displayName: "",
  remark: "",
  tag: "",
  icon: "",
  isIconColor: true,
  iconFit: undefined,
  // 到期自动停用/删除：新建默认启用状态
  status: "enabled",
  disableDate: null,
  deleteDate: null,
  source: "",
  type: "file",
  platform: "Stash",
  sync: false,
  cron: "",
  platformId: "",
  syncPath: "",
  upload: true,
  includeUnsupportedProxy: false,
  prettyYaml: false,
});

// 到期设置双向绑定（映射表单平铺字段 status/disableDate/deleteDate）
const expiryModel = computed({
  get: () => ({
    status: form.status,
    disableDate: form.disableDate,
    deleteDate: form.deleteDate,
  }),
  set: (value: { status?: string; disableDate?: string | null; deleteDate?: string | null }) => {
    form.status = value.status ?? "enabled";
    form.disableDate = value.disableDate ?? null;
    form.deleteDate = value.deleteDate ?? null;
  },
});

const syncIcon = computed(() => {
  const icon = resolveArtifactIcon({
    artifact: form,
    isDefaultIcon: appearanceSetting.value.isDefaultIcon,
  });

  return rewriteGithubUrl(icon) || icon;
});
const formIconFit = computed(() => resolveImageFit(form.iconFit, appearanceSetting.value.iconFit));

const sourceOptions = computed(() => {
  const subsNameList = subsStore.subs.map(sub => ({
    name: sub.name,
    displayName: sub.displayName || sub["display-name"] || sub.name,
  }));
  const collectionNameList = subsStore.collections.map(collection => ({
    name: collection.name,
    displayName:
      collection.displayName || collection["display-name"] || collection.name,
  }));
  const filesNameList = subsStore.files.map(file => ({
    name: file.name,
    displayName: file.displayName || file["display-name"] || file.name,
  }));

  const options: any[] = [];
  if (subsNameList.length > 0) {
    options.push({
      value: "subscription",
      text: t("specificWord.singleSub"),
      children: subsNameList.map(item => ({
        value: item.name,
        text: item.displayName,
      })),
    });
  }

  if (collectionNameList.length > 0) {
    options.push({
      value: "collection",
      text: t("specificWord.collectionSub"),
      children: collectionNameList.map(item => ({
        value: item.name,
        text: item.displayName,
      })),
    });
  }

  if (filesNameList.length > 0) {
    options.push({
      value: "file",
      text: t("specificWord.file"),
      children: filesNameList.map(item => ({
        value: item.name,
        text: item.displayName,
      })),
    });
  }

  return options;
});

const displayType = computed(() => {
  return (
    sourceOptions.value.find(item => item.value === form.type)?.text ??
    t("specificWord.unknown")
  );
});

const displaySourceName = computed(() => {
  const typeObj = sourceOptions.value.find(item => item.value === form.type);
  return (
    typeObj?.children?.find(item => item.value === form.source)?.text ??
    (form.source
      ? `${form.source}(🚫)`
      : t("specificWord.unknownSource"))
  );
});

const updateSourceInput = () => {
  if (!form.type || !form.source) {
    sourceInput.value = "";
    return;
  }
  sourceInput.value = `${displayType.value} - ${displaySourceName.value}`;
};

const sourceChange = (value: string[]) => {
  form.type = value[0];
  form.source = value[1];
  updateSourceInput();
};

const currentTag = computed(() => form.tag || "");
const showTagPopup = () => {
  tagPopupVisible.value = true;
};
const setTagValue = (tag: string) => {
  form.tag = tag;
};

watchEffect(() => {
  if (isInit.value) return;

  if (!isEditMode.value) {
    isInit.value = true;
    return;
  }

  const artifact = artifactsStore.artifacts.find(item => item.name === configName);
  if (!artifact) {
    if (!fetchReady.value) return;
    router.replace("/sync");
    return;
  }

  const sourceData = JSON.parse(JSON.stringify(toRaw(artifact)));
  form.name = sourceData.name;
  form.displayName = sourceData.displayName || sourceData["display-name"] || "";
  form.remark = sourceData.remark || "";
  form.tag = Array.isArray(sourceData.tag) ? sourceData.tag.join(", ") : sourceData.tag || "";
  form.icon = sourceData.icon || "";
  form.isIconColor = sourceData.isIconColor !== false;
  form.iconFit = normalizeOptionalImageFit(sourceData.iconFit);
  form.source = sourceData.source;
  form.type = sourceData.type;
  form["age-public-key"] = sourceData["age-public-key"] || "";
  form.platform = sourceData.platform || "Stash";
  form.sync = sourceData.sync ?? false;
  form.cron = sourceData.cron || "";
  form.platformId = sourceData.platformId || "";
  form.syncPath = sourceData.syncPath || "";
  if (Number(sourceData.syncInterval) > 0) {
    const minutes = Number(sourceData.syncInterval);
    scheduleMode.value = "interval";
    if (minutes % 1440 === 0) {
      intervalValue.value = String(minutes / 1440);
      intervalUnit.value = "day";
    } else if (minutes % 60 === 0) {
      intervalValue.value = String(minutes / 60);
      intervalUnit.value = "hour";
    } else {
      intervalValue.value = String(minutes);
      intervalUnit.value = "minute";
    }
  } else if (form.cron) {
    scheduleMode.value = "cron";
  } else {
    scheduleMode.value = "none";
  }
  form.upload = sourceData.upload !== false;
  form.includeUnsupportedProxy = sourceData.includeUnsupportedProxy ?? false;
  form.prettyYaml = sourceData.prettyYaml ?? false;
  // 回填到期自动停用/删除字段（缺省视为启用）
  form.status = sourceData.status ?? "enabled";
  form.disableDate = sourceData.disableDate ?? null;
  form.deleteDate = sourceData.deleteDate ?? null;
  form.updated = sourceData.updated;
  form.url = sourceData.url;
  sourceModel.value = [form.type, form.source];
  updateSourceInput();
  isInit.value = true;
});

watch(
  [sourceOptions, () => form.type, () => form.source],
  () => {
    updateSourceInput();
  },
  { deep: true }
);

onMounted(async () => {
  if (isEditMode.value && artifactsStore.artifacts.length === 0) {
    await artifactsStore.fetchArtifactsData();
  }
  fetchReady.value = true;
});

const showIconPopup = () => {
  iconPopupVisible.value = true;
};

const setIcon = (icon: any) => {
  form.icon = icon.url;
};

const includeUnsupportedProxyTips = () => {
  window.open(
    "https://github.com/sub-store-org/Sub-Store/wiki/%E9%93%BE%E6%8E%A5%E5%8F%82%E6%95%B0%E8%AF%B4%E6%98%8E"
  );
};

const uploadTips = () => {
  Dialog({
    title: t("syncPage.addArtForm.upload.tips.title"),
    content: t("syncPage.addArtForm.upload.tips.content"),
    popClass: "auto-dialog",
    noCancelBtn: true,
    okText: t("specificWord.confirm"),
    closeOnClickOverlay: true,
  });
};

const scheduleTips = () => {
  Dialog({
    title: t("syncPage.addArtForm.schedule.tips.title"),
    content: t("syncPage.addArtForm.schedule.tips.content"),
    popClass: "auto-dialog",
    noCancelBtn: true,
    okText: t("specificWord.confirm"),
    closeOnClickOverlay: true,
  });
};

const ageOutputTips = () => {
  Dialog({
    title: t("ageKey.publicKey.tips.title"),
    content: t("ageKey.publicKey.tips.content"),
    popClass: "auto-dialog",
    textAlign: "left",
    noCancelBtn: true,
    okText: t("specificWord.confirm"),
    closeOnClickOverlay: true,
  });
};

const qxTips = () => {
  Toast.warn(
    "由于 QX 资源解析器对 QX 格式的输入支持不完善, 请勿对 Sub-Store 链接启用资源解析器. 如果一定要用资源解析器, 请手动选择 V2Ray 输出, 将形如 ?target=V2Ray 的链接填入 QX",
    {
      duration: 5000,
    }
  );
};

const nameValidator = (value: string): Promise<boolean> => {
  const name = value ?? form.name;
  return new Promise(resolve => {
    if (name === "UNTITLED") {
      resolve(false);
      return;
    }
    resolve(/^[a-zA-Z\d._-]*$/.test(name));
  });
};

const duplicateNameValidator = (value: string): Promise<boolean> => {
  const name = value ?? form.name;
  return new Promise(resolve => {
    const duplicate = artifactsStore.artifacts.find(
      artifact =>
        artifact.name === name &&
        (!isEditMode.value || artifact.name !== configName)
    );
    resolve(!duplicate);
  });
};

const customerBlurValidate = (prop: string) => {
  ruleForm.value.validate(prop);
};

const submit = () => {
  if (isSubmitting.value) {
    showNotify({
      type: "success",
      title: "请勿重复点击...",
    });
    return;
  }

  // 防止远端数据未加载（或加载失败）时用空表单覆盖已有任务
  if (
    isEditMode.value &&
    !artifactsStore.artifacts.some(item => item.name === configName)
  ) {
    showNotify({
      type: "danger",
      title: t("syncPage.addArtForm.loadFailed"),
    });
    return;
  }

  ruleForm.value.validate().then(async ({ valid, errors }: any) => {
    isSubmitting.value = true;
    if (!valid) {
      isSubmitting.value = false;
      focusValidationErrorTab(errors);
      Dialog({
        title: t(`syncPage.addArtForm.pop.errorTitle`),
        content: errors[0].message,
        popClass: "auto-dialog",
        noCancelBtn: true,
        okText: t(`syncPage.addArtForm.pop.errorBtn`),
        closeOnClickOverlay: true,
      });
      return;
    }

    const data: any = JSON.parse(JSON.stringify(toRaw(form)));
    const iconFit = normalizeOptionalImageFit(form.iconFit);
    if (iconFit) {
      data.iconFit = iconFit;
    } else if (isEditMode.value) {
      data.iconFit = null;
    } else {
      delete data.iconFit;
    }
    const agePublicKey = `${data["age-public-key"] || ""}`.trim();
    if (agePublicKey) {
      data["age-public-key"] = agePublicKey;
    } else if (isEditMode.value) {
      data["age-public-key"] = null;
    } else {
      delete data["age-public-key"];
    }
    data.tag = [
      ...new Set(
        (form.tag || "")
          .split(",")
          .map((item: string) => item.trim())
          .filter((item: string) => item.length)
      ),
    ];
    data["display-name"] = data.displayName;
    data.cron = `${data.cron || ""}`.trim();
    // 到期自动停用/删除：状态始终提交；日期为空时新建不提交、编辑置空
    data.status = data.status || "enabled";
    if (data.disableDate) {
      data.disableDate = data.disableDate;
    } else if (isEditMode.value) {
      data.disableDate = null;
    } else {
      delete data.disableDate;
    }
    if (data.deleteDate) {
      data.deleteDate = data.deleteDate;
    } else if (isEditMode.value) {
      data.deleteDate = null;
    } else {
      delete data.deleteDate;
    }

    // 定时同步：间隔 / Cron / 关闭
    let scheduleValid = true;
    if (scheduleMode.value === "interval") {
      const value = Number(intervalValue.value);
      if (!Number.isFinite(value) || value <= 0) {
        scheduleValid = false;
        Toast.fail(t("syncPage.addArtForm.schedule.interval.invalid"), {
          duration: 2000,
        });
      } else {
        data.syncInterval = value * INTERVAL_UNIT_MINUTES[intervalUnit.value];
        data.cron = "";
        data.nextRunAt = null;
      }
    } else if (scheduleMode.value === "cron") {
      if (!data.cron) {
        scheduleValid = false;
        Toast.fail(t("syncPage.addArtForm.schedule.cronRequired"), {
          duration: 2000,
        });
      } else {
        data.syncInterval = null;
        data.nextRunAt = null;
      }
    } else {
      data.cron = "";
      data.syncInterval = null;
      data.nextRunAt = null;
    }
    if (!scheduleValid) {
      isSubmitting.value = false;
      return;
    }
    if (!isEditMode.value) {
      delete data.syncInterval;
      delete data.nextRunAt;
    }

    Toast.loading(t("syncPage.addArtForm.submitLoading"), {
      cover: true,
      id: "artifact-submit-loading",
    });

    const isSuccess = isEditMode.value
      ? await artifactsStore.editArtifact(configName, data)
      : await artifactsStore.createArtifact(data);

    Toast.hide("artifact-submit-loading");
    isSubmitting.value = false;
    if (isSuccess) {
      router.replace("/sync");
    }
  });
};
</script>

<style lang="scss" scoped>
.page-wrapper {
  padding: 0 var(--safe-area-side) calc(v-bind("padding") + 63px)
    var(--safe-area-side);

  :deep(.nut-cell-group__warp) {
    border-radius: var(--item-card-radios);
  }

  :deep(.nut-icon-shop:before) {
    cursor: pointer;
  }
}

.form-block-wrapper {
  position: relative;

  .sticky-title-icon-container {
    display: flex;
    justify-content: center;

    .nut-image {
      cursor: pointer;
      width: 70px;
      height: 70px;
      border-radius: 10px;
      overflow: hidden;
      background: transparent;
      padding: 10px;

      :deep(img) {
        width: 100%;
        height: 100%;
        border-radius: 12px;
      }
    }

    .sub-item-customer-icon {
      :deep(img) {
        & {
          opacity: 0.8;
          filter: brightness(var(--img-brightness));
        }
      }
    }
  }

  :deep(.nut-form-item__label) {
    width: auto;
  }

  .source-input {
    :deep(.input-text) {
      cursor: pointer;
    }
  }

  :deep(.nut-input-text) {
    .nut-input-inner {

      .nut-input-right-icon {
        margin-left: 10px;
      }
    }
  }

  // 编辑框加边框/圆角/底色，明确可点击区域
  :deep(.nut-input-text:not(.source-input)),
  :deep(.nut-textarea.nut-input-text) {
    background: var(--card-color);
    border: 1px solid var(--divider-color);
    border-radius: 10px;
    padding: 2px 10px;
    transition:
      border-color 0.2s ease,
      background-color 0.2s ease;

    &:focus-within {
      border-color: var(--primary-color);
    }

    &.nut-input-disabled {
      opacity: 0.6;
    }
  }

  .schedule-wrapper {
    .schedule-control {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 12px;

      .schedule-mode-radio-group,
      .schedule-unit-radio-group {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 16px;

        .nut-radio {
          margin: 4px 0;
        }
      }

      .schedule-interval-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;

        .schedule-interval-input {
          width: 120px;
          flex-shrink: 0;
        }
      }
    }
  }

  :deep(.platform-id-radio-group) {
    grid-template-columns: 1fr;

    .nut-radio {
      margin: 8px 0 0 0;
    }
  }

  .form-label-with-tips {
    color: var(--comment-text-color);
    display: inline-flex;
    align-items: center;
    gap: 6px;

    p {
      margin: 0;
      text-align: left;
    }

    :deep(.nut-icon) {
      flex-shrink: 0;
    }

    :deep(.nut-icon-tips) {
      display: inline-flex;
      width: 20px;
      height: 20px;
      flex: 0 0 auto;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      line-height: 20px;
    }
  }

  .include-unsupported-proxy-wrapper,
  .upload-wrapper {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    font-size: 14px;

    :deep(.nut-form-item__label) {
      width: auto;
    }

    .label {
      color: var(--comment-text-color);
      display: inline-flex;
      align-items: center;
      gap: 6px;

      p {
        margin: 0;
        text-align: left;
      }

      :deep(.nut-icon) {
        flex-shrink: 0;
      }

      :deep(.nut-icon-tips) {
        display: inline-flex;
        width: 20px;
        height: 20px;
        flex: 0 0 auto;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        line-height: 20px;
      }
    }
  }

  :deep(.artifact-radio-group) {
    display: grid;
    grid-template-columns: 1fr 1fr;

    .nut-radio {
      margin: 20px 0 0 0;
    }
  }
}

.switch-wrapper {
  display: flex;
  justify-content: flex-end;
}

.age-key-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  width: 100%;
}

.bottom-btn-wrapper {
  position: fixed;
  display: flex;
  justify-content: flex-end;
  bottom: 0;
  left: 0;
  width: 100%;
  padding: 8px var(--safe-area-side) calc(v-bind("padding") + 8px)
    var(--safe-area-side);
  z-index: 20;
  background: var(--background-color);
  border-top: 1px solid var(--divider-color);
  @include centered-fixed-container;

  .btn {
    border-radius: 8px;
    padding: 4px 12px;
    font-size: 14px;
    display: flex;
    justify-content: center;
    align-items: center;

    svg {
      margin-right: 4px;
    }
  }

  .submit-btn {
    width: 100%;
  }
}
</style>
