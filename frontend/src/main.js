import { createApp } from "vue";
import App from "./App.vue";
import { initClientConfig } from "./lib/api.js";
import { reveal } from "./directives/reveal.js";
import "./styles.css";

// 先解析 ?api=（后端地址）与 ?token=（访问令牌），再挂载；否则首屏请求会走错地址或被 401。
initClientConfig();
createApp(App).directive("reveal", reveal).mount("#app");
