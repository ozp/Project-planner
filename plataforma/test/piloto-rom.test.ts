// Esqueleto do formulário-piloto ROM (frente EBP do GestorPsi —
// calibracao-roteiro.md § Formulário-piloto; spec-rom-mbc.md SP-1..SP-12).
// O motor ainda não tem telas de questionário (aceite de dois botões, escala
// numérica, item em branco, escore): o CONTEÚDO segue o schema em vigor e o
// ÚNICO desvio é o bloco _notas — este teste vigia exatamente isso (G7).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { validateExperimentDocument } from '@core/schema'
import type { ExperimentDocument, TextBlock } from '@core/schema'

const dir = new URL('../experiments/piloto-rom/', import.meta.url)
const raw = JSON.parse(readFileSync(new URL('experiment.json', dir), 'utf8')) as Record<string, unknown>
const doc = raw as unknown as ExperimentDocument
const notas = raw._notas as {
  status: string
  instrumento: string
  'marca-ext-GP': string
  GAPS: Record<string, string>
}
const { _notas, ...docSemNotas } = raw
const block = (name: string): TextBlock =>
  doc.experiment.blocks.find(b => b.name === name) as TextBlock
const trialsOf = (name: string) => block(name).trials as Array<{ stem: string, tag?: string }>

describe('pacote piloto-rom (esqueleto do formulário-piloto EBP)', () => {
  it('conteúdo segue o schema atual — o único desvio é _notas (não submetível: G7)', () => {
    const semNotas = validateExperimentDocument(docSemNotas)
    expect(semNotas.errors).toEqual([])
    expect(semNotas.ok).toBe(true)
    // vigia do gap: com _notas o documento É rejeitado (additionalProperties: false
    // — o ajv aponta a raiz "/" sem nomear o campo; o que vigia é a própria falha)
    const completo = validateExperimentDocument(raw)
    expect(completo.ok).toBe(false)
    expect(completo.errors.join(' ')).toContain('must NOT have additional properties')
  })

  it('telas na ordem a–d: abertura → phq9 → funcionalidade → gbo → fechamento', () => {
    expect(doc.experiment.blocks.map(b => b.name)).toEqual([
      'abertura', 'phq9', 'phq9-funcionalidade', 'gbo', 'fechamento',
    ])
    for (const b of doc.experiment.blocks) expect(b.display.kind).toBe('TEXT')
  })

  it('abertura: contexto fictício + aviso de rastreio/não diagnóstico + aceite [ext-GP]', () => {
    const b = block('abertura')
    expect(b.instructionText).toContain('formulário de EXEMPLO')
    expect(b.instructionText).toContain('dados fictícios')
    expect(b.instructionText).toContain('instrumento de rastreio/monitoramento')
    expect(b.instructionText).toContain('Não é teste psicológico nem diagnóstico')
    const aceite = trialsOf('abertura')
    expect(aceite).toHaveLength(1)
    expect(aceite[0]!.tag).toBe('abertura.aceite[ext-GP]')
    // SP-1: "teste psicológico" só aparece na negação explícita
    expect(b.instructionText!.match(/teste psicológico/g)).toHaveLength(1)
  })

  it('phq9: enunciado oficial + 4 âncoras 0–3; 9 itens com tags p01..p09 [ext-GP]', () => {
    const b = block('phq9')
    expect(b.instructionText).toContain('Nas últimas 2 semanas, com que frequência você teve problema com:')
    for (const a of ['Nenhuma vez', 'Vários dias', 'Mais da metade dos dias', 'Quase todos os dias']) {
      expect(b.instructionText).toContain(a)
    }
    const ts = trialsOf('phq9')
    expect(ts).toHaveLength(9)
    expect(ts.map(t => t.tag)).toEqual([
      'phq9.p01.0-3[ext-GP]', 'phq9.p02.0-3[ext-GP]', 'phq9.p03.0-3[ext-GP]',
      'phq9.p04.0-3[ext-GP]', 'phq9.p05.0-3[ext-GP]', 'phq9.p06.0-3[ext-GP]',
      'phq9.p07.0-3[ext-GP]', 'phq9.p08.0-3[ext-GP]', 'phq9.p09.0-3[ext-GP]',
    ])
    // stems oficiais: um por item, sem repetição
    expect(new Set(ts.map(t => t.stem)).size).toBe(9)
    expect(ts[0]!.stem).toContain('Pouco interesse ou pouco prazer')
    expect(ts[8]!.stem).toContain('Pensamentos de que você seria melhor morto')
  })

  it('funcionalidade: texto curto, marcado como não pontuável', () => {
    const ts = trialsOf('phq9-funcionalidade')
    expect(ts).toHaveLength(1)
    expect(ts[0]!.tag).toBe('phq9.func.texto-nao-pontuavel[ext-GP]')
    expect(ts[0]!.stem).toContain('trabalho, cuidar das coisas em casa')
    expect(block('phq9-funcionalidade').instructionText).toContain('NÃO entra no escore')
  })

  it('gbo: 3 metas fictícias 0–10 com âncoras nos extremos', () => {
    const b = block('gbo')
    expect(b.instructionText).toContain('0 = pior possível')
    expect(b.instructionText).toContain('10 = totalmente alcançada')
    expect(b.instructionText).toContain('nota de 0 a 10')
    const ts = trialsOf('gbo')
    expect(ts.map(t => t.tag)).toEqual(['gbo.m1.0-10[ext-GP]', 'gbo.m2.0-10[ext-GP]', 'gbo.m3.0-10[ext-GP]'])
    expect(ts.map(t => t.stem)).toEqual([
      'Meta 1: dormir melhor', 'Meta 2: manter minha rotina', 'Meta 3: me relacionar melhor com as pessoas próximas',
    ])
  })

  it('fechamento: aviso "não substitui julgamento clínico" + confirmação de gravação', () => {
    expect(block('fechamento').instructionText).toContain('instrumento de rastreio/monitoramento')
    expect(block('fechamento').instructionText).toContain('Não substitui julgamento clínico; decisão é do profissional.')
    expect(doc.feedback?.text).toContain('registradas')
  })

  it('[ext-GP] marca os itens que devem aceitar branco (ROM-D2): 14 de 15 trials', () => {
    const todos = doc.experiment.blocks.flatMap(b => b.trials as Array<{ tag?: string }>)
    expect(todos).toHaveLength(15) // aceite + 9 itens + funcionalidade + 3 metas + confirmação
    expect(todos.filter(t => t.tag?.includes('[ext-GP]'))).toHaveLength(14)
    expect(todos.filter(t => !t.tag?.includes('[ext-GP]')).map(t => t.tag)).toEqual(['fechamento.fim'])
  })

  it('_notas grita os gaps (G1–G7) e declara instrumento+versão', () => {
    expect(Object.keys(notas.GAPS)).toEqual([
      'G1-aceite', 'G2-escala', 'G3-item-em-branco', 'G4-escore-e-brancos',
      'G5-ordem-dos-itens', 'G6-saida-InstrumentoAplicado', 'G7-submissao',
    ])
    expect(notas.instrumento).toBe('PHQ-9 PT-BR · rascunho piloto')
    expect(notas['marca-ext-GP']).toContain('ROM-D2')
    expect(notas.GAPS['G3-item-em-branco']).toContain('minLength 1')
    expect(notas.GAPS['G4-escore-e-brancos']).toContain('soma dos 9 itens, 0–27')
    expect(notas.GAPS['G6-saida-InstrumentoAplicado']).toContain('InstrumentoAplicado')
    expect(notas.GAPS['G6-saida-InstrumentoAplicado']).toContain('data_hora com fuso')
  })
})
