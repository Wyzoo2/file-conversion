import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

// 前后端分离：Vite 负责前端（含局域网访问），/api 代理到后端。
// 后端地址可用环境变量覆盖：$env:VITE_BACKEND="http://192.168.1.10:5177"
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backend = env.VITE_BACKEND || "http://127.0.0.1:5177";

  // changeOrigin 必须保持 false：后端按 Origin/Host 是否一致判定同源，
  // 改写 Host 会让经代理的请求看起来像跨站而收到 403。
  const proxy = {
    "/api": { target: backend, changeOrigin: false },
    "/downloads": { target: backend, changeOrigin: false },
    "/previews": { target: backend, changeOrigin: false }
  };

  return {
    plugins: [vue()],
    build: {
      outDir: "dist",
      emptyOutDir: true,
      assetsDir: "static",
      target: "es2020"
    },
    // host: true 等价于 0.0.0.0，启动时会同时打印 Local 与 Network 地址。
    server: { host: true, port: 5173, strictPort: false, proxy },
    preview: { host: true, port: 4173, strictPort: false, proxy }
  };
});
