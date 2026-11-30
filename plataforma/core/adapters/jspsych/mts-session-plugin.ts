// Plugin jsPsych 8 de SESSÃO MTS (AD-2): dirige o MtsEngine (next/respond)
// e renderiza as fases — sample (observing response + som opcional) →
// delay DMTS → comparativos → consequência diferencial → ITI.
// Zero chamadas de rede entre trials (AD-7): áudios e imagens vêm do
// preload inicial; só há rede no POST final do batch.
import { ParameterType } from 'jspsych'
import type { JsPsych, JsPsychPlugin, TrialType } from 'jspsych'
import type { MtsEngine, EngineEvent  } from '../../engine/engine'
import type { ExperimentDocument, StimulusRef, TrialResult } from '../../schema'
import { BatchBuilder } from './batch'

interface MtsSessionParams {
  engine: MtsEngine
  document: ExperimentDocument
  sessionId: string
  assetBase: string
  /** Resolução custom de ref→URL (docs submetidos: /api/assets/<ref>; default: assetBase+ref). */
  resolveAsset?: (ref: StimulusRef) => string
  /** Fim da sessão — a página envia o batch. */
  onFinish?: (batch: BatchBuilder, reason: string) => void
}

export class MtsSessionPlugin implements JsPsychPlugin<MtsSessionParams> {
  static info = {
    name: 'mts-session',
    version: '0.1.0',
    parameters: {
      engine: { type: ParameterType.OBJECT, default: undefined },
      document: { type: ParameterType.OBJECT, default: undefined },
      sessionId: { type: ParameterType.STRING, default: undefined },
      assetBase: { type: ParameterType.STRING, default: '/stimuli/' },
      resolveAsset: { type: ParameterType.FUNCTION, default: undefined },
      onFinish: { type: ParameterType.FUNCTION, default: undefined },
    },
    data: {
      session_summary: { type: ParameterType.OBJECT },
    },
  } as const

  constructor(public jsPsych: JsPsych) {}

  async trial(display: HTMLElement, trial: TrialType<typeof this>) {
    const { engine, document: doc, sessionId, assetBase, resolveAsset, onFinish } = trial
    const batch = new BatchBuilder(sessionId)
    const rgb = doc.experiment.screenColor ?? [0, 0, 0]
    const bg = rgb.join(', ')
    // luminância decide a cor do texto (Stroop usa fundo claro, MTS escuro)
    const fg = 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]! > 128 ? '#111' : '#eee'
    display.innerHTML = `<div id="mts-stage" style="background: rgb(${bg}); color: ${fg}; min-height: 90vh; display: flex; align-items: center; justify-content: center; flex-direction: column; user-select: none;"></div>`
    const stage = display.querySelector<HTMLElement>('#mts-stage')!

    const assetUrl = (ref: StimulusRef): string => resolveAsset ? resolveAsset(ref) : `${assetBase}${ref}`
    const img = (ref: StimulusRef, size = 160): string =>
      `<img src="${assetUrl(ref)}" alt="" draggable="false" style="width:${size}px;height:${size}px;object-fit:contain;">`
    const audio = (ref: StimulusRef): HTMLAudioElement => {
      const a = new window.Audio(assetUrl(ref))
      a.volume = doc.experiment.volume ?? 0.5
      return a
    }
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
    const clickOn = (el: HTMLElement) => new Promise<void>(r => el.addEventListener('click', () => r(), { once: true }))

    try {
      for (;;) {
        const ev: EngineEvent = engine.next()
        if (ev.kind === 'sessionEnd') {
          const reason = ev.reason
          // [ext-GP] (G4) escore determinístico do questionário: soma das
          // respostas numéricas do bloco nomeado + itens em branco (ROM-D2)
          let scoreLine = ''
          if (doc.experiment.summaryScore) {
            const { blockName, label } = doc.experiment.summaryScore
            const doBloco = batch.build().results.filter(r => r.blockName === blockName)
            const valores = doBloco.map(r => r.response.value).filter((v): v is number => typeof v === 'number')
            const brancos = doBloco.length - valores.length
            const soma = valores.reduce((a, v) => a + v, 0)
            scoreLine = `<p style="font-size:1.15rem">${label}: ${soma}${brancos > 0 ? ` · itens em branco: ${brancos}` : ''}</p>`
          }
          // tela final (AD-9 endTextRef) + encerra
          const endRef = doc.experiment.endTextRef
          stage.innerHTML = endRef
            ? `<div>${img(endRef, 320)}</div>${scoreLine}`
            : `<p style="font-size:1.4rem">${doc.feedback?.text ?? 'Sessão concluída.'}</p>${scoreLine}`
          onFinish?.(batch, reason)
          this.jsPsych.finishTrial({ session_summary: { reason, trials: batch.size } })
          return
        }
        if (ev.kind === 'instruction') {
          stage.innerHTML = `
            <div style="max-width:640px;text-align:center;font-size:1.15rem;line-height:1.6">
              ${ev.instructionRef ? img(ev.instructionRef, 260) : (ev.instructionText ?? '')}
              <p><button id="mts-go" style="font-size:1.1rem;padding:.6rem 2rem">Continuar</button></p>
            </div>`
          await clickOn(stage.querySelector<HTMLElement>('#mts-go')!)
          continue
        }
        if (ev.kind === 'acceptScreen') {
          // [ext-GP] (G2) aceite de dois botões: prosseguir avança; sair encerra
          // a sessão como abandono — sem gravação completa (ROM-D2/LGPD)
          stage.innerHTML = `
            <div style="max-width:640px;text-align:center;font-size:1.15rem;line-height:1.6">
              ${ev.instructionRef ? img(ev.instructionRef, 260) : (ev.instructionText ?? '')}
              <p style="display:flex;gap:16px;justify-content:center;margin-top:16px">
                <button id="accept-go" style="font-size:1.1rem;padding:.6rem 1.6rem">${ev.acceptLabel ?? 'Prosseguir'}</button>
                <button id="accept-out" style="font-size:1.1rem;padding:.6rem 1.6rem">${ev.declineLabel ?? 'Sair'}</button>
              </p>
            </div>`
          const fim = await new Promise<'go' | 'out'>(resolve => {
            stage.querySelector<HTMLElement>('#accept-go')!.addEventListener('click', () => resolve('go'), { once: true })
            stage.querySelector<HTMLElement>('#accept-out')!.addEventListener('click', () => resolve('out'), { once: true })
          })
          if (fim === 'out') {
            engine.abandon()
            onFinish?.(batch, 'abandoned')
            this.jsPsych.finishTrial({ session_summary: { reason: 'abandoned', trials: batch.size } })
            return
          }
          engine.accept()
          continue
        }
        if (ev.kind === 'chooseTrial') {
          // [ext-GP] (perfil do avaliador) escolha fechada: radios (uma escolha)
          // × checkboxes (multi). allowBlank: avançar sem responder (ROM-D2).
          // Resposta = texto das escolhidas em response.text; itemRef = tag (G5).
          const p = ev.presentation
          const t0 = performance.now()
          const t = p.trial
          const multi = t.multi === true
          const entrada = multi ? 'input[type="checkbox"]' : 'input[type="radio"]'
          const itens = t.options.map((o, i) => `<label style="display:flex;align-items:baseline;gap:.6rem;padding:.45rem .6rem;cursor:pointer">
            <input type="${multi ? 'checkbox' : 'radio'}" name="choose-resp" value="${o}" style="transform:scale(1.2)">
            <span>${o}</span>
          </label>`).join('')
          stage.innerHTML = `
            <div style="max-width:680px;padding:24px;text-align:left">
              <p id="choose-stem" style="font-size:1.35rem;line-height:1.5;margin:8px 0 14px">${t.stem}</p>
              <div id="choose-lista" style="display:grid;gap:.25rem">${itens}</div>
              <p><button id="choose-go" ${t.allowBlank ? '' : 'disabled'} style="font-size:1.1rem;padding:.6rem 2rem;margin-top:12px">Continuar</button></p>
            </div>`
          const go = stage.querySelector<HTMLButtonElement>('#choose-go')!
          if (!t.allowBlank) {
            stage.querySelectorAll<HTMLInputElement>(entrada).forEach(el => {
              el.addEventListener('change', () => {
                go.disabled = !stage.querySelectorAll<HTMLInputElement>(`${entrada}:checked`).length
              })
            })
          }
          await new Promise<void>(resolve => {
            go.addEventListener('click', () => resolve(), { once: true })
          })
          const fim = performance.now()
          const escolhidas = [...stage.querySelectorAll<HTMLInputElement>(`${entrada}:checked`)].map(el => el.value)
          engine.respondChoice(escolhidas.length ? escolhidas.join('; ') : null)
          batch.add({
            schemaVersion: 1,
            sessionId,
            respondentClass: 'human',
            trialSeq: p.trialSeq,
            blockName: p.blockName,
            itemRef: t.tag,
            response: escolhidas.length ? { text: escolhidas.join('; ') } : {},
            timing: { rtSampleMs: 0, rtComparisonMs: fim - t0, trialMs: fim - t0 },
          })
          stage.innerHTML = ''
          await wait(doc.experiment.itiSeconds * 1000)
          continue
        }
        if (ev.kind === 'scaleTrial') {
          // [ext-GP] (G1) item de escala: stem + escada min–max com âncoras
          // (modo foco com âncora por linha × modo compacta segmentado).
          // allowBlank: botão habilitado desde o início — null grava branco
          // (ROM-D2, decisão da calibração). itemRef = tag do documento (G5).
          const p = ev.presentation
          const t0 = performance.now()
          const t = p.trial
          const compacta = t.compacta === true
          const valores: number[] = []
          for (let v = t.min; v <= t.max; v++) valores.push(v)
          const anchorDe = (v: number): string => t.anchors?.[v - t.min] ?? ''
          const radios = valores.map(v => {
            const a = anchorDe(v)
            return `<label style="display:flex;align-items:baseline;gap:.6rem;padding:.45rem .6rem;cursor:pointer">
              <input type="radio" name="escala-resp" value="${v}" style="transform:scale(1.2)">
              <span style="color:#9aa0a6;min-width:1.6rem">${v}</span><span>${a}</span>
            </label>`
          }).join('')
          const escada = valores.map(v => {
            const a = anchorDe(v)
            return `<button type="button" data-valor="${v}" title="${a}" style="flex:1;padding:.55rem 0;border:1px solid #2a2d31;border-radius:8px;font-size:1.05rem;cursor:pointer">${v}</button>`
          }).join('')
          const extremos = compacta && t.anchors
            ? `<div style="display:flex;justify-content:space-between;font-size:.85rem;color:#9aa0a6;margin-top:6px"><span>${t.min} — ${anchorDe(t.min)}</span><span>${t.max} — ${anchorDe(t.max)}</span></div>`
            : ''
          stage.innerHTML = `
            <div style="max-width:680px;padding:24px;text-align:left">
              <p id="escala-stem" style="font-size:1.35rem;line-height:1.5;margin:8px 0 14px">${t.stem}</p>
              ${compacta
                ? `<div id="escala-seg" style="display:flex;gap:.4rem">${escada}</div>${extremos}`
                : `<div id="escala-lista" style="display:grid;gap:.25rem">${radios}</div>`}
              <p><button id="escala-go" ${t.allowBlank ? '' : 'disabled'} style="font-size:1.1rem;padding:.6rem 2rem;margin-top:12px">Continuar</button></p>
            </div>`
          const go = stage.querySelector<HTMLButtonElement>('#escala-go')!
          let selecionado: number | null = null
          if (compacta) {
            for (const b of stage.querySelectorAll<HTMLButtonElement>('#escala-seg button')) {
              b.addEventListener('click', () => {
                selecionado = Number(b.dataset.valor)
                for (const x of stage.querySelectorAll<HTMLButtonElement>('#escala-seg button')) x.classList.remove('sel')
                b.classList.add('sel')
                b.style.borderColor = '#7ce05c'; b.style.background = '#16341f'
                if (!t.allowBlank) go.disabled = false
              }, { once: true })
            }
          } else {
            for (const r of stage.querySelectorAll<HTMLInputElement>('input[name="escala-resp"]')) {
              r.addEventListener('change', () => {
                selecionado = Number(r.value)
                if (!t.allowBlank) go.disabled = false
              }, { once: true })
            }
          }
          await new Promise<void>(resolve => {
            go.addEventListener('click', () => resolve(), { once: true })
          })
          const fim = performance.now()
          engine.respondValue(selecionado)
          batch.add({
            schemaVersion: 1,
            sessionId,
            respondentClass: 'human',
            trialSeq: p.trialSeq,
            blockName: p.blockName,
            itemRef: t.tag,
            response: { value: selecionado },
            timing: { rtSampleMs: 0, rtComparisonMs: fim - t0, trialMs: fim - t0 },
          })
          stage.innerHTML = ''
          await wait(doc.experiment.itiSeconds * 1000)
          continue
        }
        if (ev.kind === 'textTrial') {
          // Resposta livre (projetivos — SCT/manchas): stem (+ mancha ASCII em
          // monospace) + textarea; botão liberado só com resposta não vazia
          // (contrato: response.text minLength 1 — lote nunca nasce inválido).
          // [ext-GP] allowBlank (ROM-D2): botão habilitado desde o início —
          // sem texto grava response {} + itemRef (o branco é dado, não omissão).
          const p = ev.presentation
          const t0 = performance.now()
          const allowBlank = p.trial.allowBlank === true
          const blot = p.trial.visualText
            ? `<pre style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:15px;line-height:1.15;margin:16px 0;display:inline-block;text-align:left">${p.trial.visualText}</pre><br>`
            : ''
          stage.innerHTML = `
            <div style="max-width:760px;padding:24px;text-align:center">
              ${blot}
              <p id="sct-stem" style="font-size:1.6rem;margin:18px 0">${p.trial.stem} …</p>
              <textarea id="sct-resp" rows="3" style="width:100%;font-size:1.1rem;padding:10px;box-sizing:border-box" placeholder="Escreva aqui o que primeiro vier à mente…"></textarea>
              <p><button id="sct-go" ${allowBlank ? '' : 'disabled'} style="font-size:1.1rem;padding:.6rem 2rem;margin-top:12px">Continuar</button></p>
            </div>`
          const ta = stage.querySelector<HTMLTextAreaElement>('#sct-resp')!
          const go = stage.querySelector<HTMLButtonElement>('#sct-go')!
          if (!allowBlank) ta.addEventListener('input', () => { go.disabled = ta.value.trim().length === 0 })
          const texto = await new Promise<string>(resolve => {
            go.addEventListener('click', () => resolve(ta.value.trim()), { once: true })
          })
          const fim = performance.now()
          engine.respondText(texto)
          batch.add({
            schemaVersion: 1,
            sessionId,
            respondentClass: 'human',
            trialSeq: p.trialSeq,
            blockName: p.blockName,
            itemRef: p.trial.tag,
            response: allowBlank && texto.length === 0 ? {} : { text: texto },
            timing: { rtSampleMs: 0, rtComparisonMs: fim - t0, trialMs: fim - t0 },
          })
          stage.innerHTML = ''
          await wait(doc.experiment.itiSeconds * 1000)
          continue
        }
        if (ev.kind !== 'trial') continue // blockStart/blockEnd: sem apresentação

        const p = ev.presentation
        const t0 = performance.now()
        const compsRow = (order: readonly StimulusRef[]): string =>
          order.map(c => `<img data-ref="${c}" src="${assetUrl(c)}" alt="" draggable="false" style="width:200px;height:200px;object-fit:contain;cursor:pointer;">`).join('')
        const selectFrom = (): Promise<string> => new Promise<string>(resolve => {
          for (const el of stage.querySelectorAll<HTMLImageElement>('#mts-comps img')) {
            el.addEventListener('click', () => resolve(el.dataset.ref!), { once: true })
          }
        })

        let rtSampleMs: number
        let rtComparisonMs: number
        let selected: string

        if (p.display.kind === 'NBACK') {
          // N-back: ritmo fixo — estímulo por stimulusMs, ISI até a janela
          // total. O toque (match) é aceito durante toda a janela e NÃO
          // encerra a tentativa (cadência preservada); TR = onset→toque;
          // sem toque → ação não-match com rtComparisonMs=0
          stage.innerHTML = `<div style="min-height:80vh;display:flex;align-items:center;justify-content:center;padding:24px">${p.trial.sample.map(s => img(s, 200)).join('')}</div>`
          const tap = { at: 0 }
          const controller = new AbortController()
          stage.addEventListener('click', () => { tap.at = performance.now() - t0; controller.abort() }, { once: true, signal: controller.signal })
          await wait(p.display.stimulusMs)
          stage.innerHTML = ''
          await wait(Math.max(0, p.display.responseWindowMs - p.display.stimulusMs))
          selected = tap.at > 0 ? p.comparisonOrder[0]! : p.comparisonOrder[1]!
          rtSampleMs = 0
          rtComparisonMs = tap.at
        } else if (p.display.kind === 'GNG') {
          // GNG: estímulo (simples ou composto) desde o onset; responder = toque
          // em qualquer lugar dentro da janela; inibir = deixar expirar. Ação
          // registrada = comparativos fixos [ação-go, ação-nogo]; TR = onset→toque
          // (inibição não tem TR — rtComparisonMs=0, como rtSampleMs no Stroop)
          stage.innerHTML = `<div style="min-height:80vh;display:flex;align-items:center;justify-content:center;gap:96px;padding:24px">${p.trial.sample.map(s => img(s, 200)).join('')}</div>`
          const emitted = await new Promise<boolean>(resolve => {
            const controller = new AbortController()
            const timer = setTimeout(() => { controller.abort(); resolve(false) }, p.display.responseWindowMs)
            stage.addEventListener('click', () => { clearTimeout(timer); resolve(true) }, { once: true, signal: controller.signal })
          })
          selected = emitted ? p.comparisonOrder[0]! : p.comparisonOrder[1]!
          rtSampleMs = 0
          rtComparisonMs = emitted ? performance.now() - t0 : 0
        } else if (p.display.kind === 'STROOP') {
          // Stroop: estímulo + comparativos desde o onset, resposta única —
          // TR = onset→resposta; sem observing response (rtSampleMs não se aplica)
          stage.innerHTML = `<div style="display:flex;gap:24px;padding:24px">${p.trial.sample.map(s => img(s, 240)).join('')}</div><div id="mts-comps" style="display:flex;gap:96px;padding:24px">${compsRow(p.comparisonOrder)}</div>`
          selected = await selectFrom()
          rtSampleMs = 0
          rtComparisonMs = performance.now() - t0
        } else {
          // fase 1: amostra(s) — observing response obrigatória (clique)
          stage.innerHTML = `<div id="mts-sample" style="display:flex;gap:24px;cursor:pointer;padding:24px">${p.trial.sample.map(s => img(s)).join('')}</div>`
          await clickOn(stage.querySelector<HTMLElement>('#mts-sample')!)
          rtSampleMs = performance.now() - t0

          // MTS auditivo-visual: som no clique da amostra; comparativos liberam após o fim
          let sampleAudioDone = Promise.resolve()
          if (p.trial.sampleSoundRef) {
            const a = audio(p.trial.sampleSoundRef)
            sampleAudioDone = new Promise<void>(r => {
              a.addEventListener('ended', () => r(), { once: true })
              a.play().catch(() => r())
            })
          }

          // fase 2: DMTS — amostra some, delay com tela vazia
          if (p.display.kind === 'DMTS') {
            stage.innerHTML = ''
            await Promise.all([wait(p.display.delaySeconds * 1000), sampleAudioDone])
          } else {
            await sampleAudioDone
          }

          // fase 3: comparativos (SMTS mantém a amostra em cima)
          const sampleHtml = p.display.kind === 'SMTS' ? `<div style="display:flex;gap:24px;padding:12px">${p.trial.sample.map(s => img(s, 120)).join('')}</div>` : ''
          stage.innerHTML = `${sampleHtml}<div id="mts-comps" style="display:flex;gap:96px;padding:24px">${compsRow(p.comparisonOrder)}</div>`
          const compsStart = performance.now()
          selected = await selectFrom()
          rtComparisonMs = performance.now() - compsStart
        }

        // fase 4: consequência diferencial + registro canônico (AD-3)
        const correct = engine.respond(selected)
        const consequence = correct ? p.trial.consequence.correct : p.trial.consequence.incorrect
        const consAudio = consequence.soundRef ? audio(consequence.soundRef) : null
        stage.innerHTML = consequence.imageRef
          ? `<div>${img(consequence.imageRef, 240)}</div>`
          : (consequence.text
              ? `<p style="font-size:1.5rem;max-width:640px;text-align:center">${consequence.text}</p>`
              : `<div style="height:240px"></div>`)
        consAudio?.play().catch(() => {})
        const result: TrialResult = {
          schemaVersion: 1,
          sessionId,
          respondentClass: 'human',
          trialSeq: p.trialSeq,
          blockName: p.blockName,
          stimulusHashes: { sample: [...p.trial.sample], comparisons: [...p.trial.comparisons] },
          response: { selectedRef: selected },
          correct,
          timing: { rtSampleMs, rtComparisonMs, trialMs: performance.now() - t0 },
        }
        batch.add(result)
        await wait(Math.max(0, consequence.durationSeconds * 1000))
        consAudio?.pause()

        // fase 5: ITI
        stage.innerHTML = ''
        await wait(doc.experiment.itiSeconds * 1000)
      }
    } catch (err) {
      // motor em estado inválido ou asset falho: encerra com resumo de erro
      onFinish?.(batch, `error:${String(err)}`)
      this.jsPsych.finishTrial({ session_summary: { reason: 'error', error: String(err), trials: batch.size } })
    }
  }
}
