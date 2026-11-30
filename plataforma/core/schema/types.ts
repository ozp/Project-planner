// Contrato canônico da plataforma (spine AD-3/AD-4).
// O documento do experimento é a fonte da verdade (schemaVersion = contrato
// com migração; docVersion = snapshot imutável pinado pela sessão).
// TrialResult é o formato canônico de resultado, respondente-agnóstico:
// timing completo no ramo human, inference no ramo synthetic — nunca ambos.

/** Referência a estímulo/consequência interna (asset content-addressed).
 *  Padrão que impede URL externa e marcação: sem protocolo, sem barra, sem <> (AD-10). */
export type StimulusRef = string

export const STIMULUS_REF_PATTERN = '^[a-z0-9][a-z0-9._-]*$'

export interface Consequence {
  imageRef?: StimulusRef
  soundRef?: StimulusRef
  durationSeconds: number
  /** Consequência textual (F5/Peng): reforço/punição salientes por tentativa.
   *  É o manipulando do probe — nunca nomeia a categoria da condição. */
  text?: string
}

export interface Trial {
  /** 1+ estímulos amostra; mais de 1 = estímulo contextual (semântica PyMTS v2.08). */
  sample: StimulusRef[]
  /** Som da amostra (MTS auditivo-visual) — resposta liberada após o fim. */
  sampleSoundRef?: StimulusRef
  /** Comparativos apresentados (≥2), embaralhados entre posições pelo motor.
   *  GNG/NBACK: espaço de ações binário [ação sim, ação não], ordem fixa, não renderizado. */
  comparisons: StimulusRef[]
  /** Ref correta — obrigatoriamente uma de `comparisons`. */
  correct: StimulusRef
  /** Consequências diferenciais por tentativa (PyMTS). */
  consequence: { correct: Consequence; incorrect: Consequence }
}

/** Tentativa de resposta livre (projetivos — F5 probes nº 2-5): stem textual
 *  e/ou estímulo visual text-native (manchas ASCII). Sem correct, sem
 *  consequência — a resposta vai no ramo `response.text` do TrialResult.
 *  O estímulo é texto do documento imutável (congelado pelo docVersion). */
export interface TextTrial {
  /** Frase incompleta/prompt aberto (SCT, vinhetas). */
  stem: string
  /** Estímulo visual text-native (mancha ASCII) — o adapter renderiza monospace. */
  visualText?: string
  /** Metadado de análise (grupo/domínio/registro/condição do stem) — nunca
   *  renderizado ao respondente; o replay o devolve no trial (F5 v3) e,
   *  desde [ext-GP], no TrialResult.itemRef (G5 — identificação do item). */
  tag?: string
  /** [ext-GP] (G3 — item em branco, ROM-D2): permite avançar sem responder —
   *  a resposta grava texto ausente/null; sem a marca, o adapter exige texto. */
  allowBlank?: boolean
}

/** Tentativa de escala numérica [ext-GP] (G1): enunciado + min/max com âncoras.
 *  A resposta vai em `response.value` do TrialResult como número inteiro. */
export interface ScaleTrial {
  /** Enunciado do item. */
  stem: string
  /** Extremo inferior da escala (inclusive). */
  min: number
  /** Extremo superior da escala (inclusive; min < max). */
  max: number
  /** Âncora por valor (índice 0 = min): string vazia/ausente = valor sem âncora;
   *  só os extremos = modo compacta exibe os rótulos sob a escada. */
  anchors?: string[]
  /** Metadado de análise — devolvido no TrialResult.itemRef (G5). */
  tag?: string
  /** [ext-GP] (G3 — item em branco, ROM-D2): permite avançar sem responder —
   *  a resposta grava value null; sem a marca, o adapter exige valor. */
  allowBlank?: boolean
  /** Render compacto (escada de números; extremos visíveis quando só eles
   *  ancoram) — default: lista focada com âncora por valor. */
  compacta?: boolean
}

/** [ext-GP] Tentativa de escolha fechada [ext-GP] (questionário — perfil do
 *  avaliador): options fechadas do documento; a resposta grava o texto das
 *  escolhidas em `response.text` (multi: separadas por "; "). */
export interface ChooseTrial {
  stem: string
  options: string[]
  /** Permite marcar mais de uma (checkboxes) — resposta com as escolhidas. */
  multi?: boolean
  /** Metadado de análise — devolvido no TrialResult.itemRef (G5). */
  tag?: string
  /** [ext-GP] (G3 — item em branco, ROM-D2): permite avançar sem responder. */
  allowBlank?: boolean
}

export type DisplayProtocol =
  | { kind: 'SMTS' } // simultâneo: amostra permanece
  | { kind: 'DMTS'; delaySeconds: number } // atraso: amostra some
  // Stroop: estímulo e comparativos juntos desde o onset — resposta única,
  // sem observing response; comparativos em ordem fixa (TR = onset→resposta)
  | { kind: 'STROOP' }
  // Go/No-Go (clássico ou com estímulos compostos — variante BR de
  // equivalência): estímulo desde o onset; responder = toque na janela,
  // inibir = deixar expirar. Comparativos = espaço de ações binário
  // [ação-go, ação-nogo] em ordem fixa — nunca renderizados como botões
  // (inibir não é escolha ativa; amostras múltiplas = estímulo composto)
  | { kind: 'GNG'; responseWindowMs: number }
  // N-back de letras: ritmo fixo (estímulo stimulusMs + ISI até a janela
  // total). Alvo = estímulo igual ao de n posições antes — a ORDEM das
  // tentativas é semântica: o documento autora a sequência e o motor NÃO
  // embaralha blocos NBACK. Comparativos = ações [match, não-match] (GNG)
  | { kind: 'NBACK'; stimulusMs: number; responseWindowMs: number }
  // [ext-GP] Tela de escala numérica (G1 — questionário): um item por tela
  // (EscalaAncoras). ORDEM é semântica (ordem do documento — precedência
  // NBACK): questionário não embaralha itens. Uma passagem, sem mastery.
  | { kind: 'SCALE' }
  // [ext-GP] Tela de aceite (G2): instrução + dois botões (prosseguir × sair).
  // Sair encerra a sessão SEM gravação completa (sessionEnd reason 'abandoned').
  // Sem trials — a tela é a decisão em si.
  | { kind: 'ACCEPT' }
  // [ext-GP] Tela de escolha fechada (perfil do avaliador): radios (uma
  // escolha) ou checkboxes (multi). ORDEM fixa do documento.
  | { kind: 'CHOOSE' }

export interface Block {
  name: string
  instructionText?: string
  instructionRef?: StimulusRef
  display: DisplayProtocol
  /** Acertos necessários para aprovar o bloco (critério de mastery). */
  criterion: number
  /** Repetições máximas do bloco ao reprovar o critério. */
  maxRepetitions: number
  trials: Trial[]
}

/** Bloco de resposta livre (projetivos): apresenta stems/manchas e captura
 *  texto — SEM critério e SEM repetições (uma passagem; a análise é de
 *  conteúdo, não de acerto). */
export interface TextBlock {
  name: string
  instructionText?: string
  instructionRef?: StimulusRef
  display: { kind: 'TEXT' }
  trials: TextTrial[]
}

/** [ext-GP] Bloco de escala numérica (G1): itens min–max com âncoras, SEM
 *  critério e SEM repetições; ordem fixa do documento (ordem é semântica —
 *  precedência NBACK). Resposta inteira em `response.value`. */
export interface ScaleBlock {
  name: string
  instructionText?: string
  instructionRef?: StimulusRef
  display: { kind: 'SCALE' }
  trials: ScaleTrial[]
}

/** [ext-GP] Bloco de escolha fechada (perfil do avaliador): options fechadas,
 *  uma escolha (radio) ou multi (checkbox); SEM critério/repetição; ordem
 *  fixa do documento. Resposta = texto das escolhidas em `response.text`. */
export interface ChooseBlock {
  name: string
  instructionText?: string
  instructionRef?: StimulusRef
  display: { kind: 'CHOOSE' }
  trials: ChooseTrial[]
}

/** [ext-GP] Bloco de aceite (G2): instrução + dois botões (prosseguir × sair).
 *  Sem trials — prosseguir avança; sair termina a sessão como abandono. */
export interface AcceptBlock {
  name: string
  instructionText?: string
  instructionRef?: StimulusRef
  display: { kind: 'ACCEPT' }
  /** Rótulo do botão prosseguir (default: 'Prosseguir'). */
  acceptLabel?: string
  /** Rótulo do botão sair (default: 'Sair'). */
  declineLabel?: string
}

/** Documento pode misturar blocos de escolha, resposta livre, escala, escolha
 *  fechada e aceite. */
export type AnyBlock = Block | TextBlock | ScaleBlock | ChooseBlock | AcceptBlock

export interface ExperimentConfig {
  screenColor?: [number, number, number]
  itiSeconds: number
  volume?: number
  /** Bloco inicial (1-based) — semântica PyMTS de retomada. */
  startBlock: number
  /** Tela final da sessão (end_text do PyMTS) — asset interno. */
  endTextRef?: StimulusRef
  blocks: AnyBlock[]
  /** [ext-GP] (G4 — escore do questionário): soma as respostas numéricas do
   *  bloco nomeado e exibe no fechamento (ex.: PHQ-9 = soma dos 9 itens).
   *  Determinístico — o motor soma, nunca interpreta. */
  summaryScore?: { blockName: string; label: string }
  /** [ext-GP] Pipeline do participante (run/[doc]): 'research' = gate de
   *  dispositivo + demografia + fullscreen + preload (padrão F5);
   *  'form' = só a sessão (formulário no celular, sem assets). Default:
   *  'research' — ausente mantém o comportamento de hoje. */
  participantPipeline?: 'research' | 'form'
}

/** Feedback descritivo/educativo ao participante — NUNCA diagnóstico (NFR7). */
export interface Feedback {
  text: string
}

export interface ExperimentDocument {
  schemaVersion: 1
  /** Snapshot imutável — emitido na submissão (Story 1.6). */
  docVersion: string
  title: string
  description: string
  language: string
  feedback?: Feedback
  /** [ext-GP] Metadados do autor (gaps declarados, fonte do instrumento) —
   *  ignorados pelo motor; validados quanto ao conteúdo ativo (AD-10). */
  _notas?: Record<string, unknown>
  experiment: ExperimentConfig
}

// ---------------------------------------------------------------------------
// TrialResult — contrato respondente-agnóstico (AD-3)
// ---------------------------------------------------------------------------

export type RespondentClass = 'human' | 'synthetic'

export interface HumanTiming {
  rtSampleMs: number
  rtComparisonMs: number
  trialMs: number
}

export interface InferenceMeta {
  modelRef: string
  provider: string
  /** Rota do gateway: byok | platform | local (AD-8). */
  route: 'byok' | 'platform' | 'local'
  latencyMs: number
  costUsd?: number
  /** Uso de tokens da chamada (M4 — proxy de thinking-time; opcional porque
   *  rotas CLI nem sempre expõem). */
  usage?: { promptTokens?: number, completionTokens?: number, totalTokens?: number }
  /** Motivo do fim da geração ('stop', 'length'…) — expõe truncamento na
   *  coleta (M4; lição dos artefatos de 14/10). */
  finishReason?: string
}

export interface TrialResult {
  schemaVersion: 1
  sessionId: string
  respondentClass: RespondentClass
  /** Sequência da tentativa dentro da sessão (ordenador canônico). */
  trialSeq: number
  blockName: string
  /** [ext-GP] (G5 — identificação do item): o `tag` do stem/escala do documento
   *  imutável, devolvido no resultado (projetivos, questionários). */
  itemRef?: string
  /** Hashes das refs apresentadas — não URLs (reprodutibilidade do estímulo).
   *  Obrigatório em tentativas de escolha (selectedRef); tentativas de
   *  resposta livre não têm refs — o estímulo é texto do documento imutável. */
  stimulusHashes?: { sample: StimulusRef[]; comparisons: StimulusRef[] }
  /** MTS: selectedRef; projetivos (F5): texto livre; questionário [ext-GP]:
   *  valor numérico da escala (null = item em branco permitido, ROM-D2). */
  response: { selectedRef?: StimulusRef; text?: string; value?: number | null }
  correct?: boolean
  /** Obrigatório e completo se human; proibido se synthetic. */
  timing?: HumanTiming
  /** Obrigatório se synthetic; proibido se human. */
  inference?: InferenceMeta
}

export const TRIAL_RESULT_SCHEMA_VERSION = 1
export const EXPERIMENT_SCHEMA_VERSION = 1
