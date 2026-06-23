import { useEffect, useRef, useState } from 'react'

const MONO = "'JetBrains Mono', ui-monospace, monospace"

const THEMES = {
  A: { bg:'#c6d3d7', bg2:'#d8e1e4', panel:'#eef3f4', panelAlt:'#e3eaec', border:'#abbac0', borderStrong:'#889aa1', accent:'#b23a32', accentText:'#f7f3f0', accentSoft:'rgba(178,58,50,0.10)', accent2:'#3c4a50', text:'#2a383e', textDim:'#65747a', textFaint:'#93a3a9', good:'#2f7d56', bad:'#b23a32', brand:'RHODES ISLAND' },
  B: { bg:'#c2d1d7', bg2:'#d4dfe3', panel:'#edf2f4', panelAlt:'#e1eaed', border:'#a7b9c0', borderStrong:'#849aa2', accent:'#2f7a8e', accentText:'#f4f8f9', accentSoft:'rgba(47,122,142,0.10)', accent2:'#3c4a50', text:'#27353b', textDim:'#62727a', textFaint:'#90a1a8', good:'#2f7d56', bad:'#b23a32', brand:'TERRA // FROST' },
  C: { bg:'#cdd2cf', bg2:'#dde1dd', panel:'#f1f2ee', panelAlt:'#e7e9e3', border:'#b3b9af', borderStrong:'#969c90', accent:'#a8792a', accentText:'#f8f4ec', accentSoft:'rgba(168,121,42,0.12)', accent2:'#43423c', text:'#322f28', textDim:'#73706a', textFaint:'#a09c92', good:'#2f7d56', bad:'#b23a32', brand:'VICTORIA // EMBER' },
}

const pad = (n) => String(n).padStart(2, '0')

// CER(문자 오류율): transcribe.py 의 normalize/cer 를 JS 로 포팅.
// 공백·문장부호 제거 후(한글/숫자/문자는 유지) 편집거리 / 정답 길이.
const normalize = (s) => s.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()
const cerCalc = (hyp, ref) => {
  const h = normalize(hyp), r = normalize(ref)
  if (!r) return null
  const prev = Array.from({ length: r.length + 1 }, (_, i) => i)
  for (let i = 1; i <= h.length; i++) {
    const cur = [i]
    for (let j = 1; j <= r.length; j++) {
      const cost = h[i - 1] === r[j - 1] ? 0 : 1
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost))
    }
    for (let k = 0; k < cur.length; k++) prev[k] = cur[k]
  }
  return prev[r.length] / r.length
}

const ENGINE_META = {
  fw: { name: 'faster-whisper', tag: 'LOCAL', tagColor: 'var(--accent2)' },
  openai: { name: 'gpt-4o-transcribe', tag: 'CLOUD', tagColor: 'var(--textFaint)' },
}

export default function App() {
  const [variant, setVariant] = useState('A')
  const [step, setStep] = useState(0)
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [summaryTab, setSummaryTab] = useState('split')

  // 오디오 / 변환 상태
  const [audioBlob, setAudioBlob] = useState(null)
  const [audioName, setAudioName] = useState('')
  const [audioUrl, setAudioUrl] = useState('')
  const [micError, setMicError] = useState('')
  const [engineStatus, setEngineStatus] = useState({}) // { fw:'loading'|'done'|'error', openai:... }
  const [results, setResults] = useState({})           // { fw:{text,seconds,chars}|{error}, openai:... }
  const [reference, setReference] = useState('')

  const mrRef = useRef(null)
  const chunksRef = useRef([])
  const streamRef = useRef(null)

  // 녹음 경과 타이머
  useEffect(() => {
    const timer = setInterval(() => {
      setRecording((rec) => {
        setPaused((p) => {
          if (rec && !p) setElapsed((e) => e + 1)
          return p
        })
        return rec
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const goStep = (n) => setStep(n)

  const startRec = async () => {
    setMicError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      const mr = new MediaRecorder(stream)
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data) }
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' })
        setAudioBlob(blob)
        setAudioName('recording.webm')
        setAudioUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(blob) })
        stream.getTracks().forEach((t) => t.stop())
      }
      mrRef.current = mr
      mr.start()
      setElapsed(0)
      setRecording(true)
      setPaused(false)
    } catch (e) {
      setMicError('마이크 접근 실패: ' + (e && e.message ? e.message : String(e)))
    }
  }

  const stopRec = () => {
    const mr = mrRef.current
    if (mr && mr.state !== 'inactive') mr.stop()
    setRecording(false)
    setPaused(false)
  }

  const toggleRec = () => { recording ? stopRec() : startRec() }

  const togglePause = () => {
    const mr = mrRef.current
    if (!mr || !recording) return
    if (paused) { mr.resume(); setPaused(false) } else { mr.pause(); setPaused(true) }
  }

  const onFile = (e) => {
    const f = e.target.files && e.target.files[0]
    if (!f) return
    setAudioBlob(f)
    setAudioName(f.name)
    setAudioUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(f) })
  }

  const transcribeEngine = async (engine) => {
    const fd = new FormData()
    fd.append('engine', engine)
    fd.append('file', audioBlob, audioName || 'recording.webm')
    try {
      const r = await fetch('/api/transcribe', { method: 'POST', body: fd })
      if (!r.ok) {
        let detail = r.status + ' ' + r.statusText
        try { const j = await r.json(); if (j.detail) detail = j.detail } catch { /* noop */ }
        throw new Error(detail)
      }
      const data = await r.json()
      setResults((p) => ({ ...p, [engine]: data }))
      setEngineStatus((p) => ({ ...p, [engine]: 'done' }))
    } catch (e) {
      setResults((p) => ({ ...p, [engine]: { error: e && e.message ? e.message : String(e) } }))
      setEngineStatus((p) => ({ ...p, [engine]: 'error' }))
    }
  }

  const startTranscribe = () => {
    if (!audioBlob) return
    setResults({})
    setEngineStatus({ fw: 'loading', openai: 'loading' })
    transcribeEngine('fw')
    transcribeEngine('openai')
  }

  const goConvert = () => {
    if (recording) stopRec()
    goStep(1)
    if (audioBlob) startTranscribe()
  }

  const T = THEMES[variant] || THEMES.A
  const recActive = recording && !paused
  const timer = pad(Math.floor(elapsed / 60)) + ':' + pad(elapsed % 60)
  const centi = pad((elapsed * 37) % 100)

  const waveBars = []
  for (let i = 0; i < 54; i++) {
    const base = 26 + Math.round(34 * Math.abs(Math.sin(i * 0.5)) + 30 * Math.abs(Math.sin(i * 0.17 + 1)))
    waveBars.push({ h: Math.max(12, Math.min(100, base)), dur: (0.55 + ((i * 7) % 5) * 0.16).toFixed(2), delay: (((i * 13) % 9) * 0.07).toFixed(2) })
  }

  const labels = { A: 'RHODES', B: 'FROST', C: 'EMBER' }
  const variants = ['A', 'B', 'C'].map((k) => {
    const act = k === variant
    return { key: k, label: labels[k], bg: act ? T.accent : 'transparent', fg: act ? T.accentText : T.textDim, bd: act ? T.accent : T.border }
  })

  const stepDefs = [['01', '녹음', 'CAPTURE'], ['02', '변환', 'TRANSCRIBE'], ['03', '비교', 'COMPARE'], ['04', '요약', 'SUMMARIZE']]
  const steps = stepDefs.map((d, i) => {
    const active = i === step, done = i < step
    return {
      n: d[0], ko: d[1], en: d[2], i,
      numBg: active ? T.accent : (done ? T.accentSoft : 'transparent'),
      numColor: active ? T.accentText : (done ? T.accent : T.textDim),
      numBorder: i <= step ? T.accent : T.border,
      labelColor: active ? T.text : T.textDim,
      barColor: active ? T.accent : T.border,
    }
  })

  const tabDefs = [['split', '분할 보기'], ['orig', '원문'], ['summary', '요약']]
  const tabs = tabDefs.map((d) => {
    const act = summaryTab === d[0]
    return { key: d[0], label: d[1], bg: act ? T.accent : 'transparent', fg: act ? T.accentText : T.textDim }
  })
  const showOrig = summaryTab === 'split' || summaryTab === 'orig'
  const showSummary = summaryTab === 'split' || summaryTab === 'summary'
  const sumCols = summaryTab === 'split' ? '1fr 1fr' : '1fr'

  const recStatus = paused ? '일시정지됨' : (recording ? '녹음 중' : '녹음 대기')
  const hasResults = !!(results.fw || results.openai)

  const rootStyle = {
    '--bg': T.bg, '--bg2': T.bg2, '--panel': T.panel, '--panelAlt': T.panelAlt,
    '--border': T.border, '--borderStrong': T.borderStrong, '--accent': T.accent,
    '--accentText': T.accentText, '--accentSoft': T.accentSoft, '--accent2': T.accent2,
    '--text': T.text, '--textDim': T.textDim, '--textFaint': T.textFaint,
    '--good': T.good, '--bad': T.bad,
    '--wavePlay': recActive ? 'running' : 'paused', '--recPlay': recActive ? 'running' : 'paused',
    minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)',
    fontFamily: "'Pretendard', system-ui, sans-serif", position: 'relative', overflowX: 'hidden',
  }

  const noiseUrl = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

  // 변환 단계 엔진 카드
  const EngineConvertCard = ({ engine }) => {
    const meta = ENGINE_META[engine]
    const status = engineStatus[engine]
    const res = results[engine]
    const failed = status === 'error'
    return (
      <div style={{ background: 'var(--panel)', border: `1px solid ${failed ? 'var(--bad)' : 'var(--border)'}`, padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontWeight: 700, fontSize: 15 }}>{meta.name}</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: `1px solid ${meta.tagColor}`, color: meta.tagColor }}>{meta.tag}</span></div>
          <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, color: failed ? 'var(--bad)' : (status === 'done' ? 'var(--good)' : 'var(--accent)') }}>{failed ? 'FAILED' : (status === 'done' ? 'DONE' : '변환 중')}</span>
        </div>

        {failed ? (
          <div>
            <div style={{ border: '1px solid var(--bad)', background: 'var(--accentSoft)', padding: 16, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: 'var(--bad)', fontWeight: 700, fontSize: 13, marginBottom: 8 }}><span style={{ width: 18, height: 18, border: '1.5px solid var(--bad)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>!</span>변환 실패</div>
              <div style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--textDim)', lineHeight: 1.8, wordBreak: 'break-word' }}>{res && res.error}</div>
            </div>
            <button onClick={() => { setEngineStatus((p) => ({ ...p, [engine]: 'loading' })); transcribeEngine(engine) }} style={{ cursor: 'pointer', width: '100%', padding: 11, background: 'transparent', border: '1px solid var(--bad)', color: 'var(--bad)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>↻ 다시 시도</button>
          </div>
        ) : status === 'done' ? (
          <div>
            <div style={{ height: 8, background: 'var(--bg2)', border: '1px solid var(--border)', marginBottom: 16 }}>
              <div style={{ height: '100%', width: '100%', background: 'var(--accent)' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: MONO, fontSize: 11, color: 'var(--good)', marginBottom: 14 }}><span style={{ width: 14, height: 14, border: '1px solid var(--good)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9 }}>✓</span>변환 완료 · {res.seconds}초 · {res.chars}자</div>
            <div style={{ fontSize: 12.5, lineHeight: 1.8, color: 'var(--textDim)', maxHeight: 120, overflow: 'auto', padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--border)' }}>{res.text || '(빈 결과)'}</div>
          </div>
        ) : (
          <div>
            <div className="bar-track" style={{ height: 8, background: 'var(--bg2)', border: '1px solid var(--border)', marginBottom: 16 }}>
              <div className="bar-move" />
            </div>
            <div style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--textDim)', lineHeight: 1.9 }}>
              <div>▸ 오디오 업로드 완료</div>
              <div style={{ color: 'var(--accent)' }}>▸ {engine === 'fw' ? '로컬 추론 중 · int8 / beam 5 …' : '클라우드 응답 수신 중 …'}</div>
              {engine === 'fw' && <div style={{ color: 'var(--textFaint)' }}>※ 첫 실행 시 모델 다운로드로 수십 초~수 분 소요</div>}
            </div>
          </div>
        )}
      </div>
    )
  }

  // 비교 단계 엔진 컬럼
  const EngineCompareCol = ({ engine, best }) => {
    const meta = ENGINE_META[engine]
    const res = results[engine]
    const ok = res && !res.error
    const cer = ok && reference.trim() ? cerCalc(res.text, reference) : null
    return (
      <div className="corner-tl" style={{ background: 'var(--panel)', border: `1px solid ${best ? 'var(--accent)' : 'var(--border)'}` }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}><span style={{ fontWeight: 800, fontSize: 16 }}>{meta.name}</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: `1px solid ${meta.tagColor}`, color: meta.tagColor }}>{meta.tag}</span></div>
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--border)' }}><div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--textFaint)', letterSpacing: '1px' }}>소요시간</div><div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4 }}>{ok ? res.seconds : '—'}<span style={{ fontSize: 11, color: 'var(--textDim)' }}>{ok ? '초' : ''}</span></div></div>
            <div style={{ flex: 1, padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--accent2)' }}><div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--textFaint)', letterSpacing: '1px' }}>CER</div>
              <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4, color: cer != null ? 'var(--accent2)' : 'var(--textFaint)' }}>{cer != null ? (cer * 100).toFixed(1) : '—'}{cer != null && <span style={{ fontSize: 11 }}>%</span>}</div>
            </div>
          </div>
        </div>
        <div style={{ padding: 20, maxHeight: 320, overflow: 'auto', fontSize: 13.5, lineHeight: 1.95 }}>
          {ok ? (res.text || '(빈 결과)') : (
            <span style={{ color: 'var(--bad)', fontFamily: MONO, fontSize: 12 }}>변환 실패: {res ? res.error : '결과 없음'}</span>
          )}
        </div>
        {ok && <div style={{ display: 'flex', gap: 18, padding: '13px 20px', borderTop: '1px solid var(--border)', fontFamily: MONO, fontSize: 9.5, color: 'var(--textFaint)', letterSpacing: '0.5px' }}><span>글자수 {res.chars}</span></div>}
      </div>
    )
  }

  return (
    <div style={rootStyle}>
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', backgroundImage: noiseUrl, backgroundSize: '160px 160px', opacity: 0.045, mixBlendMode: 'multiply' }} />
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', background: 'radial-gradient(120% 65% at 50% -8%, rgba(255,255,255,0.6) 0%, transparent 55%)' }} />
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', background: 'radial-gradient(120% 90% at 50% 118%, var(--accentSoft) 0%, transparent 42%)' }} />
      <div style={{ position: 'fixed', inset: 13, pointerEvents: 'none', border: '1px solid var(--borderStrong)', opacity: 0.65 }} />
      <div style={{ position: 'fixed', top: 13, right: 13, width: 56, height: 56, pointerEvents: 'none', background: 'repeating-linear-gradient(45deg, var(--borderStrong) 0 1px, transparent 1px 7px)', opacity: 0.45 }} />
      <div style={{ position: 'fixed', bottom: 13, right: 13, width: 56, height: 56, pointerEvents: 'none', background: 'repeating-linear-gradient(45deg, var(--borderStrong) 0 1px, transparent 1px 7px)', opacity: 0.45 }} />
      <div style={{ position: 'fixed', top: 9, left: 9, width: 16, height: 16, pointerEvents: 'none', borderTop: '2px solid var(--accent)', borderLeft: '2px solid var(--accent)' }} />
      <div style={{ position: 'fixed', bottom: 9, left: 9, width: 16, height: 16, pointerEvents: 'none', borderBottom: '2px solid var(--accent)', borderLeft: '2px solid var(--accent)' }} />
      <div style={{ position: 'fixed', top: '50%', left: 11, width: 8, height: 1, pointerEvents: 'none', background: 'var(--borderStrong)' }} />
      <div style={{ position: 'fixed', top: '50%', right: 11, width: 8, height: 1, pointerEvents: 'none', background: 'var(--borderStrong)' }} />

      <div style={{ position: 'relative', zIndex: 1, maxWidth: 1320, margin: '0 auto', padding: '0 36px 96px' }}>

        {/* ===== TOP BAR ===== */}
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 0 20px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 34, height: 34, background: 'var(--accent)', clipPath: 'polygon(0 0,100% 0,100% 70%,70% 100%,0 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: 11, height: 11, background: 'var(--accentText)' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ fontWeight: 800, fontSize: 16, letterSpacing: '0.5px' }}>음성 받아쓰기 콘솔</div>
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--textDim)' }}>ECHO{' · '}STT{' '}WORKBENCH</div>
            </div>
            <div style={{ marginLeft: 6, padding: '5px 10px', border: '1px solid var(--accent)', color: 'var(--accent)', fontFamily: MONO, fontSize: 10, letterSpacing: '1.5px', background: 'var(--accentSoft)', whiteSpace: 'nowrap' }}>{T.brand}</div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1.5px', color: 'var(--textFaint)', marginRight: 4 }}>THEME</span>
              {variants.map((v) => (
                <button key={v.key} onClick={() => setVariant(v.key)} style={{ cursor: 'pointer', padding: '7px 13px', fontFamily: MONO, fontSize: 10, fontWeight: 700, letterSpacing: '1.5px', background: v.bg, color: v.fg, border: `1px solid ${v.bd}` }}>{v.label}</button>
              ))}
            </div>
            <div style={{ textAlign: 'right', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', color: 'var(--textDim)', lineHeight: 1.7 }}>
              <div>SESSION{' · '}<span style={{ color: 'var(--text)' }}>#0428</span></div>
              <div style={{ color: 'var(--textFaint)' }}>48kHz · STEREO · 16BIT</div>
            </div>
          </div>
        </header>

        {/* ===== STEP BAR ===== */}
        <nav style={{ display: 'flex', alignItems: 'stretch', gap: 0, margin: '28px 0 36px' }}>
          {steps.map((s) => (
            <button key={s.n} onClick={() => goStep(s.i)} style={{ flex: 1, cursor: 'pointer', background: 'transparent', border: 'none', borderBottom: `2px solid ${s.barColor}`, padding: '0 0 14px', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 38, height: 38, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 13, fontWeight: 700, background: s.numBg, color: s.numColor, border: `1px solid ${s.numBorder}`, clipPath: 'polygon(0 0,calc(100% - 8px) 0,100% 8px,100% 100%,8px 100%,0 calc(100% - 8px))' }}>{s.n}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: s.labelColor }}>{s.ko}</span>
                <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1.5px', color: 'var(--textFaint)' }}>{s.en}</span>
              </div>
            </button>
          ))}
        </nav>

        {/* ===== STEP 0 — 녹음 ===== */}
        {step === 0 && (
        <section style={{ display: 'grid', gridTemplateColumns: '1.55fr 1fr', gap: 22, alignItems: 'start' }}>
          <div className="corner-tlbr" style={{ background: 'var(--panel)', border: '1px solid var(--border)', padding: '30px 32px 34px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontFamily: MONO, fontSize: 11, letterSpacing: '2px', color: 'var(--accent)', whiteSpace: 'nowrap' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--accent)', animation: 'blink 1.1s steps(1) infinite', animationPlayState: 'var(--recPlay)' }} />{recStatus}
              </div>
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1px', color: 'var(--textFaint)', whiteSpace: 'nowrap' }}>INPUT · 브라우저 마이크</div>
            </div>

            <div style={{ fontFamily: MONO, fontSize: 68, fontWeight: 700, letterSpacing: '1px', lineHeight: 1, margin: '6px 0 4px' }}>{timer}<span style={{ fontSize: 22, color: 'var(--textDim)', marginLeft: 6 }}>.{centi}</span></div>

            <div style={{ height: 128, display: 'flex', alignItems: 'center', gap: 2, margin: '22px 0 28px', padding: '0 2px', borderLeft: '1px solid var(--border)', borderRight: '1px solid var(--border)' }}>
              {waveBars.map((b, i) => (
                <div key={i} style={{ flex: 1, minWidth: 2, height: `${b.h}%`, background: 'var(--accent)', opacity: 0.85, transformOrigin: 'center', animation: `wave ${b.dur}s ease-in-out infinite alternate`, animationDelay: `${b.delay}s`, animationPlayState: 'var(--wavePlay)' }} />
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div style={{ position: 'relative', width: 78, height: 78, flex: 'none' }}>
                <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '2px solid var(--accent)', animation: 'pulse 1.6s ease-out infinite', animationPlayState: 'var(--recPlay)' }} />
                <button onClick={toggleRec} style={{ position: 'relative', width: 78, height: 78, borderRadius: '50%', cursor: 'pointer', background: 'var(--panelAlt)', border: '2px solid var(--borderStrong)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ width: recording ? 26 : 54, height: recording ? 26 : 54, borderRadius: recording ? 3 : '50%', background: 'var(--accent)', transition: 'all .2s' }} />
                </button>
              </div>
              <button onClick={togglePause} disabled={!recording} style={{ cursor: recording ? 'pointer' : 'not-allowed', opacity: recording ? 1 : 0.5, display: 'flex', alignItems: 'center', gap: 9, padding: '14px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--text)', fontFamily: MONO, fontSize: 11, letterSpacing: '1.5px', whiteSpace: 'nowrap' }}>
                <span style={{ display: 'flex', gap: 3 }}><span style={{ width: 3, height: 13, background: 'currentColor' }} /><span style={{ width: 3, height: 13, background: 'currentColor' }} /></span>{paused ? '재개' : '일시정지'}
              </button>
              <button onClick={stopRec} disabled={!recording} style={{ cursor: recording ? 'pointer' : 'not-allowed', opacity: recording ? 1 : 0.5, display: 'flex', alignItems: 'center', gap: 9, padding: '14px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 11, letterSpacing: '1.5px', whiteSpace: 'nowrap' }}>
                <span style={{ width: 12, height: 12, background: 'currentColor' }} />정지
              </button>
              <div style={{ flex: 1 }} />
              <button onClick={goConvert} disabled={!audioBlob} style={{ cursor: audioBlob ? 'pointer' : 'not-allowed', opacity: audioBlob ? 1 : 0.45, padding: '15px 26px', background: 'var(--accent)', color: 'var(--accentText)', border: 'none', fontFamily: MONO, fontSize: 12, fontWeight: 700, letterSpacing: '1.5px', clipPath: 'polygon(0 0,100% 0,100% 100%,10px 100%,0 calc(100% - 10px))', whiteSpace: 'nowrap' }}>변환 시작 →</button>
            </div>

            {micError && <div style={{ marginTop: 16, padding: '10px 12px', border: '1px solid var(--bad)', color: 'var(--bad)', fontFamily: MONO, fontSize: 11, lineHeight: 1.6 }}>{micError}</div>}
            {audioUrl && (
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1px', color: 'var(--textFaint)', marginBottom: 8 }}>현재 오디오 · {audioName}</div>
                <audio src={audioUrl} controls style={{ width: '100%', height: 36 }} />
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            <label style={{ display: 'block', background: 'var(--panel)', border: '1px dashed var(--borderStrong)', padding: '30px 24px', textAlign: 'center', cursor: 'pointer' }}>
              <input type="file" accept="audio/*" onChange={onFile} style={{ display: 'none' }} />
              <div style={{ width: 48, height: 48, margin: '0 auto 14px', border: '2px solid var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', clipPath: 'polygon(0 0,calc(100% - 10px) 0,100% 10px,100% 100%,10px 100%,0 calc(100% - 10px))' }}>
                <span style={{ fontFamily: MONO, color: 'var(--accent)', fontSize: 20, lineHeight: 1 }}>↧</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>오디오 파일 선택 / 끌어다 놓기</div>
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '0.5px', color: 'var(--textFaint)', lineHeight: 1.7, marginBottom: 16 }}>WAV · MP3 · M4A · FLAC · WEBM<br />브라우저가 지원하는 형식</div>
              <span style={{ display: 'inline-block', padding: '10px 18px', background: 'transparent', border: '1px solid var(--accent)', color: 'var(--accent)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>파일 선택</span>
            </label>

            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', padding: '18px 20px' }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>사용 방법</div>
              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.9, color: 'var(--textDim)' }}>
                <li>가운데 버튼으로 녹음하거나 파일을 선택</li>
                <li>"변환 시작"으로 두 엔진에 동시 변환 요청</li>
                <li>비교 탭에서 결과·소요시간·CER 대조</li>
              </ol>
              <div style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textFaint)', marginTop: 12, lineHeight: 1.7 }}>※ gpt-4o-transcribe 는 OPENAI_API_KEY 필요<br />※ faster-whisper 첫 실행 시 모델 다운로드</div>
            </div>
          </div>
        </section>
        )}

        {/* ===== STEP 1 — 변환 ===== */}
        {step === 1 && (
        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 18, background: 'var(--panel)', border: '1px solid var(--border)', padding: '16px 20px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{audioName || '(오디오 없음)'}</div>
                <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--textFaint)', marginTop: 3 }}>녹음/업로드 음성 · 2개 엔진 동시 변환</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button onClick={() => goStep(0)} style={{ cursor: 'pointer', padding: '9px 14px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', whiteSpace: 'nowrap' }}>← 다시 녹음</button>
              <button onClick={() => goStep(2)} disabled={!hasResults} style={{ cursor: hasResults ? 'pointer' : 'not-allowed', opacity: hasResults ? 1 : 0.45, padding: '9px 16px', background: 'var(--accent)', color: 'var(--accentText)', border: 'none', fontFamily: MONO, fontSize: 10, fontWeight: 700, letterSpacing: '1px', whiteSpace: 'nowrap' }}>결과 비교 →</button>
            </div>
          </div>

          {!audioBlob ? (
            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', padding: '40px 20px', textAlign: 'center', fontFamily: MONO, fontSize: 12, color: 'var(--textFaint)', lineHeight: 1.8 }}>
              변환할 오디오가 없습니다.<br />← 다시 녹음 단계로 돌아가 녹음하거나 파일을 선택하세요.
            </div>
          ) : (
            <>
              <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: '2px', color: 'var(--textDim)', marginBottom: 14 }}>STT ENGINES · 동시 변환</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                <EngineConvertCard engine="fw" />
                <EngineConvertCard engine="openai" />
              </div>
            </>
          )}
        </section>
        )}

        {/* ===== STEP 2 — 비교 ===== */}
        {step === 2 && (
        <section>
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontWeight: 700, fontSize: 13 }}>정답 텍스트</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1.5px', color: 'var(--textFaint)' }}>GROUND TRUTH · 입력 시 CER 자동 계산</span></div>
            </div>
            <div style={{ padding: '16px 18px' }}>
              <textarea value={reference} onChange={(e) => setReference(e.target.value)} placeholder="정답 텍스트를 붙여넣으면 각 엔진의 CER(문자 오류율)을 계산합니다. 비워두면 텍스트 대조만 제공합니다." rows={3} style={{ width: '100%', resize: 'vertical', fontSize: 13, lineHeight: 1.7, color: 'var(--text)', padding: 12, background: 'var(--bg2)', border: '1px solid var(--border)', borderLeft: '2px solid var(--accent)', fontFamily: "'Pretendard', system-ui, sans-serif", boxSizing: 'border-box' }} />
              <div style={{ fontFamily: MONO, fontSize: 10, color: reference.trim() ? 'var(--good)' : 'var(--textFaint)', marginTop: 8 }}>{reference.trim() ? `✓ CER 계산 활성화 · ${normalize(reference).length}자 기준` : '정답 텍스트 없음 · CER 미산출'}</div>
            </div>
          </div>

          {!hasResults ? (
            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', padding: '40px 20px', textAlign: 'center', fontFamily: MONO, fontSize: 12, color: 'var(--textFaint)' }}>변환된 결과가 없습니다. 녹음 → 변환 단계를 먼저 진행하세요.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
              <EngineCompareCol engine="fw" />
              <EngineCompareCol engine="openai" best />
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22 }}>
            <button onClick={() => goStep(1)} style={{ cursor: 'pointer', padding: '13px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>← 변환</button>
            <button onClick={() => goStep(3)} style={{ cursor: 'pointer', padding: '13px 24px', background: 'var(--accent)', color: 'var(--accentText)', border: 'none', fontFamily: MONO, fontSize: 12, fontWeight: 700, letterSpacing: '1.5px', clipPath: 'polygon(0 0,100% 0,100% 100%,10px 100%,0 calc(100% - 10px))' }}>요약 생성 →</button>
          </div>
        </section>
        )}

        {/* ===== STEP 3 — 요약 (아직 mock · 다음 단계에서 LLM 연동) ===== */}
        {step === 3 && (
        <section>
          <div style={{ marginBottom: 16, padding: '10px 14px', border: '1px dashed var(--borderStrong)', fontFamily: MONO, fontSize: 10.5, color: 'var(--textDim)', letterSpacing: '0.5px' }}>※ 요약은 아직 예시(mock)입니다. STT 연동 다음 단계로 LLM 요약을 붙일 예정입니다.</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <div style={{ display: 'flex', gap: 0, border: '1px solid var(--border)' }}>
              {tabs.map((t) => (
                <button key={t.key} onClick={() => setSummaryTab(t.key)} style={{ cursor: 'pointer', padding: '11px 20px', background: t.bg, color: t.fg, border: 'none', fontFamily: MONO, fontSize: 11, fontWeight: 700, letterSpacing: '1px' }}>{t.label}</button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: sumCols, gap: 20, alignItems: 'start' }}>
            {showOrig && (
            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 20px', borderBottom: '1px solid var(--border)' }}><span style={{ fontWeight: 700, fontSize: 13 }}>원문 TRANSCRIPT</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', color: 'var(--textFaint)' }}>{results.openai && !results.openai.error ? 'gpt-4o' : (results.fw && !results.fw.error ? 'faster-whisper' : 'mock')}</span></div>
              <div style={{ padding: 22, maxHeight: 460, overflow: 'auto', fontSize: 13.5, lineHeight: 2 }}>
                {(() => {
                  const best = (results.openai && !results.openai.error && results.openai) || (results.fw && !results.fw.error && results.fw)
                  return best ? best.text : '변환된 원문이 없습니다. (예시 화면)'
                })()}
              </div>
            </div>
            )}

            {showSummary && (
            <div className="corner-tr" style={{ background: 'var(--panel)', border: '1px solid var(--accent)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 20px', borderBottom: '1px solid var(--border)' }}><span style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ width: 7, height: 7, background: 'var(--accent)', transform: 'rotate(45deg)' }} />AI 요약</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', color: 'var(--textFaint)' }}>예시 · MOCK</span></div>
              <div style={{ padding: 22, maxHeight: 460, overflow: 'auto' }}>
                <div style={{ marginBottom: 22 }}>
                  <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--accent)', marginBottom: 10 }}>핵심 요약</div>
                  <div style={{ fontSize: 14, lineHeight: 1.8 }}>(예시) 베타 출시 첫 주 가입 전환율이 목표를 상회했으나 온보딩 이탈이 핵심 과제로 확인됨. 다음 스프린트에서 튜토리얼 개선 우선 진행 결정.</div>
                </div>
                <div>
                  <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--accent)', marginBottom: 10 }}>액션 아이템</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 13px', border: '1px solid var(--border)' }}><span style={{ width: 15, height: 15, border: '1px solid var(--borderStrong)', flex: 'none' }} /><span style={{ flex: 1, fontSize: 13 }}>튜토리얼 개편 초안 작성</span><span style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textDim)' }}>디자인팀 · 월</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 13px', border: '1px solid var(--border)' }}><span style={{ width: 15, height: 15, border: '1px solid var(--borderStrong)', flex: 'none' }} /><span style={{ flex: 1, fontSize: 13 }}>전환율 리포트 정리·공유</span><span style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textDim)' }}>발표자 A · 금</span></div>
                  </div>
                </div>
              </div>
            </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: 22 }}>
            <button onClick={() => goStep(2)} style={{ cursor: 'pointer', padding: '13px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>← 비교</button>
          </div>
        </section>
        )}

      </div>
    </div>
  )
}
