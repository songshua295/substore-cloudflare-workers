// /download 直链通过浏览器直接导航打开（window.open / 复制链接 / iframe），
// 无法携带 Authorization 请求头；同源令牌登录模式下需要把管理员令牌
// 追加为 query 参数，否则 worker 网关返回 401「需要管理员令牌」。
const ADMIN_TOKEN_LS_KEY = 'adminToken';

export const appendAdminToken = (url: string): string => {
  if (!url) return url;
  const token = localStorage.getItem(ADMIN_TOKEN_LS_KEY);
  if (!token || url.includes('token=')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
};
