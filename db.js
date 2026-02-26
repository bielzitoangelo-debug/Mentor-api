// Gerenciador de Banco de Dados - Código Caixa
// Usa sql.js (SQLite em JavaScript puro, sem compilação nativa)

const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'mentor.db');

let db = null;
let SQL = null;

// Inicializar banco de dados
async function initDb() {
  if (db) return db;

  SQL = await initSqlJs();

  // Carregar banco existente ou criar novo
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  createTables();
  console.log('✓ Banco de dados inicializado com sucesso');
  return db;
}

// Salvar banco no disco
function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function createTables() {
  db.run(`
    CREATE TABLE IF NOT EXISTS user_levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL UNIQUE,
      method TEXT NOT NULL DEFAULT 'arbitragem_digital_simples',
      level TEXT NOT NULL DEFAULT 'iniciante',
      score INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      method TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      roi REAL,
      cpa REAL,
      roas REAL,
      revenue REAL,
      cost REAL,
      conversions INTEGER,
      raw_data TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS feedback_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      method TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      feedback_type TEXT NOT NULL,
      message TEXT NOT NULL,
      is_commander_mode INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS validated_blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      method TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, method, block_number)
    )
  `);

  saveDb();
}

// Helper para executar queries e retornar resultados
function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryGet(sql, params = []) {
  const results = queryAll(sql, params);
  return results[0] || null;
}

function execute(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

// Funções de usuário
function getUserLevel(userId) {
  return queryGet('SELECT * FROM user_levels WHERE user_id = ?', [userId]);
}

function upsertUserLevel(userId, method, level, score) {
  const existing = getUserLevel(userId);
  if (existing) {
    execute(
      `UPDATE user_levels SET method = ?, level = ?, score = ?, updated_at = datetime('now') WHERE user_id = ?`,
      [method, level, score, userId]
    );
  } else {
    execute(
      `INSERT INTO user_levels (user_id, method, level, score) VALUES (?, ?, ?, ?)`,
      [userId, method, level, score]
    );
  }
}

// Funções de métricas
function saveMetrics(userId, method, blockNumber, metricsData) {
  execute(
    `INSERT INTO metrics (user_id, method, block_number, roi, cpa, roas, revenue, cost, conversions, raw_data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      method,
      blockNumber,
      metricsData.roi || null,
      metricsData.cpa || null,
      metricsData.roas || null,
      metricsData.revenue || null,
      metricsData.cost || null,
      metricsData.conversions || null,
      JSON.stringify(metricsData)
    ]
  );
}

function getUserMetrics(userId, method) {
  return queryAll(
    'SELECT * FROM metrics WHERE user_id = ? AND method = ? ORDER BY id DESC',
    [userId, method]
  );
}

// Funções de feedback
function saveFeedback(userId, method, blockNumber, feedbackType, message, isCommanderMode) {
  execute(
    `INSERT INTO feedback_history (user_id, method, block_number, feedback_type, message, is_commander_mode)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, method, blockNumber, feedbackType, message, isCommanderMode ? 1 : 0]
  );
}

function getFeedbackHistory(userId, method) {
  return queryAll(
    'SELECT * FROM feedback_history WHERE user_id = ? AND method = ? ORDER BY id DESC LIMIT 20',
    [userId, method]
  );
}

// Funções de blocos validados
function validateBlock(userId, method, blockNumber, passed) {
  const existing = queryGet(
    'SELECT * FROM validated_blocks WHERE user_id = ? AND method = ? AND block_number = ?',
    [userId, method, blockNumber]
  );

  if (existing) {
    execute(
      `UPDATE validated_blocks SET passed = ?, attempts = attempts + 1 WHERE user_id = ? AND method = ? AND block_number = ?`,
      [passed ? 1 : 0, userId, method, blockNumber]
    );
  } else {
    execute(
      `INSERT INTO validated_blocks (user_id, method, block_number, passed) VALUES (?, ?, ?, ?)`,
      [userId, method, blockNumber, passed ? 1 : 0]
    );
  }
}

function getValidatedBlocks(userId, method) {
  return queryAll(
    'SELECT * FROM validated_blocks WHERE user_id = ? AND method = ?',
    [userId, method]
  );
}

module.exports = {
  initDb,
  getUserLevel,
  upsertUserLevel,
  saveMetrics,
  getUserMetrics,
  saveFeedback,
  getFeedbackHistory,
  validateBlock,
  getValidatedBlocks
};
