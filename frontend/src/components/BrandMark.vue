<script setup>
// 统一品牌图标（双向箭头），供顶栏 / 页脚 / 登录页 / 启动检查页共用
defineProps({
  size: { type: Number, default: 16 }
});
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M4 8h11l-3-3" />
    <path d="M20 16H9l3 3" />
  </svg>
</template>
