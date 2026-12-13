# 工程心理学 AI 助教可用性测试 — 部署与配置说明

本文说明如何把可用性测试网页接入 Supabase 并发布到 GitHub Pages。

- 测试页面：`usability-test.html`（项目根目录）
- 前端配置：`usability-test/supabase-config.js`
- 数据库结构：`usability-test/supabase-schema.sql`

---

## 你需要提供 / 待配置的三项信息

在开始前，请准备好以下三项，之后填入 `usability-test/supabase-config.js`：

| 配置项 | 说明 | 在哪里获取 |
|---|---|---|
| `SUPABASE_URL` | Supabase 项目 URL，形如 `https://xxxx.supabase.co` | Supabase → Settings → API → Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | 公开的 anon key，形如 `eyJhbGciOi...` | Supabase → Settings → API → anon / public key |
| `AI_ASSISTANT_URL` | 原 AI 助教的实际访问地址 | 你部署 AI 助教后的网址 |

> ⚠ 关于 AI 助教地址：默认填的是相对路径 `./index.html`，这在 GitHub Pages 上（两个页面同目录）通常即可用。如果你部署的 AI 助教在不同路径，请改成完整的 `https://...` 地址。

---

## 第一步：创建 Supabase 项目

1. 打开 <https://supabase.com/>
2. 使用 GitHub 账号登录。
3. 如果需要，先创建 Organization。
4. 点击 **New project**，建议命名为 `engineering-psychology-usability`。
5. 设置数据库密码（请自己妥善保存，**不要写进任何代码或 GitHub**）。
6. 选择离你较近的 Region。
7. 等待项目初始化完成（一般 1–2 分钟）。

---

## 第二步：创建数据库表并开启 RLS

1. 进入项目后，左侧选择 **SQL Editor**。
2. 点击 **New query**。
3. 打开本仓库的 `usability-test/supabase-schema.sql`，把其中内容**完整复制**粘贴进去。
4. 点击 **Run**（执行）。

执行成功后，请检查：

- 表 `usability_submissions` 是否创建成功（左侧 **Table Editor** 能看到该表）；
- RLS 是否开启（在 Table Editor 里该表显示 **RLS enabled**，或 SQL 里 `alter table ... enable row level security` 已执行）；
- 匿名 INSERT 策略是否生效（SQL 里 `create policy anon_can_insert ... for insert to anon` 已执行）；
- 匿名 SELECT 是否被禁止（**没有**任何 `for select to anon` 的策略，RLS 默认拒绝读取）。

> 数据查看与导出请直接使用 Supabase 的 **Table Editor**，无需在公开网页做后台。

---

## 第三步：获取项目连接信息

1. 左侧选择 **Project Settings**（齿轮图标）→ **API**。
2. 找到：

   - **Project URL**（形如 `https://xxxx.supabase.co`）
   - **anon / public** key（即 Publishable Key）

3. 复制这两个值，填入下一步的配置文件。

> ⚠ 重要：**Publishable Key（anon key）可以放在公开网页中**；但 **Secret Key（service_role key）和数据库密码绝对禁止提交到 GitHub 仓库**。前端只使用 anon key。数据安全由 RLS 保证，不是靠隐藏 key 实现的。

---

## 第四步：配置前端

编辑 `usability-test/supabase-config.js`：

```javascript
window.USABILITY_CONFIG = {
  SUPABASE_URL: "https://xxxx.supabase.co",   // 换成你的 Project URL
  SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOi...",   // 换成你的 anon / public key
  AI_ASSISTANT_URL: "./index.html",            // AI 助教地址（默认同目录，必要时改成完整网址）
  TEST_VERSION: "usability-v1",
};
```

把 `YOUR_PROJECT_URL` 和 `YOUR_PUBLISHABLE_KEY` 这两个占位符替换为真实值。

---

## 第五步：测试数据库

1. 用浏览器打开 `usability-test.html`（本地双击即可；如果 Supabase 尚未配置好，页面仍能正常显示，只是提交时会提示未配置）。
2. 完整走一遍流程：勾选同意 → 依次完成三个任务 → 填写 SUS 与信任评分 → 提交。
3. 提交后，回到 Supabase 的 **Table Editor**，确认：

   - 是否出现一条记录；
   - `participant_id` 是否为 `P-xxxxxx` 格式；
   - 能否看到 `sus_answers`（10 个原始答案）、`sus_total`、`trust_answers`、`trust_mean`、`feedback`；
   - 三个任务的 `task*_status`、`task*_difficulty`、`task*_duration_seconds` 是否写入。

4. 验证匿名访问限制（可选）：

   - 在浏览器控制台执行一条 `SELECT` 尝试读取该表，应被 RLS 拒绝（看不到任何记录）；
   - 尝试 `UPDATE` / `DELETE`，同样应被拒绝。

5. **正式测试前，请清除所有测试记录**。可以在 Table Editor 里手动删除，或执行：

   ```sql
   delete from public.usability_submissions;
   ```

   （测试记录应明确标记 / 删除，避免混入正式数据。）

---

## 第六步：GitHub Pages 发布

本仓库已使用 GitHub Pages 部署。把 `usability-test.html`、`usability-test.css`、`usability-test.js` 与 `usability-test/` 目录一起 push 到 `main` 分支后，测试页面的访问路径为：

```
https://bnu-engpsy-fall26.github.io/LiuQinxin-202411061061-hw3/usability-test.html
```

（以实际 GitHub Pages 配置为准。）

发布后请：

1. 打开上面的网址，确认页面正常加载；
2. 确认「打开 AI 助教」能在新标签页打开 AI 助教；
3. 用一台手机浏览器打开，确认底部按钮、量表单选、文本域可正常操作。

---

## 数据提交方式说明（技术备注）

本页通过 **Supabase 官方 REST API** 提交数据：

```
POST {SUPABASE_URL}/rest/v1/usability_submissions
Headers: apikey: <sb_publishable_key>, Content-Type: application/json, Prefer: return=minimal
```

> 说明：新版 `sb_publishable_` 密钥是「不透明密钥」（非 JWT），只需放在 `apikey` 请求头里即可，**不要**再额外发送 `Authorization: Bearer <publishable key>`，也不要把 publishable key 当作 JWT 使用。请求仍以 anon 角色执行，受 RLS 限制。

这与官方 JavaScript 客户端（`@supabase/supabase-js`）底层调用的是**同一接口**，只是省去了外部 CDN 依赖，兼容 GitHub Pages 与本地 `file://` 打开。若你更希望改用官方 JS 客户端，只需把 `usability-test.js` 里的 `submit()` 函数替换为 `createClient(...).from('usability_submissions').insert(record)` 即可，其余流程不变。

---

## 常见问题

- **提交提示「Supabase 尚未配置」**：`supabase-config.js` 里的 URL / Key 还是占位符，未替换。
- **提交返回 409 / 记录可能已存在**：同一参与者（或同一 `submission_id`）已提交过，前端不会覆盖，请检查 Table Editor。
- **提交失败但页面没崩溃**：数据仍在本地，可点击「重新提交」或「下载 JSON 备用」。
- **刷新后进度丢失**：说明 localStorage 被清理（隐私模式 / 换了浏览器），属正常现象；正式提交以 Supabase 里的记录为准。
