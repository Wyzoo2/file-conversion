import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  // 打包产物放在 /static，避免和 public/assets 下的图片目录同名冲突
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "static",
    target: "es2020"
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:5177",
      "/downloads": "http://127.0.0.1:5177",
      "/previews": "http://127.0.0.1:5177"
    }
  }
});
