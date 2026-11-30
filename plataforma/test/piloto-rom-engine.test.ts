// Motor × piloto-rom [ext-GP]: ACCEPT → SCALE (ordem fixa, respondValue com
// range/allowBlank) → TEXT allowBlank → SCALE → sessionEnd 'completed'.
// O motor é puro — sem DOM, sem rede: a jornada inteira corre no teste.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MtsEngine } from '@core/engine/engine'
import type { ExperimentDocument, TrialResult } from '@core/schema'

const doc = JSON.parse(
  readFileSync(new URL('../experiments/piloto-rom/experiment.json', import.meta.url), 'utf8'),
) as ExperimentDocument

const jornada = (): { evs: Array<{ kind: string }>, results: TrialResult[], reason: string } => {
  const engine = new MtsEngine(doc, 42)
  const evs: Array<{ kind: string }> = []
  const resultados: TrialResult[] = []
  for (;;) {
    const ev = engine.next()
    evs.push({ kind: ev.kind })
    if (ev.kind === 'sessionEnd') return { evs, results: resultados, reason: ev.reason }
    if (ev.kind === 'instruction' || ev.kind === 'blockStart' || ev.kind === 'blockEnd') continue
    if (ev.kind === 'acceptScreen') { engine.accept(); continue }
    const timing = { rtSampleMs: 0, rtComparisonMs: 10, trialMs: 10 }
    if (ev.kind === 'chooseTrial') {
      // perfil/contato: responde a primeira opção (jornada sintética)
      engine.respondChoice(ev.presentation.trial.options[0]!)
      resultados.push({
        schemaVersion: 1, sessionId: 's-test', respondentClass: 'human',
        trialSeq: ev.presentation.trialSeq, blockName: ev.presentation.blockName,
        itemRef: ev.presentation.trial.tag, response: { text: ev.presentation.trial.options[0]! }, timing,
      })
      continue
    }
    if (ev.kind === 'textTrial') {
      engine.respondText('')
      resultados.push({
        schemaVersion: 1, sessionId: 's-test', respondentClass: 'human',
        trialSeq: ev.presentation.trialSeq, blockName: ev.presentation.blockName,
        itemRef: ev.presentation.trial.tag, response: {}, timing,
      })
      continue
    }
    if (ev.kind === 'scaleTrial') {
      // PHQ-9 responde 1 (9 × 1 = escore 9); GBO responde 5
      const valor = ev.presentation.blockName === 'phq9' ? 1 : 5
      engine.respondValue(valor)
      resultados.push({
        schemaVersion: 1, sessionId: 's-test', respondentClass: 'human',
        trialSeq: ev.presentation.trialSeq, blockName: ev.presentation.blockName,
        itemRef: ev.presentation.trial.tag, response: { value: valor },
        timing: { rtSampleMs: 0, rtComparisonMs: 10, trialMs: 10 },
      })
      continue
    }
    if (ev.kind === 'trial') engine.respond(ev.presentation.trial.comparisons[0]!)
  }
  return { evs, results: resultados, reason }
}

describe('engine × piloto-rom [ext-GP] (ACCEPT + SCALE + TEXT allowBlank)', () => {
  it('jornada completa: aceite → 9 escalas ordem fixa → texto em branco → 3 escalas → completed', () => {
    const { evs, results, reason } = jornada()
    // ordem dos eventos (chave: a ordem dos itens é SEMÂNTICA — sem embaralhar)
    const kinds = evs.map(e => e.kind)
    expect(kinds[0]).toBe('blockStart')
    expect(kinds).toContain('acceptScreen')
    expect(kinds).toContain('instruction')
    // o primeiro SCALE é o p01 (ordem fixa do documento)
    const escalas = evs.filter(e => e.kind === 'scaleTrial').length
    expect(escalas).toBe(12) // 9 PHQ-9 + 3 GBO
    // resultados: itemRef carrega o tag do documento (G5) e a sequência é contínua
    expect(results.map(r => r.itemRef).filter(Boolean)).toContain('phq9.p01')
    expect(results.map(r => r.trialSeq).every((v, i) => v === i)).toBe(true)
    // G5 — ordem fixa do documento: perfil, p01..p09, funcionalidade, m1..m3, contato (sem shuffle)
    expect(results.filter(r => r.itemRef).map(r => r.itemRef)).toEqual([
      'perfil.experiencia', 'perfil.abordagem',
      'phq9.p01', 'phq9.p02', 'phq9.p03', 'phq9.p04', 'phq9.p05', 'phq9.p06', 'phq9.p07', 'phq9.p08', 'phq9.p09',
      'phq9.func', 'gbo.m1', 'gbo.m2', 'gbo.m3',
      'contato.acompanhar', 'contato.nome', 'contato.assunto',
    ])
    // brancos: funcionalidade (response {} sem text/value) + escalas com valor
    expect(results.find(r => r.itemRef === 'phq9.func')!.response).toEqual({})
    expect(reason).toBe('completed')
  })

  it('respondValue: fora do range e não-inteiro lançam; null só com allowBlank', () => {
    const engine = new MtsEngine(doc, 42)
    for (;;) {
      const ev = engine.next()
      if (ev.kind === 'scaleTrial') break
      if (ev.kind === 'acceptScreen') engine.accept()
      if (ev.kind === 'chooseTrial') engine.respondChoice(ev.presentation.trial.options[0]!)
    }
    expect(() => engine.respondValue(4)).toThrow(/escala 0–3/)
    expect(() => engine.respondValue(1.5)).toThrow(/inteiro/)
    // o p01 TEM allowBlank: null é aceito
    expect(() => engine.respondValue(null)).not.toThrow()
  })

  it('accept(): sair = abandon() — next() lança (sessão acabou sem sessionEnd)', () => {
    const engine = new MtsEngine(doc, 42)
    engine.next() // blockStart abertura
    while (engine.next().kind !== 'acceptScreen') { /* instrução */ }
    engine.abandon()
    expect(() => engine.next()).toThrow(/sessão encerrada/)
  })
})
