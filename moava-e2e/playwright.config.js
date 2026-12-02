// playwright.config.js
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests',
    timeout: 30_000,
    fullyParallel: false, // 시나리오 순서 유지
    reporter: [
        ['./reporters/summary-reporter.js'],
        ['html', { open: 'never' }], // 실패 상세 확인용 리포트도 함께 저장
    ],
    use: {
        baseURL: process.env.BASE_URL || 'http://127.0.0.1:3000',
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
    },
});