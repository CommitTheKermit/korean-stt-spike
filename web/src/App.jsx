import { useEffect, useState } from 'react'

const MONO = "'JetBrains Mono', ui-monospace, monospace"

const THEMES = {
  A: { bg:'#c6d3d7', bg2:'#d8e1e4', panel:'#eef3f4', panelAlt:'#e3eaec', border:'#abbac0', borderStrong:'#889aa1', accent:'#b23a32', accentText:'#f7f3f0', accentSoft:'rgba(178,58,50,0.10)', accent2:'#3c4a50', text:'#2a383e', textDim:'#65747a', textFaint:'#93a3a9', good:'#2f7d56', bad:'#b23a32', brand:'RHODES ISLAND' },
  B: { bg:'#c2d1d7', bg2:'#d4dfe3', panel:'#edf2f4', panelAlt:'#e1eaed', border:'#a7b9c0', borderStrong:'#849aa2', accent:'#2f7a8e', accentText:'#f4f8f9', accentSoft:'rgba(47,122,142,0.10)', accent2:'#3c4a50', text:'#27353b', textDim:'#62727a', textFaint:'#90a1a8', good:'#2f7d56', bad:'#b23a32', brand:'TERRA // FROST' },
  C: { bg:'#cdd2cf', bg2:'#dde1dd', panel:'#f1f2ee', panelAlt:'#e7e9e3', border:'#b3b9af', borderStrong:'#969c90', accent:'#a8792a', accentText:'#f8f4ec', accentSoft:'rgba(168,121,42,0.12)', accent2:'#43423c', text:'#322f28', textDim:'#73706a', textFaint:'#a09c92', good:'#2f7d56', bad:'#b23a32', brand:'VICTORIA // EMBER' },
}

const pad = (n) => String(n).padStart(2, '0')

export default function App() {
  const [variant, setVariant] = useState('A')
  const [step, setStep] = useState(0)
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [prog, setProg] = useState(0)
  const [summaryTab, setSummaryTab] = useState('split')
  const [errorMode, setErrorMode] = useState(false)
  const [gt, setGt] = useState(true)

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

  useEffect(() => {
    const t = setInterval(() => {
      setStep((st) => {
        if (st === 1) setProg((pr) => Math.min(100, pr + 4))
        return st
      })
    }, 150)
    return () => clearInterval(t)
  }, [])

  const goStep = (n) => {
    setStep(n)
    if (n === 1) setProg(0)
  }
  const toggleRec = () => {
    setRecording((r) => !r)
    setPaused(false)
  }
  const togglePause = () => recording && setPaused((p) => !p)
  const stopRec = () => { setRecording(false); setPaused(false) }

  const T = THEMES[variant] || THEMES.A
  const recActive = recording && !paused

  const timer = pad(Math.floor(elapsed / 60)) + ':' + pad(elapsed % 60)
  const centi = pad((elapsed * 37) % 100)

  const waveBars = []
  for (let i = 0; i < 54; i++) {
    const base = 26 + Math.round(34 * Math.abs(Math.sin(i * 0.5)) + 30 * Math.abs(Math.sin(i * 0.17 + 1)))
    waveBars.push({ h: Math.max(12, Math.min(100, base)), dur: (0.55 + ((i * 7) % 5) * 0.16).toFixed(2), delay: (((i * 13) % 9) * 0.07).toFixed(2) })
  }
  const miniBars = []
  for (let i = 0; i < 30; i++) miniBars.push({ h: 25 + Math.round(70 * Math.abs(Math.sin(i * 0.8))) })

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

  const sessions = [
    { ext: 'WAV', name: '제품 출시 마케팅 회의', meta: '24:18 · 06.21 · whisper, gpt-4o', status: '완료', statusColor: T.good },
    { ext: 'M4A', name: '김민수 사용자 인터뷰 #08', meta: '41:52 · 06.20 · gpt-4o', status: '완료', statusColor: T.good },
    { ext: 'MP3', name: '주간 스프린트 회고', meta: '18:07 · 06.18 · whisper', status: '요약대기', statusColor: T.accent },
  ]

  const p1 = Math.min(100, Math.round(prog * 1.5))
  const p2 = Math.min(100, prog)
  const p1Str = p1 + '%', p2Str = p2 + '%'

  const tabDefs = [['split', '분할 보기'], ['orig', '원문'], ['summary', '요약']]
  const tabs = tabDefs.map((d) => {
    const act = summaryTab === d[0]
    return { key: d[0], label: d[1], bg: act ? T.accent : 'transparent', fg: act ? T.accentText : T.textDim }
  })
  const showOrig = summaryTab === 'split' || summaryTab === 'orig'
  const showSummary = summaryTab === 'split' || summaryTab === 'summary'
  const sumCols = summaryTab === 'split' ? '1fr 1fr' : '1fr'

  const recStatus = paused ? '일시정지됨' : (recording ? '녹음 중' : '녹음 대기')
  const noGt = !gt

  const rootStyle = {
    '--bg': T.bg, '--bg2': T.bg2, '--panel': T.panel, '--panelAlt': T.panelAlt,
    '--border': T.border, '--borderStrong': T.borderStrong, '--accent': T.accent,
    '--accentText': T.accentText, '--accentSoft': T.accentSoft, '--accent2': T.accent2,
    '--text': T.text, '--textDim': T.textDim, '--textFaint': T.textFaint,
    '--good': T.good, '--bad': T.bad, '--p1': p1Str, '--p2': p2Str,
    '--wavePlay': recActive ? 'running' : 'paused', '--recPlay': recActive ? 'running' : 'paused',
    minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)',
    fontFamily: "'Pretendard', system-ui, sans-serif", position: 'relative', overflowX: 'hidden',
  }

  const noiseUrl = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

  return (
    <div style={rootStyle}>
      {/* 배경 텍스처 / 비네트 */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', backgroundImage: noiseUrl, backgroundSize: '160px 160px', opacity: 0.045, mixBlendMode: 'multiply' }} />
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', background: 'radial-gradient(120% 65% at 50% -8%, rgba(255,255,255,0.6) 0%, transparent 55%)' }} />
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', background: 'radial-gradient(120% 90% at 50% 118%, var(--accentSoft) 0%, transparent 42%)' }} />
      {/* 레퍼런스 프레임 + 틱 */}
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
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--textDim)' }}>ECHO{' · '}STT{' '}WORKBENCH</div>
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
              <div>SESSION{' · '}<span style={{ color: 'var(--text)' }}>#0428</span></div>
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
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1px', color: 'var(--textFaint)', whiteSpace: 'nowrap' }}>INPUT · MacBook Pro 마이크</div>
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
              <button onClick={togglePause} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 9, padding: '14px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--text)', fontFamily: MONO, fontSize: 11, letterSpacing: '1.5px', whiteSpace: 'nowrap' }}>
                <span style={{ display: 'flex', gap: 3 }}><span style={{ width: 3, height: 13, background: 'currentColor' }} /><span style={{ width: 3, height: 13, background: 'currentColor' }} /></span>{paused ? '재개' : '일시정지'}
              </button>
              <button onClick={stopRec} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 9, padding: '14px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 11, letterSpacing: '1.5px', whiteSpace: 'nowrap' }}>
                <span style={{ width: 12, height: 12, background: 'currentColor' }} />정지
              </button>
              <div style={{ flex: 1 }} />
              <button onClick={() => goStep(1)} style={{ cursor: 'pointer', padding: '15px 26px', background: 'var(--accent)', color: 'var(--accentText)', border: 'none', fontFamily: MONO, fontSize: 12, fontWeight: 700, letterSpacing: '1.5px', clipPath: 'polygon(0 0,100% 0,100% 100%,10px 100%,0 calc(100% - 10px))', whiteSpace: 'nowrap' }}>변환 시작 →</button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ background: 'var(--panel)', border: '1px dashed var(--borderStrong)', padding: '30px 24px', textAlign: 'center' }}>
              <div style={{ width: 48, height: 48, margin: '0 auto 14px', border: '2px solid var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', clipPath: 'polygon(0 0,calc(100% - 10px) 0,100% 10px,100% 100%,10px 100%,0 calc(100% - 10px))' }}>
                <span style={{ fontFamily: MONO, color: 'var(--accent)', fontSize: 20, lineHeight: 1 }}>↧</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>오디오 파일을 끌어다 놓기</div>
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '0.5px', color: 'var(--textFaint)', lineHeight: 1.7, marginBottom: 16 }}>WAV · MP3 · M4A · FLAC<br />최대 500MB</div>
              <button style={{ cursor: 'pointer', padding: '10px 18px', background: 'transparent', border: '1px solid var(--accent)', color: 'var(--accent)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>파일 선택</button>
            </div>

            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 18px', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>최근 세션</span>
                <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1.5px', color: 'var(--textFaint)' }}>RECENT · 3</span>
              </div>
              {sessions.map((r, i) => (
                <div key={i} className="session-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
                  <div style={{ width: 30, height: 30, flex: 'none', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 9, color: 'var(--textDim)' }}>{r.ext}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</div>
                    <div style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textFaint)', marginTop: 3, letterSpacing: '0.5px' }}>{r.meta}</div>
                  </div>
                  <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', color: r.statusColor, border: `1px solid ${r.statusColor}` }}>{r.status}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        )}

        {/* ===== STEP 1 — 변환 ===== */}
        {step === 1 && (
        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 18, background: 'var(--panel)', border: '1px solid var(--border)', padding: '16px 20px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, height: 30 }}>
                {miniBars.map((m, i) => (
                  <div key={i} style={{ width: 2, height: `${m.h}%`, background: 'var(--textDim)' }} />
                ))}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>제품_출시_마케팅_회의.wav</div>
                <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--textFaint)', marginTop: 3 }}>24:18 · 48kHz · 12.4MB</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button onClick={() => setErrorMode((e) => !e)} style={{ cursor: 'pointer', padding: '9px 14px', background: errorMode ? 'var(--bad)' : 'transparent', border: '1px solid var(--bad)', color: errorMode ? '#fff' : 'var(--bad)', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', whiteSpace: 'nowrap' }}>⚠ 에러 상태</button>
              <button onClick={() => goStep(0)} style={{ cursor: 'pointer', padding: '9px 14px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', whiteSpace: 'nowrap' }}>← 다시 녹음</button>
              <button onClick={() => goStep(2)} style={{ cursor: 'pointer', padding: '9px 16px', background: 'var(--accent)', color: 'var(--accentText)', border: 'none', fontFamily: MONO, fontSize: 10, fontWeight: 700, letterSpacing: '1px', whiteSpace: 'nowrap' }}>결과 비교 →</button>
            </div>
          </div>

          <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: '2px', color: 'var(--textDim)', marginBottom: 14 }}>STT ENGINES · 동시 변환 중</div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            {/* engine 1 */}
            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', padding: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontWeight: 700, fontSize: 15 }}>faster-whisper</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: '1px solid var(--accent2)', color: 'var(--accent2)' }}>LOCAL</span></div>
                <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>{p1Str}</span>
              </div>
              <div style={{ height: 8, background: 'var(--bg2)', border: '1px solid var(--border)', marginBottom: 16 }}>
                <div style={{ height: '100%', width: 'var(--p1)', background: 'var(--accent)', transition: 'width .14s linear' }} />
              </div>
              {p1 >= 100 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: MONO, fontSize: 11, color: 'var(--good)' }}><span style={{ width: 14, height: 14, border: '1px solid var(--good)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9 }}>✓</span>변환 완료 · 6.2초</div>
              ) : (
                <div style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--textDim)', lineHeight: 1.9 }}>
                  <div>▸ 오디오 디코딩 완료</div>
                  <div>▸ VAD 세그먼트 분할 · 18개 청크</div>
                  <div style={{ color: 'var(--accent)' }}>▸ 추론 중 · int8 / beam 5 …</div>
                </div>
              )}
            </div>

            {/* engine 2 */}
            {errorMode ? (
              <div style={{ background: 'var(--panel)', border: '1px solid var(--bad)', padding: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontWeight: 700, fontSize: 15 }}>gpt-4o-transcribe</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: '1px solid var(--textFaint)', color: 'var(--textFaint)' }}>CLOUD</span></div>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--bad)', fontWeight: 700 }}>FAILED</span>
                </div>
                <div style={{ border: '1px solid var(--bad)', background: 'var(--accentSoft)', padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: 'var(--bad)', fontWeight: 700, fontSize: 13, marginBottom: 8 }}><span style={{ width: 18, height: 18, border: '1.5px solid var(--bad)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>!</span>변환 실패</div>
                  <div style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--textDim)', lineHeight: 1.8 }}>ERR_TIMEOUT · 게이트웨이 응답 없음 (504)<br />업로드 14.2MB / 60초 제한 초과</div>
                </div>
                <button style={{ cursor: 'pointer', width: '100%', padding: 11, background: 'transparent', border: '1px solid var(--bad)', color: 'var(--bad)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>↻ 다시 시도</button>
              </div>
            ) : (
              <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', padding: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontWeight: 700, fontSize: 15 }}>gpt-4o-transcribe</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: '1px solid var(--textFaint)', color: 'var(--textFaint)' }}>CLOUD</span></div>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>{p2Str}</span>
                </div>
                <div style={{ height: 8, background: 'var(--bg2)', border: '1px solid var(--border)', marginBottom: 16 }}>
                  <div style={{ height: '100%', width: 'var(--p2)', background: 'var(--accent)', transition: 'width .14s linear' }} />
                </div>
                {p2 >= 100 ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: MONO, fontSize: 11, color: 'var(--good)' }}><span style={{ width: 14, height: 14, border: '1px solid var(--good)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9 }}>✓</span>변환 완료 · 11.3초</div>
                ) : (
                  <div style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--textDim)', lineHeight: 1.9 }}>
                    <div>▸ 멀티파트 업로드 완료</div>
                    <div>▸ 큐 대기 → 처리 시작</div>
                    <div style={{ color: 'var(--accent)' }}>▸ 스트리밍 응답 수신 중 …</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
        )}

        {/* ===== STEP 2 — 비교 ===== */}
        {step === 2 && (
        <section>
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ fontWeight: 700, fontSize: 13 }}>정답 텍스트</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1.5px', color: 'var(--textFaint)' }}>GROUND TRUTH</span></div>
              <button onClick={() => setGt((g) => !g)} style={{ cursor: 'pointer', padding: '7px 12px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', whiteSpace: 'nowrap' }}>{gt ? '정답 텍스트 없음으로 보기' : '정답 텍스트 입력'}</button>
            </div>
            {gt ? (
              <div style={{ padding: '16px 18px' }}>
                <div style={{ fontSize: 13, lineHeight: 1.85, color: 'var(--textDim)', padding: 14, background: 'var(--bg2)', border: '1px solid var(--border)', borderLeft: '2px solid var(--accent)' }}>네, 그럼 오늘 회의 시작하겠습니다. 먼저 지난주 출시한 베타 버전 지표부터 공유드릴게요. 가입 전환율이 목표치였던 12%를 넘어서 14.3%를 기록했고요, 특히 모바일 유입이 전체의 60%를 차지했습니다…</div>
                <div style={{ fontFamily: MONO, fontSize: 10, color: 'var(--good)', marginTop: 10 }}>✓ CER 자동 계산 활성화 · 1,284자 기준</div>
              </div>
            ) : (
              <div style={{ padding: '24px 18px', textAlign: 'center', fontFamily: MONO, fontSize: 10.5, color: 'var(--textFaint)', letterSpacing: '0.5px' }}>정답 텍스트가 없습니다 · CER 미산출 (참고용 대조만 제공)</div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 12, fontFamily: MONO, fontSize: 10, letterSpacing: '0.5px', color: 'var(--textFaint)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 11, height: 11, background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)' }} />두 결과의 차이</span>
            <span>좌우 동일 음성 · 2개 엔진 대조</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            {/* col 1 */}
            <div className="corner-tl" style={{ background: 'var(--panel)', border: '1px solid var(--border)' }}>
              <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}><span style={{ fontWeight: 800, fontSize: 16 }}>faster-whisper</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: '1px solid var(--accent2)', color: 'var(--accent2)' }}>LOCAL</span></div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <div style={{ flex: 1, padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--border)' }}><div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--textFaint)', letterSpacing: '1px' }}>소요시간</div><div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4 }}>6.2<span style={{ fontSize: 11, color: 'var(--textDim)' }}>초</span></div></div>
                  <div style={{ flex: 1, padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--accent2)' }}><div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--textFaint)', letterSpacing: '1px' }}>CER</div>
                    {gt ? <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4, color: 'var(--accent2)' }}>4.7<span style={{ fontSize: 11 }}>%</span></div>
                       : <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4, color: 'var(--textFaint)' }}>—</div>}
                  </div>
                </div>
              </div>
              <div style={{ padding: 20, maxHeight: 320, overflow: 'auto', fontSize: 13.5, lineHeight: 1.95 }}>
                <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--accent)', marginRight: 4 }}>[02:14]</span> 네 그럼 오늘 회의 시작하겠습니다. 먼저 지난주 출시한 베타 버전 지표부터 공유드릴게요. 가입 전환율이 목표치였던 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>십이 퍼센트</span>를 넘어서 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>십사 점 삼 퍼센트</span>를 기록했고요, 특히 모바일 유입이 전체의 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>육십 퍼센트</span>를 차지했습니다. 다만 온보딩 이탈률이 생각보다 높아서 이 부분은 다음 스프린트에서 개선이 필요할 것 같습니다.<br /><br />
                <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--accent)', marginRight: 4 }}>[04:38]</span> 네 맞습니다. 지금까지 여덟 분 정도 인터뷰를 진행했는데, 공통적으로 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>첫 화면에서 뭘 해야 할지 모르겠다</span>는 피드백이 많았습니다.
              </div>
              <div style={{ display: 'flex', gap: 18, padding: '13px 20px', borderTop: '1px solid var(--border)', fontFamily: MONO, fontSize: 9.5, color: 'var(--textFaint)', letterSpacing: '0.5px' }}><span>글자수 1,237</span><span>단어 312</span><span>신뢰도 0.91</span></div>
            </div>

            {/* col 2 */}
            <div className="corner-tl" style={{ background: 'var(--panel)', border: '1px solid var(--accent)' }}>
              <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}><span style={{ fontWeight: 800, fontSize: 16 }}>gpt-4o-transcribe</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', padding: '3px 7px', border: '1px solid var(--accent)', color: 'var(--accent)', background: 'var(--accentSoft)' }}>BEST</span></div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <div style={{ flex: 1, padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--border)' }}><div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--textFaint)', letterSpacing: '1px' }}>소요시간</div><div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4 }}>11.3<span style={{ fontSize: 11, color: 'var(--textDim)' }}>초</span></div></div>
                  <div style={{ flex: 1, padding: '10px 12px', background: 'var(--bg2)', border: '1px solid var(--good)' }}><div style={{ fontFamily: MONO, fontSize: 9, color: 'var(--textFaint)', letterSpacing: '1px' }}>CER</div>
                    {gt ? <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4, color: 'var(--good)' }}>1.5<span style={{ fontSize: 11 }}>%</span></div>
                       : <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, marginTop: 4, color: 'var(--textFaint)' }}>—</div>}
                  </div>
                </div>
              </div>
              <div style={{ padding: 20, maxHeight: 320, overflow: 'auto', fontSize: 13.5, lineHeight: 1.95 }}>
                <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--accent)', marginRight: 4 }}>[02:14]</span> 네, 그럼 오늘 회의 시작하겠습니다. 먼저 지난주 출시한 베타 버전 지표부터 공유드릴게요. 가입 전환율이 목표치였던 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>12%</span>를 넘어서 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>14.3%</span>를 기록했고요, 특히 모바일 유입이 전체의 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>60%</span>를 차지했습니다. 다만 온보딩 이탈률이 생각보다 높아서 이 부분은 다음 스프린트에서 개선이 필요할 것 같습니다.<br /><br />
                <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--accent)', marginRight: 4 }}>[04:38]</span> 네, 맞습니다. 지금까지 여덟 분 정도 인터뷰를 진행했는데, 공통적으로 <span style={{ background: 'var(--accentSoft)', borderBottom: '2px solid var(--accent)', padding: '0 2px' }}>"첫 화면에서 뭘 해야 할지 모르겠다"</span>는 피드백이 많았습니다.
              </div>
              <div style={{ display: 'flex', gap: 18, padding: '13px 20px', borderTop: '1px solid var(--border)', fontFamily: MONO, fontSize: 9.5, color: 'var(--textFaint)', letterSpacing: '0.5px' }}><span>글자수 1,245</span><span>단어 318</span><span>신뢰도 0.98</span></div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22 }}>
            <button onClick={() => goStep(1)} style={{ cursor: 'pointer', padding: '13px 20px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 11, letterSpacing: '1px' }}>← 변환</button>
            <button onClick={() => goStep(3)} style={{ cursor: 'pointer', padding: '13px 24px', background: 'var(--accent)', color: 'var(--accentText)', border: 'none', fontFamily: MONO, fontSize: 12, fontWeight: 700, letterSpacing: '1.5px', clipPath: 'polygon(0 0,100% 0,100% 100%,10px 100%,0 calc(100% - 10px))' }}>요약 생성 →</button>
          </div>
        </section>
        )}

        {/* ===== STEP 3 — 요약 ===== */}
        {step === 3 && (
        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <div style={{ display: 'flex', gap: 0, border: '1px solid var(--border)' }}>
              {tabs.map((t) => (
                <button key={t.key} onClick={() => setSummaryTab(t.key)} style={{ cursor: 'pointer', padding: '11px 20px', background: t.bg, color: t.fg, border: 'none', fontFamily: MONO, fontSize: 11, fontWeight: 700, letterSpacing: '1px' }}>{t.label}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button style={{ cursor: 'pointer', padding: '11px 16px', background: 'transparent', border: '1px solid var(--borderStrong)', color: 'var(--textDim)', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', whiteSpace: 'nowrap' }}>↻ 다시 생성</button>
              <button style={{ cursor: 'pointer', padding: '11px 16px', background: 'transparent', border: '1px solid var(--accent)', color: 'var(--accent)', fontFamily: MONO, fontSize: 10, letterSpacing: '1px', whiteSpace: 'nowrap' }}>내보내기 ⬇ MD · PDF</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: sumCols, gap: 20, alignItems: 'start' }}>
            {/* 원문 */}
            {showOrig && (
            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 20px', borderBottom: '1px solid var(--border)' }}><span style={{ fontWeight: 700, fontSize: 13 }}>원문 TRANSCRIPT</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', color: 'var(--textFaint)' }}>gpt-4o · 24:18</span></div>
              <div style={{ padding: 22, maxHeight: 460, overflow: 'auto', fontSize: 13.5, lineHeight: 2 }}>
                <div style={{ marginBottom: 18 }}><span style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1px', padding: '3px 8px', background: 'var(--accentSoft)', color: 'var(--accent)', marginRight: 8 }}>발표자 A</span><span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--textFaint)' }}>02:14</span><div style={{ marginTop: 8 }}>네, 그럼 오늘 회의 시작하겠습니다. 먼저 지난주 출시한 베타 버전 지표부터 공유드릴게요. 가입 전환율이 목표치였던 12%를 넘어서 14.3%를 기록했고요, 특히 모바일 유입이 전체의 60%를 차지했습니다. 다만 온보딩 이탈률이 생각보다 높아서 이 부분은 다음 스프린트에서 개선이 필요할 것 같습니다. 김민수 님이 관련해서 사용자 인터뷰를 진행하고 계시죠?</div></div>
                <div style={{ marginBottom: 18 }}><span style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1px', padding: '3px 8px', background: 'var(--accentSoft)', color: 'var(--accent)', marginRight: 8 }}>김민수</span><span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--textFaint)' }}>04:38</span><div style={{ marginTop: 8 }}>네, 맞습니다. 지금까지 여덟 분 정도 인터뷰를 진행했는데, 공통적으로 "첫 화면에서 뭘 해야 할지 모르겠다"는 피드백이 많았습니다. 그래서 튜토리얼을 좀 더 직관적으로 바꾸는 방향을 제안드리고 싶습니다.</div></div>
                <div><span style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '1px', padding: '3px 8px', background: 'var(--accentSoft)', color: 'var(--accent)', marginRight: 8 }}>발표자 A</span><span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--textFaint)' }}>06:02</span><div style={{ marginTop: 8 }}>좋습니다. 그럼 튜토리얼 개편은 디자인팀하고 협의해서 다음 주 월요일까지 초안 잡아보는 걸로 하죠. 그리고 전환율 리포트는 제가 금요일에 정리해서 공유드리겠습니다.</div></div>
              </div>
            </div>
            )}

            {/* 요약 */}
            {showSummary && (
            <div className="corner-tr" style={{ background: 'var(--panel)', border: '1px solid var(--accent)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '15px 20px', borderBottom: '1px solid var(--border)' }}><span style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ width: 7, height: 7, background: 'var(--accent)', transform: 'rotate(45deg)' }} />AI 요약</span><span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: '1px', color: 'var(--textFaint)' }}>GPT-4o · 4.1초</span></div>
              <div style={{ padding: 22, maxHeight: 460, overflow: 'auto' }}>
                <div style={{ marginBottom: 22 }}>
                  <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--accent)', marginBottom: 10 }}>핵심 요약</div>
                  <div style={{ fontSize: 14, lineHeight: 1.8 }}>베타 출시 첫 주 가입 전환율이 목표(12%)를 크게 상회한 14.3%를 기록했으나, 온보딩 단계 이탈이 핵심 개선 과제로 확인됨. 다음 스프린트에서 튜토리얼 직관성 개선을 우선 진행하기로 결정.</div>
                </div>
                <div style={{ marginBottom: 22 }}>
                  <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--accent)', marginBottom: 10 }}>주요 논의</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                    <div style={{ display: 'flex', gap: 10, fontSize: 13, lineHeight: 1.6 }}><span style={{ color: 'var(--accent)' }}>▸</span>가입 전환율 14.3% — 목표치 12% 초과 달성</div>
                    <div style={{ display: 'flex', gap: 10, fontSize: 13, lineHeight: 1.6 }}><span style={{ color: 'var(--accent)' }}>▸</span>모바일 유입이 전체의 60% 차지</div>
                    <div style={{ display: 'flex', gap: 10, fontSize: 13, lineHeight: 1.6 }}><span style={{ color: 'var(--accent)' }}>▸</span>온보딩 이탈률 높음 — 사용자 8명 인터뷰 기준 "첫 화면 진입점 불명확"</div>
                  </div>
                </div>
                <div style={{ marginBottom: 22 }}>
                  <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--accent)', marginBottom: 10 }}>결정 사항</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ padding: '10px 12px', background: 'var(--bg2)', borderLeft: '2px solid var(--accent)', fontSize: 13 }}>다음 스프린트에서 온보딩 개선 최우선 진행</div>
                    <div style={{ padding: '10px 12px', background: 'var(--bg2)', borderLeft: '2px solid var(--accent)', fontSize: 13 }}>튜토리얼 직관성 개편 — 디자인팀 협의</div>
                  </div>
                </div>
                <div>
                  <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '2px', color: 'var(--accent)', marginBottom: 10 }}>액션 아이템</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 13px', border: '1px solid var(--border)' }}><span style={{ width: 15, height: 15, border: '1px solid var(--borderStrong)', flex: 'none' }} /><span style={{ flex: 1, fontSize: 13 }}>튜토리얼 개편 초안 작성</span><span style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textDim)' }}>디자인팀 · 월</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 13px', border: '1px solid var(--border)' }}><span style={{ width: 15, height: 15, border: '1px solid var(--borderStrong)', flex: 'none' }} /><span style={{ flex: 1, fontSize: 13 }}>전환율 리포트 정리·공유</span><span style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textDim)' }}>발표자 A · 금</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 13px', border: '1px solid var(--border)' }}><span style={{ width: 15, height: 15, border: '1px solid var(--borderStrong)', flex: 'none' }} /><span style={{ flex: 1, fontSize: 13 }}>사용자 인터뷰 결과 종합</span><span style={{ fontFamily: MONO, fontSize: 9.5, color: 'var(--textDim)' }}>김민수 · 금</span></div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
                  {['# 베타출시', '# 온보딩', '# 전환율', '# 사용자인터뷰'].map((tag) => (
                    <span key={tag} style={{ fontFamily: MONO, fontSize: 10, padding: '5px 9px', border: '1px solid var(--borderStrong)', color: 'var(--textDim)' }}>{tag}</span>
                  ))}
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
