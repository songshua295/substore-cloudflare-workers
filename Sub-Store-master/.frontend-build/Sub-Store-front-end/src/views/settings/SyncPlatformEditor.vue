<template>
  <div class="page-wrapper">
    <nut-form class="form" :model-value="form" ref="ruleForm">
      <nut-form-item
        :label="$t(`syncPage.platformEditor.label.label`)"
        prop="label"
      >
        <nut-input
          :border="false"
          input-align="right"
          class="nut-input-text"
          :placeholder="$t(`syncPage.platformEditor.label.placeholder`)"
          v-model.trim="form.label"
          type="text"
        />
      </nut-form-item>

      <nut-form-item
        :label="$t(`syncPage.platformEditor.id.label`)"
        prop="id"
        required
        :rules="[
          {
            required: true,
            message: $t(`syncPage.platformEditor.id.isRequired`),
          },
          {
            validator: platformIdValidator,
            message: $t(`syncPage.platformEditor.id.isValid`),
          },
          {
            validator: duplicateIdValidator,
            message: $t(`syncPage.platformEditor.id.isExist`),
          },
        ]"
      >
        <nut-input
          :border="false"
          input-align="right"
          class="nut-input-text"
          :placeholder="$t(`syncPage.platformEditor.id.placeholder`)"
          v-model.trim="form.id"
          @blur="customerBlurValidate('id')"
          type="text"
        />
      </nut-form-item>

      <nut-form-item
        :label="$t(`syncPage.platformEditor.type.label`)"
        prop="type"
        required
      >
        <nut-radiogroup
          direction="horizontal"
          v-model="form.type"
          class="platform-type-radio-group"
        >
          <nut-radio label="gist">
            {{ $t(`syncPage.platformEditor.type.gist`) }}
          </nut-radio>
          <nut-radio label="s3">
            {{ $t(`syncPage.platformEditor.type.s3`) }}
          </nut-radio>
        </nut-radiogroup>
      </nut-form-item>

      <template v-if="form.type === 'gist'">
        <nut-form-item
          :label="$t(`syncPage.platformEditor.gist.token.label`)"
          prop="gistToken"
          required
          :rules="[
            {
              required: true,
              message: $t(`syncPage.platformEditor.gist.token.isRequired`),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.platformEditor.gist.token.placeholder`)"
            v-model.trim="form.gistToken"
            type="password"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.gist.platform.label`)"
          prop="syncPlatform"
        >
          <nut-radiogroup
            direction="horizontal"
            v-model="form.syncPlatform"
            class="platform-type-radio-group"
          >
            <nut-radio label="github">GitHub</nut-radio>
            <nut-radio label="gitlab">GitLab</nut-radio>
          </nut-radiogroup>
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.gist.repository.label`)"
          prop="gistRepository"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="
              $t(`syncPage.platformEditor.gist.repository.placeholder`)
            "
            v-model.trim="form.gistRepository"
            type="text"
          />
        </nut-form-item>
      </template>

      <template v-else>
        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.endpoint.label`)"
          prop="s3.endpoint"
          required
          :rules="[
            {
              required: true,
              message: $t(`syncPage.platformEditor.s3.endpoint.isRequired`),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.platformEditor.s3.endpoint.placeholder`)"
            v-model.trim="form.s3.endpoint"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.region.label`)"
          prop="s3.region"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.platformEditor.s3.region.placeholder`)"
            v-model.trim="form.s3.region"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.bucket.label`)"
          prop="s3.bucket"
          required
          :rules="[
            {
              required: true,
              message: $t(`syncPage.platformEditor.s3.bucket.isRequired`),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="$t(`syncPage.platformEditor.s3.bucket.placeholder`)"
            v-model.trim="form.s3.bucket"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.accessKeyId.label`)"
          prop="s3.accessKeyId"
          required
          :rules="[
            {
              required: true,
              message: $t(`syncPage.platformEditor.s3.accessKeyId.isRequired`),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="
              $t(`syncPage.platformEditor.s3.accessKeyId.placeholder`)
            "
            v-model.trim="form.s3.accessKeyId"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.secretAccessKey.label`)"
          prop="s3.secretAccessKey"
          required
          :rules="[
            {
              required: true,
              message: $t(
                `syncPage.platformEditor.s3.secretAccessKey.isRequired`
              ),
            },
          ]"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="
              $t(`syncPage.platformEditor.s3.secretAccessKey.placeholder`)
            "
            v-model.trim="form.s3.secretAccessKey"
            type="password"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.publicBaseUrl.label`)"
          prop="s3.publicBaseUrl"
        >
          <nut-input
            :border="false"
            input-align="right"
            class="nut-input-text"
            :placeholder="
              $t(`syncPage.platformEditor.s3.publicBaseUrl.placeholder`)
            "
            v-model.trim="form.s3.publicBaseUrl"
            type="text"
          />
        </nut-form-item>

        <nut-form-item
          :label="$t(`syncPage.platformEditor.s3.pathStyle.label`)"
          prop="s3.pathStyle"
        >
          <div class="switch-wrapper">
            <nut-switch v-model="form.s3.pathStyle" />
          </div>
        </nut-form-item>
      </template>
    </nut-form>

    <div class="bottom-btn-wrapper">
      <nut-button
        v-if="isEditMode"
        class="delete-btn btn"
        type="danger"
        plain
        shape="square"
        @click="handleDelete"
      >
        <font-awesome-icon icon="fa-solid fa-trash-can" />
      </nut-button>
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
  </div>
</template>

<script lang="ts" setup>
import { useArtifactsStore } from "@/store/artifacts";
import { useGlobalStore } from "@/store/global";
import { usePlatformStore } from "@/store/platforms";
import { Dialog, Toast } from "@nutui/nutui";
import { storeToRefs } from "pinia";
import { computed, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const platformStore = usePlatformStore();
const artifactsStore = useArtifactsStore();
const globalStore = useGlobalStore();
const { bottomSafeArea } = storeToRefs(globalStore);
const bottomPadding = computed(() => `${bottomSafeArea.value}`);

const routePlatformId = computed(() => route.params.id as string);
const isEditMode = computed(() => routePlatformId.value !== "UNTITLED");
const isSubmitting = ref(false);
const ruleForm = ref<any>(null);

const PLATFORM_ID_PATTERN = /^[a-zA-Z0-9._\-\u4e00-\u9fa5]+$/;

const form = reactive<SyncPlatform>({
  id: "",
  label: "",
  type: "gist",
  gistToken: "",
  syncPlatform: "github",
  gistRepository: "",
  s3: {
    endpoint: "",
    region: "",
    bucket: "",
    accessKeyId: "",
    secretAccessKey: "",
    pathStyle: true,
    publicBaseUrl: "",
  },
});

const referencingCount = computed(() => {
  if (!isEditMode.value) return 0;
  return artifactsStore.artifacts.filter(
    item => item.platformId === routePlatformId.value
  ).length;
});

const loadPlatform = () => {
  if (!isEditMode.value) return;
  const platform = platformStore.platforms.find(
    item => item.id === routePlatformId.value
  );
  if (!platform) return;
  form.id = platform.id;
  form.label = platform.label || "";
  form.type = platform.type || "gist";
  form.gistToken = platform.gistToken || "";
  form.syncPlatform = platform.syncPlatform || "github";
  form.gistRepository = platform.gistRepository || "";
  form.s3 = {
    endpoint: platform.s3?.endpoint || "",
    region: platform.s3?.region || "",
    bucket: platform.s3?.bucket || "",
    accessKeyId: platform.s3?.accessKeyId || "",
    secretAccessKey: platform.s3?.secretAccessKey || "",
    pathStyle: platform.s3?.pathStyle !== false,
    publicBaseUrl: platform.s3?.publicBaseUrl || "",
  };
};

onMounted(async () => {
  if (platformStore.platforms.length === 0 && !platformStore.fetched) {
    await platformStore.fetchPlatforms();
  }
  loadPlatform();
});

const platformIdValidator = (value: string): Promise<boolean> => {
  const id = value ?? form.id;
  return new Promise(resolve => {
    if (id === "UNTITLED") {
      resolve(false);
      return;
    }
    resolve(PLATFORM_ID_PATTERN.test(id));
  });
};

const duplicateIdValidator = (value: string): Promise<boolean> => {
  const id = value ?? form.id;
  return new Promise(resolve => {
    const duplicate = platformStore.platforms.find(
      platform =>
        platform.id === id &&
        (!isEditMode.value || platform.id !== routePlatformId.value)
    );
    resolve(!duplicate);
  });
};

const customerBlurValidate = (prop: string) => {
  ruleForm.value?.validate(prop);
};

const submit = () => {
  if (isSubmitting.value) {
    Toast.warn("请勿重复点击...", { duration: 1000 });
    return;
  }
  ruleForm.value.validate().then(async ({ valid, errors }: any) => {
    isSubmitting.value = true;
    if (!valid) {
      isSubmitting.value = false;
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

    const data: SyncPlatform = {
      id: form.id,
      label: `${form.label || ""}`.trim(),
      type: form.type,
    };
    if (form.type === "gist") {
      data.gistToken = `${form.gistToken || ""}`.trim();
      data.syncPlatform = form.syncPlatform || "github";
      data.gistRepository = `${form.gistRepository || ""}`.trim();
    } else {
      data.s3 = {
        endpoint: `${form.s3.endpoint || ""}`.trim(),
        region: `${form.s3.region || ""}`.trim(),
        bucket: `${form.s3.bucket || ""}`.trim(),
        accessKeyId: `${form.s3.accessKeyId || ""}`.trim(),
        secretAccessKey: `${form.s3.secretAccessKey || ""}`.trim(),
        pathStyle: form.s3.pathStyle !== false,
        publicBaseUrl: `${form.s3.publicBaseUrl || ""}`.trim().replace(/\/+$/, ""),
      };
    }

    Toast.loading(t("syncPage.addArtForm.submitLoading"), {
      cover: true,
      id: "platform-submit-loading",
    });

    const success = isEditMode.value
      ? await platformStore.editPlatform(routePlatformId.value, data)
      : await platformStore.createPlatform(data);

    Toast.hide("platform-submit-loading");
    isSubmitting.value = false;
    if (success) {
      router.replace(`/settings/sync-platform/${encodeURIComponent(form.id)}`);
    }
  });
};

const handleDelete = () => {
  if (!isEditMode.value) return;
  const count = referencingCount.value;
  Dialog({
    title: t("syncPage.platformEditor.delete.title"),
    content:
      count > 0
        ? t("syncPage.platformEditor.delete.contentReferenced", { count })
        : t("syncPage.platformEditor.delete.content"),
    popClass: "auto-dialog",
    okText: t("specificWord.confirm"),
    cancelText: t("syncPage.preview.cancel"),
    closeOnClickOverlay: true,
    onOk: async () => {
      const success = await platformStore.deletePlatform(
        routePlatformId.value
      );
      if (success) {
        router.replace("/sync");
      }
    },
  });
};
</script>

<style lang="scss" scoped>
.page-wrapper {
  min-height: 100%;
  padding: 16px var(--safe-area-side) calc(v-bind("bottomPadding") + 63px);
  color: var(--second-text-color);

  :deep(.nut-input-text) {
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
  }

  :deep(.nut-form-item__label) {
    width: auto;
  }

  :deep(.platform-type-radio-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;

    .nut-radio {
      margin: 4px 0;
    }
  }
}

.switch-wrapper {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}

.bottom-btn-wrapper {
  position: fixed;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  bottom: 0;
  left: 0;
  width: 100%;
  padding: 8px var(--safe-area-side) calc(v-bind("bottomPadding") + 8px);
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

  .delete-btn {
    flex: 0 0 auto;
    width: 25%;
  }

  .submit-btn {
    width: 100%;
  }
}
</style>
