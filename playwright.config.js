const { defineConfig } = require('@playwright/test');

// Playwright 的总配置：告诉测试工具用哪个浏览器、测试文件在哪，以及如何启动本地页面。
module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: false,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    headless: true
  },
  webServer: {
    // 浏览器测试不能直接稳定地读取本地 HTML，因此测试前启动一个只服务当前项目的静态服务器。
    command: 'node tests/static-server.js',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI
  }
});
