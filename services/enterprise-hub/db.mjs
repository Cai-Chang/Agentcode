/**
 * SQLite database initialization, schema, and idempotent enterprise demo seed data.
 * Uses Node.js built-in node:sqlite (zero native build dependencies).
 * @module enterprise-hub/db
 */

import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { hashPassword } from './auth.mjs'

/**
 * Open (or create) the Enterprise Hub SQLite database and apply schema.
 * @param {string} dbPath
 * @returns {DatabaseSync}
 */
export function openHubDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA busy_timeout = 10000;')
  db.exec('PRAGMA foreign_keys = ON;')

  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      parent_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      status TEXT NOT NULL DEFAULT 'active',
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_departments (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, department_id)
    );

    CREATE TABLE IF NOT EXISTS knowledge_bases (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'discoverable',
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS kb_permissions (
      id TEXT PRIMARY KEY,
      kb_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      subject_type TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      effect TEXT NOT NULL DEFAULT 'allow',
      action TEXT NOT NULL DEFAULT 'read',
      status TEXT NOT NULL DEFAULT 'active',
      expires_at TEXT,
      source_request_id TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS access_requests (
      id TEXT PRIMARY KEY,
      kb_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      duration_days INTEGER NOT NULL DEFAULT 7,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id TEXT REFERENCES users(id),
      review_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS kb_documents (
      id TEXT PRIMARY KEY,
      kb_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      file_type TEXT NOT NULL DEFAULT 'md',
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      effective_date TEXT NOT NULL DEFAULT (date('now')),
      content TEXT NOT NULL,
      uploaded_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS kb_chunks (
      id TEXT PRIMARY KEY,
      kb_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      doc_id TEXT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      chunk_index INTEGER NOT NULL,
      section TEXT NOT NULL DEFAULT '正文',
      content TEXT NOT NULL,
      tokens TEXT NOT NULL DEFAULT '',
      embedding_blob BLOB
    );

    CREATE INDEX IF NOT EXISTS idx_kb_chunks_kb ON kb_chunks(kb_id);
    CREATE INDEX IF NOT EXISTS idx_kb_chunks_doc ON kb_chunks(doc_id);
    CREATE INDEX IF NOT EXISTS idx_kb_perm_subject ON kb_permissions(subject_type, subject_id, status);
    CREATE INDEX IF NOT EXISTS idx_access_req_kb ON access_requests(kb_id, status);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      result TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS kb_snapshots (
      id TEXT PRIMARY KEY,
      kb_id TEXT NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      version_num INTEGER NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      doc_count INTEGER NOT NULL DEFAULT 0,
      content_hash TEXT NOT NULL DEFAULT '',
      snapshot_json TEXT NOT NULL,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_kb_snapshots_kb ON kb_snapshots(kb_id, version_num DESC);

    CREATE TABLE IF NOT EXISTS llm_models (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      upstream_url TEXT NOT NULL,
      upstream_model TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '',
      input_price_per_m REAL NOT NULL DEFAULT 0,
      output_price_per_m REAL NOT NULL DEFAULT 0,
      cache_hit_price_per_m REAL NOT NULL DEFAULT 0,
      context_window INTEGER NOT NULL DEFAULT 131072,
      max_tokens INTEGER NOT NULL DEFAULT 16384,
      thinking_format TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      level TEXT NOT NULL DEFAULT 'update',
      status TEXT NOT NULL DEFAULT 'active',
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_announcements_status ON announcements(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS llm_quotas (
      id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      daily_token_limit INTEGER NOT NULL DEFAULT 0,
      monthly_token_limit INTEGER NOT NULL DEFAULT 0,
      monthly_cost_limit_cny REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS llm_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      department_id TEXT NOT NULL DEFAULT '',
      department_name TEXT NOT NULL DEFAULT '未分配部门',
      model_id TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      cache_hit_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      cost_cny REAL NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ok',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_llm_usage_created ON llm_usage_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_llm_usage_user ON llm_usage_logs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_llm_usage_dept ON llm_usage_logs(department_id, created_at DESC);
  `)

  // Lightweight schema migration for existing SQLite databases created before content_hash was added
  const snapCols = db.prepare(`PRAGMA table_info(kb_snapshots)`).all()
  if (!snapCols.some(c => c.name === 'content_hash')) {
    db.exec(`ALTER TABLE kb_snapshots ADD COLUMN content_hash TEXT NOT NULL DEFAULT ''`)
  }
  const modelCols = db.prepare(`PRAGMA table_info(llm_models)`).all()
  if (!modelCols.some(c => c.name === 'reasoning_efforts')) {
    db.exec(`ALTER TABLE llm_models ADD COLUMN reasoning_efforts TEXT NOT NULL DEFAULT ''`)
  }

  // Seed default local model entry if llm_models is empty
  const modelCount = db.prepare('SELECT COUNT(*) AS n FROM llm_models').get().n
  if (modelCount === 0) {
    const defaultLocalUrl = process.env.DEFAULT_LLM_UPSTREAM_URL || 'http://192.168.210.11:8000/v1'
    const defaultLocalModel = process.env.DEFAULT_LLM_UPSTREAM_MODEL || 'Qwen4-35B-A3B'
    db.prepare(`
      INSERT INTO llm_models (
        id, display_name, upstream_url, upstream_model, api_key,
        input_price_per_m, output_price_per_m, cache_hit_price_per_m,
        context_window, max_tokens, thinking_format, status
      ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 524288, 32768, 'qwen-chat-template', 'active')
    `).run(defaultLocalModel, '内网 Qwen4-35B-A3B', defaultLocalUrl, defaultLocalModel, process.env.DEFAULT_LLM_API_KEY || 'sk-local')
  }

  return db
}

/**
 * Seed realistic enterprise departments, users, KBs, permissions, and sample docs if DB is empty.
 * @param {DatabaseSync} db
 * @param {import('./retrieval.mjs').SqliteHybridRetrievalProvider} retrieval
 */
export async function seedDemoDataIfEmpty(db, retrieval) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n
  if (count > 0) return

  const defaultPass = hashPassword('123456')

  // Departments
  const insertDept = db.prepare('INSERT INTO departments (id, name) VALUES (?, ?)')
  insertDept.run('dept-sales', '销售部')
  insertDept.run('dept-finance', '财务部')
  insertDept.run('dept-rd', '研发部')

  // Users (demo password: 123456)
  const insertUser = db.prepare(`
    INSERT INTO users (id, username, password_hash, display_name, role, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `)
  insertUser.run('user-admin', 'admin', defaultPass, '系统管理员', 'super_admin')
  insertUser.run('user-xiaolin', 'xiaolin', defaultPass, '小林（销售部）', 'member')
  insertUser.run('user-wangcai', 'wangcai', defaultPass, '王财（财务库管理员）', 'kb_admin')
  insertUser.run('user-zhangyan', 'zhangyan', defaultPass, '张研（研发部）', 'member')

  // User-Department memberships
  const insertMember = db.prepare('INSERT INTO user_departments (user_id, department_id, is_primary) VALUES (?, ?, ?)')
  insertMember.run('user-xiaolin', 'dept-sales', 1)
  insertMember.run('user-wangcai', 'dept-finance', 1)
  insertMember.run('user-zhangyan', 'dept-rd', 1)

  // Knowledge Bases
  const insertKb = db.prepare(`
    INSERT INTO knowledge_bases (id, name, description, visibility, owner_user_id, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `)
  insertKb.run('kb-public', '公司公共库 · 员工手册', '面向全体在职员工开放的考勤、请假与行政制度', 'public', 'user-admin')
  insertKb.run('kb-sales', '销售部知识库 · 报价与折扣规范', '华东/华南/华北区产品报价表、折扣审批红线与合同模板', 'discoverable', 'user-admin')
  insertKb.run('kb-finance', '财务部知识库 · 差旅与报销制度', '差旅住宿标准、发票合规要求与月度报销截止规则', 'discoverable', 'user-wangcai')
  insertKb.run('kb-salary', '高管与薪酬明细库', '绝密薪酬职级与奖金核算明细（仅白名单可见）', 'hidden', 'user-admin')

  // Default Department Permissions
  const insertPerm = db.prepare(`
    INSERT INTO kb_permissions (id, kb_id, subject_type, subject_id, effect, action, status, created_by)
    VALUES (?, ?, ?, ?, 'allow', 'read', 'active', 'user-admin')
  `)
  insertPerm.run('perm-sales-default', 'kb-sales', 'department', 'dept-sales')
  insertPerm.run('perm-finance-default', 'kb-finance', 'department', 'dept-finance')
  insertPerm.run('perm-salary-admin', 'kb-salary', 'user', 'user-admin')

  // Seed Documents
  const docs = [
    {
      id: 'doc-handbook-2026',
      kbId: 'kb-public',
      title: '倍联德员工手册（2026版）',
      version: 2,
      status: 'active',
      effectiveDate: '2026-01-01',
      content: `# 考勤与弹性工作制
公司实行核心工时弹性考勤制度，标准工作时间为周一至周五 09:30 至 18:30（午休 12:00-13:30）。研发与项目交付岗位支持 ±30 分钟弹性打卡。

# 年假与病假规定
入职满 1 年不满 10 年的员工每年享有 7 天带薪年假；满 10 年享有 12 天带薪年假。病假需在 OA 提交三甲医院诊断证明。`,
    },
    {
      id: 'doc-sales-2026',
      kbId: 'kb-sales',
      title: '2026年区域报价与折扣红线规范',
      version: 3,
      status: 'active',
      effectiveDate: '2026-03-01',
      content: `# 华东区报价折扣上限
2026 年起，华东区标准软件许可报价折扣上限为 85 折（即最低成交价不低于目录价的 85%）。单笔合同金额超过 50 万元且需申请 80 折至 85 折特批的，必须经销售总监与财务总监双签。

# 硬件与私有化交付报价
私有化一体机部署服务费按 6 万元/套起计价，不包含客户现场定制开发人天费用。`,
    },
    {
      id: 'doc-sales-2025-old',
      kbId: 'kb-sales',
      title: '2025年旧版区域报价折扣规范（已废止）',
      version: 1,
      status: 'deprecated',
      effectiveDate: '2025-01-01',
      content: `# 华东区旧折扣政策（已废止）
2025 年华东区报价折扣上限曾为 75 折，该条款已于 2026 年 3 月 1 日正式作废，严禁继续引用。`,
    },
    {
      id: 'doc-finance-2026',
      kbId: 'kb-finance',
      title: '财务部差旅与费用报销制度（2026修订版）',
      version: 2,
      status: 'active',
      effectiveDate: '2026-02-01',
      content: `# 差旅住宿与交通标准
一线城市（北京、上海、广州、深圳）普通员工住宿标准上限为 550 元/晚，部门经理为 750 元/晚；新一线及二线城市普通员工为 400 元/晚。高铁优先二等座，航程超过 4 小时可申请经济舱全价票。

# 报销提交截止时间
每月 25 日 18:00 为当月报销单最后提交截止时间，逾期自动顺延至次月 5 日统一打款。发票抬头必须为公司全称并附合规税号。`,
    },
    {
      id: 'doc-salary-secret',
      kbId: 'kb-salary',
      title: '2026年度核心岗位薪酬带宽明细（绝密）',
      version: 1,
      status: 'active',
      effectiveDate: '2026-01-15',
      content: `# 绝密薪酬带宽
P8 架构师年度总包区间为 95 万至 130 万人民币，年终绩效系数上限为 6 个月。本文件严禁跨部门传播。`,
    },
  ]

  const insertDoc = db.prepare(`
    INSERT INTO kb_documents (id, kb_id, title, file_type, version, status, effective_date, content, uploaded_by)
    VALUES (?, ?, ?, 'md', ?, ?, ?, ?, 'user-admin')
  `)

  for (const doc of docs) {
    insertDoc.run(doc.id, doc.kbId, doc.title, doc.version, doc.status, doc.effectiveDate, doc.content)
    await retrieval.indexDocument({ docId: doc.id, kbId: doc.kbId, version: doc.version, content: doc.content })
  }
}
