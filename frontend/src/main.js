import { createApp } from "vue";
import {
  ElAlert, ElButton, ElConfigProvider, ElDialog, ElInput, ElLoading,
  ElPagination, ElTable, ElTableColumn, ElTag, ElTooltip
} from "element-plus";
import "element-plus/dist/index.css";
import App from "./App.vue";
import { initClientConfig } from "./lib/api.js";
import { reveal } from "./directives/reveal.js";
import "./styles.css";
import "./styles-library.css";

// 先解析 ?api=（后端地址）与 ?token=（访问令牌），再挂载；否则首屏请求会走错地址或被 401。
initClientConfig();

const app = createApp(App);
// 只注册用到的组件，避免把整个 Element Plus 打进包里
for (const component of [
  ElAlert, ElButton, ElConfigProvider, ElDialog, ElInput,
  ElPagination, ElTable, ElTableColumn, ElTag, ElTooltip
]) {
  app.use(component);
}
// v-loading 是指令，必须单独注册（按需引入组件时不会自动带上）
app.use(ElLoading);
app.directive("reveal", reveal).mount("#app");