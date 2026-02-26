// Mentor API - Código Caixa 💲
// Servidor Express com 7 endpoints

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const {
  classifyUser,
  validateBlockCompletion,
  calculateLevel,
  METHODS
} = require('./mentorLogic');
const db = require('./db');
const { generateMentorResponse } = require('./llmIntegration');

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares
app.use(cors());
app.use(express.json());

// Log de requisições
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Atalhos para as funções do banco
const getUserLevel = (...args) => db.getUserLevel(...args);
const upsertUserLevel = (...args) => db.upsertUserLevel(...args);
const saveMetrics = (...args) => db.saveMetrics(...args);
const getUserMetrics = (...args) => db.getUserMetrics(...args);
const saveFeedback = (...args) => db.saveFeedback(...args);
const getFeedbackHistory = (...args) => db.getFeedbackHistory(...args);
const validateBlock = (...args) => db.validateBlock(...args);
const getValidatedBlocks = (...args) => db.getValidatedBlocks(...args);

// ============================================================
// ENDPOINT 1: Health Check
// GET /health
// ============================================================
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    service: 'Mentor API - Código Caixa'
  });
});

// ============================================================
// ENDPOINT 2: Classificar Usuário
// POST /api/mentor/classify
// Body: { userId, method, answers: { experiencia, capital, tempo_disponivel, objetivo } }
// ============================================================
app.post('/api/mentor/classify', async (req, res) => {
  try {
    const { userId, method, answers } = req.body;

    if (!userId || !answers) {
      return res.status(400).json({
        error: 'userId e answers são obrigatórios'
      });
    }

    // Classificar o usuário
    const classification = classifyUser(answers);

    // Salvar nível no banco
    upsertUserLevel(userId, method || classification.recommendedMethod, classification.level, classification.score);

    // Gerar mensagem personalizada via LLM (ou fallback)
    const mentorMessage = await generateMentorResponse('classify', {
      level: classification.level,
      method: method || classification.recommendedMethod,
      answers
    });

    res.json({
      success: true,
      userId,
      classification: {
        level: classification.level,
        score: classification.score,
        recommendedMethod: classification.recommendedMethod,
        profile: classification.profile
      },
      mentorMessage,
      nextStep: `Comece pelo Bloco 1 do método: ${method || classification.recommendedMethod}`
    });

  } catch (error) {
    console.error('Erro em /classify:', error);
    res.status(500).json({ error: 'Erro interno ao classificar usuário', details: error.message });
  }
});

// ============================================================
// ENDPOINT 3: Validar Conclusão de Bloco
// POST /api/mentor/validate-block
// Body: { userId, method, blockNumber, metrics: { roi, cpa, roas, revenue, cost, conversions } }
// ============================================================
app.post('/api/mentor/validate-block', async (req, res) => {
  try {
    const { userId, method, blockNumber, metrics } = req.body;

    if (!userId || !method || blockNumber === undefined || !metrics) {
      return res.status(400).json({
        error: 'userId, method, blockNumber e metrics são obrigatórios'
      });
    }

    // Obter nível atual do usuário
    const userLevelData = getUserLevel(userId);
    const userLevel = userLevelData?.level || 'iniciante';

    // Validar o bloco
    const validation = validateBlockCompletion(blockNumber, metrics, method, userLevel);

    // Salvar resultado da validação
    validateBlock(userId, method, blockNumber, validation.passed);

    // Gerar mensagem do mentor
    const mentorMessage = await generateMentorResponse('validate', {
      passed: validation.passed,
      level: userLevel,
      method,
      blockNumber,
      issues: validation.issues,
      metrics
    });

    // Salvar feedback no histórico
    saveFeedback(
      userId,
      method,
      blockNumber,
      validation.passed ? 'validation_passed' : 'validation_failed',
      mentorMessage,
      validation.commanderMode
    );

    res.json({
      success: true,
      blockNumber,
      validation: {
        passed: validation.passed,
        commanderMode: validation.commanderMode,
        issues: validation.issues,
        summary: validation.summary
      },
      mentorMessage,
      canAdvance: validation.passed
    });

  } catch (error) {
    console.error('Erro em /validate-block:', error);
    res.status(500).json({ error: 'Erro interno ao validar bloco', details: error.message });
  }
});

// ============================================================
// ENDPOINT 4: Obter Nível Atual do Usuário
// GET /api/mentor/user-level?userId=xxx&method=xxx
// ============================================================
app.get('/api/mentor/user-level', (req, res) => {
  try {
    const { userId, method } = req.query;

    if (!userId) {
      return res.status(400).json({ error: 'userId é obrigatório' });
    }

    const userLevel = getUserLevel(userId);
    const validatedBlocks = method ? getValidatedBlocks(userId, method) : [];

    if (!userLevel) {
      return res.json({
        success: true,
        userId,
        level: 'iniciante',
        score: 0,
        method: method || 'arbitragem_digital_simples',
        validatedBlocks: [],
        message: 'Usuário não classificado ainda. Use /api/mentor/classify primeiro.'
      });
    }

    res.json({
      success: true,
      userId,
      level: userLevel.level,
      score: userLevel.score,
      method: userLevel.method,
      validatedBlocks: validatedBlocks.map(b => ({
        blockNumber: b.block_number,
        passed: b.passed === 1,
        attempts: b.attempts
      })),
      lastUpdated: userLevel.updated_at
    });

  } catch (error) {
    console.error('Erro em /user-level:', error);
    res.status(500).json({ error: 'Erro interno ao obter nível', details: error.message });
  }
});

// ============================================================
// ENDPOINT 5: Submeter Métricas
// POST /api/mentor/submit-metrics
// Body: { userId, method, blockNumber, metrics: { roi, cpa, roas, revenue, cost, conversions } }
// ============================================================
app.post('/api/mentor/submit-metrics', async (req, res) => {
  try {
    const { userId, method, blockNumber, metrics } = req.body;

    if (!userId || !method || blockNumber === undefined || !metrics) {
      return res.status(400).json({
        error: 'userId, method, blockNumber e metrics são obrigatórios'
      });
    }

    // Salvar métricas
    saveMetrics(userId, method, blockNumber, metrics);

    // Recalcular nível baseado no histórico
    const allMetrics = getUserMetrics(userId, method);
    const { level, score } = calculateLevel(allMetrics);

    // Atualizar nível do usuário
    upsertUserLevel(userId, method, level, score);

    // Gerar feedback baseado nas métricas
    const validation = validateBlockCompletion(blockNumber, metrics, method, level);
    const tone = validation.commanderMode ? 'commander' : 
                 (validation.passed ? 'positive' : 'warning');

    const mentorMessage = await generateMentorResponse('feedback', {
      tone,
      level,
      method,
      blockNumber,
      issues: validation.issues,
      metrics
    });

    // Salvar feedback
    saveFeedback(userId, method, blockNumber, 'metrics_feedback', mentorMessage, validation.commanderMode);

    res.json({
      success: true,
      metricsRecorded: true,
      updatedLevel: {
        level,
        score
      },
      quickValidation: {
        passed: validation.passed,
        commanderMode: validation.commanderMode,
        issueCount: validation.issues.length
      },
      mentorMessage
    });

  } catch (error) {
    console.error('Erro em /submit-metrics:', error);
    res.status(500).json({ error: 'Erro interno ao submeter métricas', details: error.message });
  }
});

// ============================================================
// ENDPOINT 6: Obter Feedback Dinâmico
// GET /api/mentor/feedback?userId=xxx&method=xxx&blockNumber=xxx
// ============================================================
app.get('/api/mentor/feedback', async (req, res) => {
  try {
    const { userId, method, blockNumber } = req.query;

    if (!userId || !method) {
      return res.status(400).json({ error: 'userId e method são obrigatórios' });
    }

    const userLevel = getUserLevel(userId);
    const level = userLevel?.level || 'iniciante';
    const allMetrics = getUserMetrics(userId, method);
    const lastMetrics = allMetrics[0];

    let tone = 'positive';
    let issues = [];

    if (lastMetrics && blockNumber) {
      const validation = validateBlockCompletion(parseInt(blockNumber), lastMetrics, method, level);
      tone = validation.commanderMode ? 'commander' : (validation.passed ? 'positive' : 'warning');
      issues = validation.issues;
    }

    const mentorMessage = await generateMentorResponse('feedback', {
      tone,
      level,
      method,
      blockNumber: parseInt(blockNumber) || 1,
      issues,
      metrics: lastMetrics
    });

    res.json({
      success: true,
      userId,
      feedback: {
        message: mentorMessage,
        tone,
        level,
        issues
      }
    });

  } catch (error) {
    console.error('Erro em /feedback:', error);
    res.status(500).json({ error: 'Erro interno ao gerar feedback', details: error.message });
  }
});

// ============================================================
// ENDPOINT 7: Histórico de Feedback
// GET /api/mentor/feedback-history?userId=xxx&method=xxx
// ============================================================
app.get('/api/mentor/feedback-history', (req, res) => {
  try {
    const { userId, method } = req.query;

    if (!userId || !method) {
      return res.status(400).json({ error: 'userId e method são obrigatórios' });
    }

    const history = getFeedbackHistory(userId, method);

    res.json({
      success: true,
      userId,
      method,
      history: history.map(h => ({
        id: h.id,
        blockNumber: h.block_number,
        feedbackType: h.feedback_type,
        message: h.message,
        isCommanderMode: h.is_commander_mode === 1,
        createdAt: h.created_at
      })),
      total: history.length
    });

  } catch (error) {
    console.error('Erro em /feedback-history:', error);
    res.status(500).json({ error: 'Erro interno ao buscar histórico', details: error.message });
  }
});

// Iniciar servidor (com inicialização assíncrona do banco)
db.initDb().then(() => {
app.listen(PORT, () => {
  console.log('');
  console.log('╔════════════════════════════════════════╗');
  console.log('║   Mentor API - Código Caixa 💲          ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log(`✓ Servidor rodando em http://localhost:${PORT}`);
  console.log(`✓ Health check: http://localhost:${PORT}/health`);
  console.log(`✓ Banco de dados: SQLite (mentor.db)`);
  console.log('');
  console.log('Endpoints disponíveis:');
  console.log(`  GET  /health`);
  console.log(`  POST /api/mentor/classify`);
  console.log(`  POST /api/mentor/validate-block`);
  console.log(`  GET  /api/mentor/user-level`);
  console.log(`  POST /api/mentor/submit-metrics`);
  console.log(`  GET  /api/mentor/feedback`);
  console.log(`  GET  /api/mentor/feedback-history`);
  console.log('');

  if (!process.env.OPENAI_API_KEY && !process.env.MANUS_API_KEY) {
    console.log('⚠️  Aviso: Nenhuma API key configurada.');
    console.log('   A API funcionará com respostas de fallback.');
    console.log('   Para respostas com IA, configure OPENAI_API_KEY no .env');
    console.log('');
  }
});
}).catch(err => {
  console.error('Erro ao inicializar banco de dados:', err);
  process.exit(1);
});

module.exports = app;
