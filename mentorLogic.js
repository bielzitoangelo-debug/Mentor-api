// Lógica do Mentor - Código Caixa
// Classificação, validação e sistema de bloqueio

// Métodos suportados
const METHODS = {
  ARBITRAGEM_DIGITAL_SIMPLES: 'arbitragem_digital_simples',
  DROPSHIPPING: 'dropshipping',
  AFILIADOS: 'afiliados',
  INFOPRODUTOS: 'infoprodutos',
  SERVICOS_FREELANCE: 'servicos_freelance'
};

// Níveis de usuário
const LEVELS = {
  INICIANTE: 'iniciante',
  INTERMEDIARIO: 'intermediario',
  AVANCADO: 'avancado',
  EXPERT: 'expert'
};

// Thresholds para detecção de situações críticas
const CRITICAL_THRESHOLDS = {
  ROI_NEGATIVO: -0.1,        // ROI abaixo de -10%
  CPA_ALTO_MULTIPLICADOR: 3, // CPA 3x acima da meta
  ROAS_MINIMO: 1.0,          // ROAS mínimo aceitável
  TENTATIVAS_MAXIMAS: 3      // Máximo de tentativas por bloco
};

// Classificar usuário com base nas respostas iniciais
function classifyUser(answers) {
  const {
    experiencia,      // 'nenhuma', 'pouca', 'media', 'muita'
    capital,          // 'menos_500', '500_2000', '2000_10000', 'mais_10000'
    tempo_disponivel, // 'menos_2h', '2_4h', '4_8h', 'mais_8h'
    objetivo          // 'renda_extra', 'substituir_emprego', 'escalar_negocio'
  } = answers;

  let score = 0;
  let level = LEVELS.INICIANTE;
  let recommendedMethod = METHODS.ARBITRAGEM_DIGITAL_SIMPLES;

  // Calcular score baseado na experiência
  const expScores = { nenhuma: 0, pouca: 25, media: 50, muita: 100 };
  score += expScores[experiencia] || 0;

  // Calcular score baseado no capital
  const capitalScores = { menos_500: 0, '500_2000': 25, '2000_10000': 50, mais_10000: 100 };
  score += capitalScores[capital] || 0;

  // Calcular score baseado no tempo
  const tempoScores = { menos_2h: 0, '2_4h': 25, '4_8h': 50, mais_8h: 100 };
  score += tempoScores[tempo_disponivel] || 0;

  // Normalizar score para 0-100
  score = Math.round(score / 3);

  // Determinar nível
  if (score >= 75) level = LEVELS.EXPERT;
  else if (score >= 50) level = LEVELS.AVANCADO;
  else if (score >= 25) level = LEVELS.INTERMEDIARIO;
  else level = LEVELS.INICIANTE;

  // Recomendar método baseado no perfil
  if (capital === 'menos_500' || capital === '500_2000') {
    if (experiencia === 'nenhuma' || experiencia === 'pouca') {
      recommendedMethod = METHODS.ARBITRAGEM_DIGITAL_SIMPLES;
    } else {
      recommendedMethod = METHODS.AFILIADOS;
    }
  } else if (capital === '2000_10000') {
    if (objetivo === 'escalar_negocio') {
      recommendedMethod = METHODS.DROPSHIPPING;
    } else {
      recommendedMethod = METHODS.AFILIADOS;
    }
  } else {
    // Mais de 10k
    if (objetivo === 'escalar_negocio') {
      recommendedMethod = METHODS.INFOPRODUTOS;
    } else {
      recommendedMethod = METHODS.DROPSHIPPING;
    }
  }

  return {
    level,
    score,
    recommendedMethod,
    profile: buildProfile(level, recommendedMethod, answers)
  };
}

function buildProfile(level, method, answers) {
  const profiles = {
    iniciante: {
      description: 'Você está começando sua jornada. Vamos com calma e consistência.',
      focus: 'Aprender os fundamentos e dar os primeiros passos com segurança.',
      warning: 'Não pule etapas. Cada bloco é essencial para o próximo.'
    },
    intermediario: {
      description: 'Você já tem alguma base. Hora de estruturar e escalar.',
      focus: 'Otimizar processos e aumentar a consistência dos resultados.',
      warning: 'Cuidado com a pressa. Consolide antes de escalar.'
    },
    avancado: {
      description: 'Você tem experiência sólida. Foco em sistemas e automação.',
      focus: 'Criar sistemas replicáveis e delegar operações.',
      warning: 'Mantenha o foco no que funciona. Não se distraia com novidades.'
    },
    expert: {
      description: 'Você domina o jogo. Hora de multiplicar e ensinar.',
      focus: 'Escalar agressivamente e diversificar fontes de renda.',
      warning: 'Com grande poder vem grande responsabilidade. Gerencie o risco.'
    }
  };

  return profiles[level] || profiles.iniciante;
}

// Validar conclusão de um bloco
function validateBlockCompletion(blockNumber, metrics, method, userLevel) {
  const validationRules = getValidationRules(method, userLevel);
  const rules = validationRules[blockNumber] || validationRules.default;

  const issues = [];
  let passed = true;
  let commanderMode = false;

  // Verificar ROI
  if (metrics.roi !== undefined && metrics.roi !== null) {
    if (metrics.roi < CRITICAL_THRESHOLDS.ROI_NEGATIVO) {
      issues.push({
        type: 'roi_negativo',
        severity: 'critico',
        message: `ROI de ${(metrics.roi * 100).toFixed(1)}% está negativo. Isso é crítico!`,
        action: 'Pause as campanhas e revise sua estratégia imediatamente.'
      });
      commanderMode = true;
      passed = false;
    } else if (rules.minRoi && metrics.roi < rules.minRoi) {
      issues.push({
        type: 'roi_baixo',
        severity: 'aviso',
        message: `ROI de ${(metrics.roi * 100).toFixed(1)}% está abaixo do mínimo recomendado de ${(rules.minRoi * 100).toFixed(1)}%.`,
        action: 'Revise suas campanhas e identifique o que não está convertendo.'
      });
    }
  }

  // Verificar CPA
  if (metrics.cpa && rules.maxCpa) {
    if (metrics.cpa > rules.maxCpa * CRITICAL_THRESHOLDS.CPA_ALTO_MULTIPLICADOR) {
      issues.push({
        type: 'cpa_critico',
        severity: 'critico',
        message: `CPA de R$${metrics.cpa.toFixed(2)} está ${(metrics.cpa / rules.maxCpa).toFixed(1)}x acima da meta!`,
        action: 'Interrompa as campanhas com CPA alto e redistribua o orçamento.'
      });
      commanderMode = true;
      passed = false;
    } else if (metrics.cpa > rules.maxCpa) {
      issues.push({
        type: 'cpa_alto',
        severity: 'aviso',
        message: `CPA de R$${metrics.cpa.toFixed(2)} está acima da meta de R$${rules.maxCpa.toFixed(2)}.`,
        action: 'Otimize suas campanhas para reduzir o custo por aquisição.'
      });
    }
  }

  // Verificar ROAS
  if (metrics.roas !== undefined && metrics.roas !== null) {
    if (metrics.roas < CRITICAL_THRESHOLDS.ROAS_MINIMO) {
      issues.push({
        type: 'roas_critico',
        severity: 'critico',
        message: `ROAS de ${metrics.roas.toFixed(2)}x significa que você está perdendo dinheiro!`,
        action: 'Pare de investir até resolver o problema de conversão.'
      });
      commanderMode = true;
      passed = false;
    }
  }

  // Verificar se passou nos requisitos mínimos do bloco
  if (rules.requiredMetrics) {
    for (const required of rules.requiredMetrics) {
      if (metrics[required] === undefined || metrics[required] === null) {
        issues.push({
          type: 'metrica_faltando',
          severity: 'aviso',
          message: `A métrica "${required}" é obrigatória para este bloco.`,
          action: `Registre o valor de "${required}" antes de avançar.`
        });
      }
    }
  }

  return {
    passed: passed && issues.filter(i => i.severity === 'critico').length === 0,
    commanderMode,
    issues,
    summary: buildValidationSummary(passed, commanderMode, issues, blockNumber)
  };
}

function getValidationRules(method, userLevel) {
  // Regras base que se aplicam a todos os métodos
  const baseRules = {
    default: {
      minRoi: 0.05,     // 5% ROI mínimo
      maxCpa: 50,       // R$50 CPA máximo padrão
      requiredMetrics: []
    },
    1: {
      minRoi: 0,        // Bloco 1: qualquer ROI positivo
      maxCpa: 100,      // Mais tolerante no início
      requiredMetrics: ['revenue', 'cost']
    },
    2: {
      minRoi: 0.02,     // 2% mínimo
      maxCpa: 80,
      requiredMetrics: ['revenue', 'cost', 'conversions']
    },
    3: {
      minRoi: 0.05,     // 5% mínimo
      maxCpa: 60,
      requiredMetrics: ['revenue', 'cost', 'conversions', 'roas']
    }
  };

  // Ajustes por método
  if (method === METHODS.ARBITRAGEM_DIGITAL_SIMPLES) {
    baseRules.default.maxCpa = 30; // CPA mais baixo para arbitragem
  } else if (method === METHODS.DROPSHIPPING) {
    baseRules.default.minRoi = 0.15; // ROI mínimo maior para dropshipping
    baseRules.default.maxCpa = 80;
  }

  return baseRules;
}

function buildValidationSummary(passed, commanderMode, issues, blockNumber) {
  if (commanderMode) {
    return {
      title: 'MODO COMANDANTE ATIVADO',
      tone: 'commander',
      message: `Bloco ${blockNumber}: Situação crítica detectada. Você não pode avançar até resolver os problemas identificados. Isso não é opcional - é necessário para proteger seu investimento.`
    };
  }

  if (!passed) {
    return {
      title: 'Bloco não concluído',
      tone: 'strict',
      message: `Bloco ${blockNumber}: Você ainda não atingiu os requisitos mínimos. Revise os pontos indicados e tente novamente.`
    };
  }

  if (issues.length > 0) {
    return {
      title: 'Bloco concluído com ressalvas',
      tone: 'warning',
      message: `Bloco ${blockNumber}: Você pode avançar, mas há pontos de atenção que precisam ser monitorados.`
    };
  }

  return {
    title: 'Bloco concluído com sucesso!',
    tone: 'positive',
    message: `Bloco ${blockNumber}: Excelente trabalho! Você atingiu todos os requisitos. Continue assim!`
  };
}

// Calcular nível baseado no histórico de métricas
function calculateLevel(metrics) {
  if (!metrics || metrics.length === 0) return { level: LEVELS.INICIANTE, score: 0 };

  const recentMetrics = metrics.slice(0, 10); // Últimas 10 entradas
  let totalScore = 0;

  for (const m of recentMetrics) {
    let metricScore = 50; // Score base

    if (m.roi > 0.2) metricScore += 20;
    else if (m.roi > 0.1) metricScore += 10;
    else if (m.roi < 0) metricScore -= 20;

    if (m.roas > 3) metricScore += 15;
    else if (m.roas > 2) metricScore += 5;
    else if (m.roas < 1) metricScore -= 15;

    totalScore += Math.max(0, Math.min(100, metricScore));
  }

  const avgScore = Math.round(totalScore / recentMetrics.length);

  let level;
  if (avgScore >= 80) level = LEVELS.EXPERT;
  else if (avgScore >= 60) level = LEVELS.AVANCADO;
  else if (avgScore >= 40) level = LEVELS.INTERMEDIARIO;
  else level = LEVELS.INICIANTE;

  return { level, score: avgScore };
}

module.exports = {
  METHODS,
  LEVELS,
  classifyUser,
  validateBlockCompletion,
  calculateLevel
};
