// ============================================================================
// 工程心理学 AI 助教可用性测试 — 前端配置（公开信息，可提交到 GitHub）
// ⚠ 只能放 Publishable Key（anon public key）。严禁放 Secret Key / service_role key / 数据库密码。
// 采用 window 全局对象（与项目内 config.js 的 window.CONFIG 一致，兼容 file:// 与 GitHub Pages）。
// 说明：本页通过 Supabase 官方 REST API（POST /rest/v1/...）提交数据，
//       这与官方 JavaScript 客户端底层调用的是同一接口，只是省去外部 CDN 依赖。
// ============================================================================
window.USABILITY_CONFIG = {
  // Supabase 项目 URL（Project URL，形如 https://xxxx.supabase.co）
  SUPABASE_URL: "https://busgcszcjurwqoeolhqn.supabase.co",

  // Supabase Publishable Key（anon public key，形如 sb_publishable_...）
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_9gcHDz8qJZ2BCXbC236W1A_dJ51Fus7",

  // 原 AI 助教的访问地址（「打开 AI 助教」按钮在新标签页打开此地址）
  // 默认相对路径 ./index.html（与本测试页同目录，GitHub Pages 下有效）。
  // 若实际部署地址不同，请替换为完整的 https://... 网址。
  AI_ASSISTANT_URL: "./index.html",

  // 测试版本号（写入数据库 test_version 字段）
  TEST_VERSION: "usability-v1",
};
