-- ============================================================================
-- 工程心理学 AI 助教可用性测试 — Supabase 数据库结构
-- 使用方法：在 Supabase 项目的 SQL Editor 中，把本文件内容完整粘贴并执行一次。
-- 说明：采用一张主表 usability_submissions，每位参与者提交一条记录。
-- ============================================================================

-- 1) 主数据表
create table if not exists public.usability_submissions (
  id                     uuid primary key default gen_random_uuid(),
  participant_id         text not null,                     -- 匿名参与者编号，如 P-483921
  test_version           text not null default 'usability-v1',
  created_at             timestamptz not null default now(),-- 提交时间（服务器记录）
  started_at             timestamptz,                       -- 测试开始时间
  completed_at           timestamptz,                       -- 测试完成时间

  -- 任务一：复习 W10 多资源理论
  task1_status           text,                              -- completed / completed_with_difficulty / not_completed
  task1_difficulty       integer,                           -- 1–5
  task1_duration_seconds integer,                           -- 近似用时（秒）
  task1_issue            text,                              -- 遇到的问题（选填）

  -- 任务二：分析护士监护屏情境
  task2_status           text,
  task2_difficulty       integer,
  task2_duration_seconds integer,
  task2_issue            text,

  -- 任务三：检查信号检测论理解
  task3_status           text,
  task3_difficulty       integer,
  task3_duration_seconds integer,
  task3_issue            text,

  -- 问卷
  sus_answers            jsonb,                             -- SUS 10 道原始答案（数组，1–5）
  sus_total              numeric,                           -- SUS 总分 0–100
  trust_answers          jsonb,                             -- 信任评分 5 道原始答案（数组，1–5）
  trust_mean             numeric,                           -- 信任平均分 1–5
  feedback               jsonb,                             -- 开放式反馈（对象，可留空）

  -- 提交标识（幂等去重）
  submission_id          uuid not null,                     -- 本次提交唯一标识（前端生成，重试复用）

  -- 唯一约束：避免重复记录
  constraint uq_usability_participant unique (participant_id),
  constraint uq_usability_submission  unique (submission_id),

  -- 校验约束
  constraint chk_task1_status check (task1_status is null or task1_status in ('completed','completed_with_difficulty','not_completed')),
  constraint chk_task2_status check (task2_status is null or task2_status in ('completed','completed_with_difficulty','not_completed')),
  constraint chk_task3_status check (task3_status is null or task3_status in ('completed','completed_with_difficulty','not_completed')),
  constraint chk_task1_difficulty check (task1_difficulty is null or (task1_difficulty between 1 and 5)),
  constraint chk_task2_difficulty check (task2_difficulty is null or (task2_difficulty between 1 and 5)),
  constraint chk_task3_difficulty check (task3_difficulty is null or (task3_difficulty between 1 and 5)),
  constraint chk_task1_duration check (task1_duration_seconds is null or task1_duration_seconds >= 0),
  constraint chk_task2_duration check (task2_duration_seconds is null or task2_duration_seconds >= 0),
  constraint chk_task3_duration check (task3_duration_seconds is null or task3_duration_seconds >= 0),
  constraint chk_sus_total   check (sus_total   is null or (sus_total   >= 0 and sus_total   <= 100)),
  constraint chk_trust_mean  check (trust_mean  is null or (trust_mean  >= 1 and trust_mean  <= 5))
);

-- 2) 授予 anon 角色 INSERT 权限（显式授权，不依赖默认权限）
grant insert on table public.usability_submissions to anon;

-- 3) 开启 Row Level Security
alter table public.usability_submissions enable row level security;

-- 4) 匿名 INSERT 策略：只允许写入 participant_id 符合预期格式的记录
--    格式校验：P- 后接 6 位数字
create policy "anon_can_insert"
  on public.usability_submissions
  for insert to anon
  with check (participant_id ~ '^P-[0-9]{6}$');

-- ============================================================================
-- 权限说明：
--   只创建了 INSERT 策略，没有创建 SELECT / UPDATE / DELETE 策略。
--   在 RLS 开启的情况下，anon 角色只能 INSERT，无法读取、修改或删除任何记录。
--   数据查看与导出请使用 Supabase Dashboard（Table Editor）。
-- ============================================================================
