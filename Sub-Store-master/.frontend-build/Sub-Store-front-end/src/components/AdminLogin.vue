<template>
  <div v-if="showMask" class="admin-login-mask">
    <div class="admin-login-card">
      <h3>Sub-Store</h3>
      <p class="admin-login-tip">请输入管理员令牌登录</p>
      <input
        v-model="token"
        class="admin-login-input"
        type="password"
        autocomplete="current-password"
        placeholder="管理员令牌"
        @keyup.enter="login"
      />
      <button class="admin-login-btn" :disabled="loading" @click="login">
        {{ loading ? '验证中…' : '登录' }}
      </button>
      <p v-if="error" class="admin-login-err">{{ error }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import axios from 'axios';

const emit = defineEmits<{ (e: 'ok'): void }>();

const token = ref('');
const loading = ref(false);
const error = ref('');
// 本地已缓存令牌时先隐藏登录框，后台静默校验，
// 校验通过则全程不显示登录界面，避免每次打开页面的闪烁
const showMask = ref(!localStorage.getItem('adminToken'));

const probe = async (t?: string) => {
  const res = await axios.get('/api/utils/env', {
    timeout: 8000,
    headers: t ? { Authorization: `Bearer ${t}` } : {},
  });
  // 必须是真实的 Sub-Store API JSON 响应。静态托管/旧版 Worker 会把 /api
  // 回退到 SPA 的 index.html（200 HTML），不能视为"后端免登录"
  if (res?.data?.status !== 'success' || !res?.data?.data?.backend) {
    const err: any = new Error('invalid-backend-response');
    err.response = res;
    err.isInvalidBackendResponse = true;
    throw err;
  }
  return res;
};

// 校验通过后记录时间戳：缓存期内刷新页面直接放行，不发任何请求
const ADMIN_TOKEN_VALIDATED_KEY = 'adminTokenValidatedAt';
const ADMIN_TOKEN_CACHE_TTL = 24 * 60 * 60 * 1000;
const markValidated = () => {
  localStorage.setItem(ADMIN_TOKEN_VALIDATED_KEY, String(Date.now()));
};
const clearTokenCache = () => {
  localStorage.removeItem('adminToken');
  localStorage.removeItem(ADMIN_TOKEN_VALIDATED_KEY);
};

onMounted(async () => {
  const saved = localStorage.getItem('adminToken');
  const validatedAt = Number(localStorage.getItem(ADMIN_TOKEN_VALIDATED_KEY) || 0);
  if (saved && validatedAt && Date.now() - validatedAt < ADMIN_TOKEN_CACHE_TTL) {
    // 缓存期内：跳过校验直接放行
    emit('ok');
    return;
  }
  // 后端未配置管理员令牌时无需登录
  try {
    await probe();
    markValidated();
    emit('ok');
    return;
  } catch {
    // 需要登录
  }
  if (saved) {
    try {
      // 缓存的令牌仍然有效：后台静默校验，登录框全程不显示
      await probe(saved);
      markValidated();
      emit('ok');
      return;
    } catch {
      // 令牌已失效（如后端令牌被修改）：清除缓存并显示登录框
      clearTokenCache();
    }
  }
  showMask.value = true;
});

const login = async () => {
  const t = token.value.trim();
  if (!t) {
    error.value = '请输入管理员令牌';
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    await probe(t);
    localStorage.setItem('adminToken', t);
    markValidated();
    emit('ok');
  } catch (e: any) {
    error.value =
      e?.response?.status === 401
        ? '管理员令牌无效'
        : e?.isInvalidBackendResponse
          ? '后端未正确响应，/api 未路由到 Sub-Store 后端'
          : '无法连接后端，请稍后重试';
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
.admin-login-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--background-color, #f5f5f5);
}
.admin-login-card {
  width: 300px;
  padding: 28px 24px;
  border-radius: 12px;
  background: var(--primary-color, #fff);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.12);
  text-align: center;
}
.admin-login-card h3 {
  margin: 0 0 6px;
}
.admin-login-tip {
  margin: 0 0 16px;
  font-size: 13px;
  opacity: 0.6;
}
.admin-login-input {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  margin-bottom: 14px;
  border: 1px solid rgba(128, 128, 128, 0.4);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font-size: 14px;
  outline: none;
}
.admin-login-input:focus {
  border-color: #4f6ef7;
}
.admin-login-btn {
  width: 100%;
  padding: 10px 0;
  border: none;
  border-radius: 8px;
  background: #4f6ef7;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
}
.admin-login-btn:disabled {
  opacity: 0.6;
}
.admin-login-err {
  margin: 12px 0 0;
  font-size: 12px;
  color: #c62828;
}
</style>
