// Pacote piloto-rom (frente EBP do GestorPsi) — estado APÓS a extensão do
// motor (30/11): telas SCALE/ACCEPT, allowBlank (ROM-D2), itemRef (G5),
// summaryScore (G4), pipeline 'form' e _notas aceito (G7).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { validateExperimentDocument, validateTrialResult } from '@core/schema'
import type { ExperimentDocument } from '@core/schema'

const dir = new URL('../experiments/piloto-rom/', import.meta.url)
const raw = JSON.parse(readFileSync(new URL('experiment.json', dir), 'utf8')) as Record<string, unknown>
const doc = raw as unknown as ExperimentDocument
const notas = raw._notas as {
  status: string
  instrumento: string
  'marca-ext-GP': string
  'GAPS-resolvidos': Record<string, string>
  'GAPS-pendentes': Record<string, string>
}
const bloco = (name: string) => doc.experiment.blocks.find(b => b.name === name)!

describe('pacote piloto-rom (formulário-piloto EBP, motor estendido)', () => {
  it('G7 fechado: o documento COMPLETO (com _notas) valida', () => {
    const v = validateExperimentDocument(raw)
    expect(v.errors).toEqual([])
    expect(v.ok).toBe(true)
  })

  it('telas na ordem: abertura (ACCEPT) → perfil (CHOOSE) → phq9 (SCALE) → funcionalidade (TEXT) → gbo (SCALE) → contato (CHOOSE) → contato-livre (TEXT)', () => {
    expect(doc.experiment.blocks.map(b => [b.name, b.display.kind])).toEqual([
      ['abertura', 'ACCEPT'],
      ['perfil', 'CHOOSE'],
      ['phq9', 'SCALE'],
      ['phq9-funcionalidade', 'TEXT'],
      ['gbo', 'SCALE'],
      ['contato', 'CHOOSE'],
      ['contato-livre', 'TEXT'],
    ])
    expect(doc.experiment.participantPipeline).toBe('form')
    expect(doc.experiment.summaryScore).toEqual({ blockName: 'phq9', label: 'Escore de exemplo (PHQ-9, soma dos 9 itens)' })
  })

  it('perfil do avaliador [ext-GP]: tempo de experiência e abordagem, opcionais', () => {
    const b = bloco('perfil') as { instructionText?: string, trials: Array<{ stem: string, options: string[], tag: string, allowBlank?: boolean, multi?: boolean }> }
    expect(b.instructionText).toContain('Perfil do avaliador')
    expect(b.trials.map(t => t.tag)).toEqual(['perfil.experiencia', 'perfil.abordagem'])
    expect(b.trials[0]!.options).toEqual(['Menos de 2 anos', '2–5 anos', '5–10 anos', '10–20 anos', 'Mais de 20 anos'])
    expect(b.trials[1]!.options).toContain('TCC')
    expect(b.trials[1]!.options).toContain('Psicanálise')
    for (const t of b.trials) expect(t.allowBlank).toBe(true)
    expect(b.trials.every(t => t.multi !== true)).toBe(true)
  })

  it('contato [ext-GP]: opt-in de acompanhamento + nome e tema livres (opcionais)', () => {
    const c = bloco('contato') as { instructionText?: string, trials: Array<{ stem: string, options: string[], tag: string, allowBlank?: boolean }> }
    expect(c.instructionText).toContain('Tudo opcional')
    expect(c.trials[0]!.tag).toBe('contato.acompanhar')
    expect(c.trials[0]!.options).toEqual(['Sim, quero acompanhar', 'Por enquanto, não'])
    const cl = bloco('contato-livre') as { trials: Array<{ stem: string, tag: string, allowBlank?: boolean }> }
    expect(cl.trials.map(t => t.tag)).toEqual(['contato.nome', 'contato.assunto'])
    for (const t of [...c.trials, ...cl.trials]) expect(t.allowBlank).toBe(true)
  })

  it('abertura ACCEPT: contexto fictício + explicação dos dois projetos + natureza de validador + avisos', () => {
    const b = bloco('abertura') as { instructionText?: string, acceptLabel?: string, declineLabel?: string }
    expect(b.instructionText).toContain('formulário de EXEMPLO')
    expect(b.instructionText).toContain('dados fictícios')
    // pedido do ozp (30/11): o aceite explica os dois projetos e a natureza da participação
    expect(b.instructionText).toContain('Experimentos psicológicos com IA, em que a própria IA é o objeto de análise')
    expect(b.instructionText).toContain('juízes para calibrar as avaliações')
    expect(b.instructionText).toContain('Metodologias de avaliação de serviços psicológicos')
    expect(b.instructionText).toContain('não é uma pesquisa: você fornece referência de especialista — um validador ou um parâmetro')
    expect(b.instructionText).toContain('instrumento de rastreio/monitoramento')
    expect(b.instructionText).toContain('Não é teste psicológico nem diagnóstico')
    // SP-1: "teste psicológico" só aparece na negação explícita
    expect(b.instructionText!.match(/teste psicológico/g)).toHaveLength(1)
    expect(b.acceptLabel).toBe('Concordo e quero responder')
    expect(b.declineLabel).toBe('Sair')
  })

  it('phq9 SCALE: enunciado oficial, 9 itens 0–3 com 4 âncoras e allowBlank (ROM-D2)', () => {
    const b = bloco('phq9') as { instructionText?: string, trials: Array<{ stem: string, min: number, max: number, anchors: string[], allowBlank?: boolean, tag: string }> }
    expect(b.instructionText).toContain('Nas últimas 2 semanas, com que frequência você teve problema com:')
    expect(b.trials).toHaveLength(9)
    for (const t of b.trials) {
      expect(t.min).toBe(0)
      expect(t.max).toBe(3)
      expect(t.anchors).toEqual(['Nenhuma vez', 'Vários dias', 'Mais da metade dos dias', 'Quase todos os dias'])
      expect(t.allowBlank).toBe(true)
    }
    expect(b.trials.map(t => t.tag)).toEqual([
      'phq9.p01', 'phq9.p02', 'phq9.p03', 'phq9.p04', 'phq9.p05', 'phq9.p06', 'phq9.p07', 'phq9.p08', 'phq9.p09',
    ])
    expect(new Set(b.trials.map(t => t.stem)).size).toBe(9)
    expect(b.trials[0]!.stem).toContain('Pouco interesse ou pouco prazer')
    expect(b.trials[8]!.stem).toContain('Pensamentos de que você seria melhor morto')
  })

  it('funcionalidade: TEXT opcional (allowBlank), marcado como não pontuável', () => {
    const b = bloco('phq9-funcionalidade') as { instructionText?: string, trials: Array<{ stem: string, allowBlank?: boolean, tag: string }> }
    expect(b.instructionText).toContain('NÃO entra no escore')
    expect(b.trials[0]!.allowBlank).toBe(true)
    expect(b.trials[0]!.tag).toBe('phq9.func')
    expect(b.trials[0]!.stem).toContain('trabalho, cuidar das coisas em casa')
  })

  it('gbo SCALE: 3 metas fictícias 0–10, modo compacta, extremos ancorados, allowBlank', () => {
    const b = bloco('gbo') as { instructionText?: string, trials: Array<{ stem: string, min: number, max: number, anchors: string[], compacta?: boolean, tag: string }> }
    expect(b.instructionText).toContain('0 = pior possível')
    expect(b.instructionText).toContain('10 = totalmente alcançada')
    expect(b.trials.map(t => t.tag)).toEqual(['gbo.m1', 'gbo.m2', 'gbo.m3'])
    for (const t of b.trials) {
      expect(t.min).toBe(0)
      expect(t.max).toBe(10)
      expect(t.compacta).toBe(true)
      expect(t.allowBlank).toBe(true)
      expect(t.anchors[0]).toBe('Pior possível')
      expect(t.anchors[10]).toBe('Totalmente alcançada')
      expect(t.anchors.slice(1, 10).every(a => a === '')).toBe(true)
    }
  })

  it('fechamento: feedback com o aviso "não substitui julgamento clínico"', () => {
    expect(doc.feedback?.text).toContain('instrumento de rastreio/monitoramento')
    expect(doc.feedback?.text).toContain('Não substitui julgamento clínico; decisão é do profissional.')
    expect(doc.feedback?.text).toContain('registradas')
  })

  it('_notas: G1–G5 e G7 resolvidos; G6 parcial declarado', () => {
    expect(notas['GAPS-pendentes']['G6-saida-InstrumentoAplicado']).toContain('PARCIAL')
    for (const g of ['G1-aceite', 'G2-escala', 'G3-item-em-branco', 'G4-escore-e-brancos', 'G5-ordem-dos-itens', 'G7-submissao']) {
      expect(notas['GAPS-resolvidos'][g]).toContain('RESOLVIDO')
    }
    expect(notas.instrumento).toBe('PHQ-9 PT-BR · rascunho piloto')
    expect(notas['marca-ext-GP']).toContain('ROM-D2')
  })
})

describe('validação cruzada dos tipos novos (regressão dos gaps)', () => {
  it('summaryScore para bloco inexistente reprova', () => {
    const ruim = JSON.parse(JSON.stringify(raw)) as ExperimentDocument
    ruim.experiment.summaryScore = { blockName: 'inexistente', label: 'x' }
    expect(validateExperimentDocument(ruim).ok).toBe(false)
  })

  it('anchors com comprimento errado reprova', () => {
    const ruim = JSON.parse(JSON.stringify(raw)) as ExperimentDocument
    const phq9 = ruim.experiment.blocks.find(b => b.name === 'phq9') as { trials: Array<{ anchors: string[] }> }
    phq9.trials[0]!.anchors = ['Nenhuma vez']
    const v = validateExperimentDocument(ruim)
    expect(v.ok).toBe(false)
    expect(v.errors.join(' ')).toContain('anchors')
  })

  it('ingestão: value null sem itemRef reprova; com itemRef e exclusividade passa', () => {
    const brancoSemRef = { schemaVersion: 1, sessionId: 's1', respondentClass: 'human', trialSeq: 0, blockName: 'phq9', response: { value: null }, timing: { rtSampleMs: 0, rtComparisonMs: 10, trialMs: 10 } }
    expect(validateTrialResult(brancoSemRef).ok).toBe(false)
    const branco = { ...brancoSemRef, itemRef: 'phq9.p01' }
    const v = validateTrialResult(branco)
    expect(v.ok).toBe(true)
    const misto = { ...branco, response: { value: 2, text: 'não pode' } }
    expect(validateTrialResult(misto).ok).toBe(false)
    const respondido = { ...branco, response: { value: 2 } }
    expect(validateTrialResult(respondido).ok).toBe(true)
  })
})
