// 基础 Service Worker，用于支持 PWA 安装
self.addEventListener('install', (event) => {
  console.log('Service worker installing...');
});

self.addEventListener('fetch', (event) => {
  return;
});