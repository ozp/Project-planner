// Motor procedural respondente-agnóstico (AD-2).
// Executa blocos com critério de mastery, repetições e re-embaralhamento com
// seed registrada. Adapters apenas renderizam estímulos (EngineEvent) e
// devolvem a resposta do respondente (respond). Sem HTTP, DOM, clock ou LLM.
// [ext-GP] Blocos SCALE (questionário — ordem fixa, uma passagem, allowBlank)
// e ACCEPT (aceite de dois botões; sair = abandono sem gravação completa).
import type { ChooseTrial, DisplayProtocol, ExperimentDocument, ScaleTrial, StimulusRef, TextTrial, Trial } from '../schema'
import { mulberry32, shuffled } from './prng'

export interface PresentedTrial {
  /** Tentativa do documento (inclui `correct` — o adapter NÃO decide acerto). */
  trial: Readonly<Trial>
  /** Comparativos na ordem de apresentação (posições embaralhadas nesta tentativa). */
  comparisonOrder: readonly StimulusRef[]
  /** Protocolo do bloco (SMTS ou DMTS com delay) — o adapter faseia a apresentação. */
  display: DisplayProtocol
  /** Sequência global da tentativa na sessão — casa com TrialResult.trialSeq. */
  trialSeq: number
  blockName: string
}

export interface PresentedTextTrial {
  /** Tentativa de resposta livre (projetivos — F5 probes nº 2-5): stem e/ou mancha ASCII. */
  trial: Readonly<TextTrial>
  display: { kind: 'TEXT' }
  /** Sequência global da tentativa na sessão — casa com TrialResult.trialSeq. */
  trialSeq: number
  blockName: string
}

/** [ext-GP] (G1 — questionário): item de escala apresentado na ordem fixa do documento. */
export interface PresentedScaleTrial {
  trial: Readonly<ScaleTrial>
  display: { kind: 'SCALE' }
  trialSeq: number
  blockName: string
}

/** [ext-GP] (perfil do avaliador): item de escolha fechada apresentado na ordem fixa do documento. */
export interface PresentedChooseTrial {
  trial: Readonly<ChooseTrial>
  display: { kind: 'CHOOSE' }
  trialSeq: number
  blockName: string
}

export type EngineEvent =
  | { kind: 'blockStart'; blockName: string; repetition: number }
  | { kind: 'instruction'; blockName: string; instructionText?: string; instructionRef?: string }
  | { kind: 'trial'; presentation: PresentedTrial }
  | { kind: 'textTrial'; presentation: PresentedTextTrial }
  | { kind: 'scaleTrial'; presentation: PresentedScaleTrial }
  | { kind: 'chooseTrial'; presentation: PresentedChooseTrial }
  | { kind: 'acceptScreen'; blockName: string; instructionText?: string; instructionRef?: string; acceptLabel?: string; declineLabel?: string }
  | { kind: 'blockEnd'; blockName: string; passed: boolean; correct: number; total: number; repetition: number }
  | { kind: 'sessionEnd'; reason: 'completed' | 'maxRepetitions' | 'abandoned' }

/**
 * Máquina de estados do experimento.
 *
 * Uso: `next()` entrega o próximo evento de apresentação; quando o evento é
 * `trial`, o adapter coleta a resposta e devolve via `respond(selectedRef)`;
 * quando é `textTrial` (projetivos), devolve via `respondText(texto)`; quando
 * é `scaleTrial` [ext-GP], devolve via `respondValue(valor|null)`; quando é
 * `acceptScreen` [ext-GP], devolve via `accept()` — ou encerra com `abandon()`.
 * `respond`/`respondText`/`respondValue` só são válidos sobre a tentativa
 * pendente do tipo correspondente; `next` só avança quando não há tentativa
 * pendente. Eventos `blockEnd`/`sessionEnd` são terminais de passo — `next()`
 * após `sessionEnd` lança (a sessão acabou).
 */
export class MtsEngine {
  readonly seed: number

  private readonly doc: ExperimentDocument
  private readonly rand: () => number

  private blockIndex: number // índice em doc.experiment.blocks
  private repetition = 1
  private blockCorrect = 0
  private blockTotal = 0
  private queue: readonly (Trial | TextTrial | ScaleTrial | ChooseTrial)[] = [] // linhas da passagem atual (embaralhadas)
  private pending:
    | { kind: 'choice'; trial: Readonly<Trial> }
    | { kind: 'text'; trial: Readonly<TextTrial> }
    | { kind: 'scale'; trial: Readonly<ScaleTrial> }
    | { kind: 'choose'; trial: Readonly<ChooseTrial> }
    | { kind: 'accept'; blockName: string }
    | null = null
  private trialSeq = -1
  private lastEvent: EngineEvent['kind'] | null = null
  private finished = false
  private afterBlockEnd: 'advance' | 'repeat' | 'finish-max' | 'finish-done' | null = null

  constructor(doc: ExperimentDocument, seed: number) {
    this.doc = doc
    this.seed = seed
    this.rand = mulberry32(seed)
    this.blockIndex = doc.experiment.startBlock - 1
  }

  /** Contexto global da sessão (o adapter aplica: cor de fundo, ITI, volume, tela final). */
  get context(): Readonly<ExperimentDocument['experiment']> {
    return this.doc.experiment
  }

  next(): EngineEvent {
    if (this.finished) throw new Error('engine: sessão encerrada — next() após sessionEnd')
    if (this.pending) throw new Error('engine: trial pendente — chame respond()/respondText() antes de next()')

    // decisão pendente de um blockEnd anterior
    if (this.lastEvent === 'blockEnd') {
      const decision = this.afterBlockEnd
      this.afterBlockEnd = null
      if (decision === 'finish-max') {
        this.finished = true
        // PyMTS: ao esgotar repetições a sessão termina (retomada via startBlock)
        return { kind: 'sessionEnd', reason: 'maxRepetitions' }
      }
      if (decision === 'finish-done') {
        this.finished = true
        return { kind: 'sessionEnd', reason: 'completed' }
      }
      if (decision === 'advance') {
        this.blockIndex += 1
        this.repetition = 1
      } else {
        this.repetition += 1
      }
    }

    const block = this.doc.experiment.blocks[this.blockIndex]!

    if (this.lastEvent === null || this.lastEvent === 'blockEnd') {
      // início de passagem do bloco: (re)embaralha as linhas — EXCETO NBACK
      // (ordem é semântica: alvo = estímulo igual ao de n posições antes) e
      // EXCETO SCALE [ext-GP] (a ordem do questionário é semântica — mesmo
      // princípio) e ACCEPT [ext-GP] (sem tentativas). Blocos TEXT embaralham:
      // reduz efeito de ordem dos stems, reproduzível pela seed.
      if (block.display.kind === 'ACCEPT') this.queue = []
      else if (block.display.kind === 'NBACK' || block.display.kind === 'SCALE' || block.display.kind === 'CHOOSE') this.queue = block.trials
      else this.queue = shuffled(block.trials, this.rand)
      this.blockCorrect = 0
      this.blockTotal = 0
      this.lastEvent = 'blockStart'
      return { kind: 'blockStart', blockName: block.name, repetition: this.repetition }
    }

    if (this.lastEvent === 'blockStart' && (block.instructionText || block.instructionRef)) {
      this.lastEvent = 'instruction'
      return {
        kind: 'instruction',
        blockName: block.name,
        instructionText: block.instructionText,
        instructionRef: block.instructionRef,
      }
    }

    // [ext-GP] (G2) ACCEPT: a tela é a decisão em si — prosseguir (accept())
    // encerra a passagem; sair (abandon()) termina a sessão como abandono
    if (block.display.kind === 'ACCEPT' && this.lastEvent !== 'acceptScreen') {
      this.pending = { kind: 'accept', blockName: block.name }
      this.lastEvent = 'acceptScreen'
      return {
        kind: 'acceptScreen',
        blockName: block.name,
        instructionText: block.instructionText,
        instructionRef: block.instructionRef,
        acceptLabel: block.acceptLabel,
        declineLabel: block.declineLabel,
      }
    }

    const nextTrial = this.queue[this.blockTotal]
    if (nextTrial) {
      this.trialSeq += 1
      if ('min' in nextTrial) {
        // [ext-GP] (G1) item de escala — ordem fixa, uma passagem
        this.pending = { kind: 'scale', trial: nextTrial }
        this.lastEvent = 'scaleTrial'
        return {
          kind: 'scaleTrial',
          presentation: {
            trial: nextTrial,
            display: { kind: 'SCALE' },
            trialSeq: this.trialSeq,
            blockName: block.name,
          },
        }
      }
      if ('options' in nextTrial) {
        // [ext-GP] (perfil do avaliador) item de escolha fechada — ordem fixa
        this.pending = { kind: 'choose', trial: nextTrial }
        this.lastEvent = 'chooseTrial'
        return {
          kind: 'chooseTrial',
          presentation: {
            trial: nextTrial,
            display: { kind: 'CHOOSE' },
            trialSeq: this.trialSeq,
            blockName: block.name,
          },
        }
      }
      if ('stem' in nextTrial) {
        this.pending = { kind: 'text', trial: nextTrial }
        this.lastEvent = 'textTrial'
        return {
          kind: 'textTrial',
          presentation: {
            trial: nextTrial,
            display: { kind: 'TEXT' },
            trialSeq: this.trialSeq,
            blockName: block.name,
          },
        }
      }
      this.pending = { kind: 'choice', trial: nextTrial }
      this.lastEvent = 'trial'
      return {
        kind: 'trial',
        presentation: {
          trial: nextTrial,
          // Stroop mantém os comparativos na ordem do documento: mapeamento de
          // resposta estável entre tentativas é requisito de TR limpo. GNG e
          // NBACK idem — comparativos são o espaço de ações [sim, não] fixo
          comparisonOrder: block.display.kind === 'STROOP' || block.display.kind === 'GNG' || block.display.kind === 'NBACK'
            ? nextTrial.comparisons
            : shuffled(nextTrial.comparisons, this.rand),
          display: block.display,
          trialSeq: this.trialSeq,
          blockName: block.name,
        },
      }
    }

    // passagem esgotada: emite blockEnd e agenda a decisão (o dado do bloco é científico)
    this.lastEvent = 'blockEnd'
    const lastBlock = this.blockIndex === this.doc.experiment.blocks.length - 1
    // [ext-GP] SCALE/ACCEPT/CHOOSE: uma passagem — questionário e aceite
    const onePass = block.display.kind === 'TEXT' || block.display.kind === 'SCALE' || block.display.kind === 'CHOOSE' || block.display.kind === 'ACCEPT'
    const passed = onePass || this.blockCorrect >= block.criterion
    this.afterBlockEnd = onePass
      ? (lastBlock ? 'finish-done' : 'advance')
      : passed
        ? (lastBlock ? 'finish-done' : 'advance')
        : (this.repetition >= block.maxRepetitions ? 'finish-max' : 'repeat')
    return {
      kind: 'blockEnd',
      blockName: block.name,
      passed,
      correct: this.blockCorrect,
      total: this.blockTotal,
      repetition: this.repetition,
    }
  }

  /** Registra a resposta do respondente para o trial pendente e computa o acerto. */
  respond(selectedRef: StimulusRef): boolean {
    const trial = this.pending
    if (!trial) throw new Error('engine: respond() sem trial pendente')
    if (trial.kind !== 'choice') throw new Error('engine: respond() sobre tentativa de texto — use respondText()')
    const correct = selectedRef === trial.trial.correct
    if (correct) this.blockCorrect += 1
    this.blockTotal += 1
    this.pending = null
    return correct
  }

  /** Registra a resposta livre (projetivos) — sem acerto, sem consequência. */
  respondText(_text: string): void {
    const trial = this.pending
    if (!trial) throw new Error('engine: respondText() sem trial pendente')
    if (trial.kind !== 'text') throw new Error('engine: respondText() sobre tentativa de escolha — use respond()')
    this.blockTotal += 1
    this.pending = null
  }

  /** [ext-GP] (G1/G3) Registra a resposta numérica do questionário — null só
   *  com allowBlank (ROM-D2); valor precisa ser inteiro dentro da escala. */
  respondValue(value: number | null): void {
    const trial = this.pending
    if (!trial) throw new Error('engine: respondValue() sem trial pendente')
    if (trial.kind !== 'scale') throw new Error('engine: respondValue() sobre tentativa não-escala — use respond()/respondText()')
    if (value === null) {
      if (!trial.trial.allowBlank) throw new Error(`engine: item "${trial.trial.stem}" sem allowBlank exige valor — null proibido`)
    } else {
      if (!Number.isInteger(value) || value < trial.trial.min || value > trial.trial.max) {
        throw new Error(`engine: valor ${value} fora da escala ${trial.trial.min}–${trial.trial.max} (inteiro)`)
      }
    }
    this.blockTotal += 1
    this.pending = null
  }

  /** [ext-GP] (perfil do avaliador) Registra a escolha fechada — texto das
   *  escolhidas (multi: "; "-separado); null só com allowBlank (ROM-D2). */
  respondChoice(text: string | null): void {
    const trial = this.pending
    if (!trial) throw new Error('engine: respondChoice() sem trial pendente')
    if (trial.kind !== 'choose') throw new Error('engine: respondChoice() sobre tentativa não-CHOOSE')
    if (text === null) {
      if (!trial.trial.allowBlank) throw new Error(`engine: item "${trial.trial.stem}" sem allowBlank exige escolha — null proibido`)
    } else {
      if (text.trim().length === 0) throw new Error('engine: escolha vazia e sem allowBlank')
    }
    this.blockTotal += 1
    this.pending = null
  }

  /** [ext-GP] (G2) Registra o aceite — o próximo next() encerra a passagem do bloco. */
  accept(): void {
    const pending = this.pending
    if (!pending) throw new Error('engine: accept() sem acceptScreen pendente')
    if (pending.kind !== 'accept') throw new Error('engine: accept() sobre pendente de outro tipo')
    this.pending = null
  }

  /** [ext-GP] (G2) Sair no aceite: encerra a sessão como abandono (reason
   *  'abandoned'). O adapter chama onFinish com esse reason — next() lança. */
  abandon(): void {
    this.finished = true
    this.pending = null
  }
}
