// Integração com LLM - Código Caixa
// Usa OpenAI API com fallback inteligente quando não disponível

const { LEVELS } = require('./mentorLogic');

// Respostas de fallback para quando não há API key configurada
const FALLBACK_RESPONSES = {
  classify: {
    iniciante: `Bem-vindo ao Código Caixa! Com base no seu perfil, você está começando sua jornada no marketing digital. Isso é ótimo - todo especialista já foi iniciante. Vamos construir sua base com consistência e disciplina. Seu método recomendado foi selecionado com base no seu capital e disponibilidade de tempo.`,
    intermediario: `Você já tem alguma experiência, o que é uma vantagem enorme. Agora é hora de estruturar o que você sabe e transformar em resultados consistentes. Vamos focar em sistemas e processos que escalam.`,
    avancado: `Seu perfil mostra experiência sólida. O foco agora é criar sistemas que funcionam sem você e identificar as alavancas de crescimento mais eficientes para o seu método.`,
    expert: `Você tem o perfil de quem já domina os fundamentos. O próximo nível é multiplicar e possivelmente criar múltiplas fontes de renda. Vamos trabalhar com estratégias avançadas.`
  },
  feedback: {
    positive: `Excelente trabalho! Seus resultados mostram que você está no caminho certo. Continue aplicando a mesma disciplina e consistência. O sucesso no marketing digital é construído bloco a bloco, e você está construindo bem.`,
    warning: `Seus resultados mostram progresso, mas há pontos que precisam de atenção. Não se preocupe - isso é normal no processo de aprendizado. O importante é identificar o que não está funcionando e ajustar.`,
    commander: `ATENÇÃO: Seus números indicam uma situação que precisa de ação imediata. Não é hora de experimentar - é hora de agir com precisão. Siga as instruções específicas para cada problema identificado. Sua rentabilidade depende disso.`,
    strict: `Você ainda não atingiu os requisitos para avançar. Isso não é uma punição - é proteção. Avançar sem consolidar a base atual vai criar problemas maiores no futuro. Revise, ajuste e tente novamente.`
  },
  validate: {
    passed: `Bloco validado com sucesso! Você demonstrou que domina os conceitos e está gerando resultados. Pode avançar com confiança para o próximo bloco.`,
    failed: `Este bloco ainda não está pronto para ser concluído. Os critérios mínimos não foram atingidos. Revise os pontos indicados, faça os ajustes necessários e submeta novamente quando estiver pronto.`
  }
};

// Gerar resposta do mentor via LLM ou fallback
async function generateMentorResponse(type, context) {
  const apiKey = process.env.OPENAI_API_KEY || process.env.MANUS_API_KEY;

  // Se não há API key, usar fallback
  if (!apiKey || apiKey === 'test-key-12345' || apiKey.startsWith('test-')) {
    console.log('⚠️  Usando respostas de fallback (sem API key configurada)');
    return getFallbackResponse(type, context);
  }

  try {
    const prompt = buildPrompt(type, context);
    const response = await callLLM(apiKey, prompt);
    return response;
  } catch (error) {
    console.error('Erro ao chamar LLM, usando fallback:', error.message);
    return getFallbackResponse(type, context);
  }
}

function getFallbackResponse(type, context) {
  const { level, tone, passed } = context;

  if (type === 'classify') {
    return FALLBACK_RESPONSES.classify[level] || FALLBACK_RESPONSES.classify.iniciante;
  }

  if (type === 'feedback') {
    return FALLBACK_RESPONSES.feedback[tone] || FALLBACK_RESPONSES.feedback.positive;
  }

  if (type === 'validate') {
    return passed ? FALLBACK_RESPONSES.validate.passed : FALLBACK_RESPONSES.validate.failed;
  }

  return 'Continue com foco e disciplina. Cada passo conta!';
}

function buildPrompt(type, context) {
  const systemPrompt = `Você é o Mentor do Código Caixa, um sistema de treinamento em marketing digital e renda online. 
Seu tom é direto, prático e motivador. Você não aceita desculpas, mas também não é cruel.
Você fala em português brasileiro, de forma clara e objetiva.
Máximo de 150 palavras por resposta.`;

  if (type === 'classify') {
    return {
      system: systemPrompt,
      user: `Classifique este usuário e dê uma mensagem de boas-vindas personalizada:
Nível: ${context.level}
Método recomendado: ${context.method}
Experiência: ${context.answers?.experiencia}
Capital: ${context.answers?.capital}
Objetivo: ${context.answers?.objetivo}

Seja encorajador mas realista sobre os desafios.`
    };
  }

  if (type === 'feedback') {
    return {
      system: systemPrompt,
      user: `Gere um feedback para o usuário com base nos seguintes dados:
Tom: ${context.tone} (positive/warning/commander/strict)
Nível do usuário: ${context.level}
Método: ${context.method}
Bloco: ${context.blockNumber}
Problemas encontrados: ${JSON.stringify(context.issues || [])}
Métricas: ROI=${context.metrics?.roi}, CPA=${context.metrics?.cpa}, ROAS=${context.metrics?.roas}

Se o tom for "commander", seja direto e urgente. Se for "positive", celebre mas mantenha o foco.`
    };
  }

  if (type === 'validate') {
    return {
      system: systemPrompt,
      user: `O usuário ${context.passed ? 'passou' : 'não passou'} na validação do bloco ${context.blockNumber}.
Método: ${context.method}
Problemas: ${JSON.stringify(context.issues || [])}

Dê uma mensagem ${context.passed ? 'de parabéns e motivação para continuar' : 'explicando o que precisa melhorar, de forma clara e direta'}.`
    };
  }

  return { system: systemPrompt, user: 'Dê uma mensagem motivacional curta para o usuário.' };
}

async function callLLM(apiKey, prompt) {
  // Tentar usar a API OpenAI-compatível
  const baseUrl = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.LLM_MODEL || 'gpt-4.1-mini';

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ],
      max_tokens: 200,
      temperature: 0.7
    })
  });

  if (!response.ok) {
    throw new Error(`LLM API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return data.choices[0]?.message?.content || getFallbackResponse('feedback', { tone: 'positive' });
}

module.exports = {
  generateMentorResponse
};
