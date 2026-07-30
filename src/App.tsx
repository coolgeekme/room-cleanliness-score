import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, ChevronRight, ImagePlus, Lock, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { analyzeRoom, type AnalysisResult } from './analyze'
import { CameraGuide } from './CameraGuide'
import { clearBaseline, loadBaseline, saveBaseline } from './storage'

interface UploadCardProps {
  eyebrow: string
  title: string
  description: string
  blob: Blob | null
  saved?: boolean
  useGenericFilePicker?: boolean
  onSelect: (blob: Blob) => void
  onClear: () => void
  guideAction?: { label: string; onClick: () => void }
}

function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

function UploadCard({ eyebrow, title, description, blob, saved, useGenericFilePicker, guideAction, onSelect, onClear }: UploadCardProps) {
  const input = useRef<HTMLInputElement>(null)
  const preview = useObjectUrl(blob)
  const [dragging, setDragging] = useState(false)

  const choose = (files: FileList | null) => {
    const file = files?.[0]
    if (file?.type.startsWith('image/')) onSelect(file)
  }

  return (
    <section
      className={`upload-card ${dragging ? 'dragging' : ''} ${blob ? 'has-image' : ''}`}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files) }}
    >
      <div className="card-heading">
        <span className="step-label">{eyebrow}</span>
        {saved && <span className="saved-badge"><Check size={12} /> Saved on device</span>}
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      {preview ? (
        <div className="preview-wrap">
          <img src={preview} alt={`${title} preview`} />
          <div className="preview-actions">
            <button className="small-button" onClick={() => input.current?.click()}><RefreshCw size={14} /> Replace</button>
            <button className="icon-button" aria-label={`Remove ${title}`} onClick={onClear}><Trash2 size={15} /></button>
          </div>
        </div>
      ) : (
        <button className="drop-zone" onClick={() => input.current?.click()}>
          <span className="upload-icon"><ImagePlus size={24} /></span>
          <strong>Choose or drop a photo</strong>
          <span>JPG, PNG, HEIC, or WebP</span>
        </button>
      )}
      {guideAction && (
        <button className="camera-guide-launch" onClick={guideAction.onClick}>
          <Camera size={15} /> {guideAction.label}
        </button>
      )}
      <input
        ref={input}
        className="file-input"
        type="file"
        accept={useGenericFilePicker ? undefined : 'image/*'}
        onChange={event => choose(event.target.files)}
      />
    </section>
  )
}

function scoreLabel(score: number) {
  if (score >= 92) return { label: 'Baseline clean', detail: 'The room is very close to your reference.', tone: 'excellent' }
  if (score >= 80) return { label: 'Mostly tidy', detail: 'Only a few areas changed from the baseline.', tone: 'good' }
  if (score >= 65) return { label: 'Needs a reset', detail: 'There are noticeable changes to work through.', tone: 'fair' }
  return { label: 'Cleanup time', detail: 'Significant change was detected across the room.', tone: 'low' }
}

function App() {
  const [baseline, setBaseline] = useState<Blob | null>(null)
  const [current, setCurrent] = useState<Blob | null>(null)
  const [baselineSaved, setBaselineSaved] = useState(false)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const baselineUrl = useObjectUrl(baseline)

  useEffect(() => {
    void loadBaseline().then(saved => {
      if (saved) {
        setBaseline(saved)
        setBaselineSaved(true)
      }
    }).catch(() => undefined)
  }, [])

  const status = useMemo(() => result ? scoreLabel(result.score) : null, [result])

  const selectBaseline = async (blob: Blob) => {
    setBaseline(blob)
    setResult(null)
    setError(null)
    try {
      await saveBaseline(blob)
      setBaselineSaved(true)
    } catch {
      setBaselineSaved(false)
    }
  }

  const removeBaseline = async () => {
    setBaseline(null)
    setBaselineSaved(false)
    setResult(null)
    await clearBaseline().catch(() => undefined)
  }

  const compare = async () => {
    if (!baseline || !current) return
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const analysis = await analyzeRoom(baseline, current)
      setResult(analysis)
      requestAnimationFrame(() => document.querySelector('.results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The photos could not be compared. Try JPG or PNG files.')
    } finally {
      setLoading(false)
    }
  }

  const resetCurrent = () => {
    setCurrent(null)
    setResult(null)
    setError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <main>
      <nav>
        <a className="brand" href="#top" aria-label="TidyScore home">
          <span className="brand-mark"><Check size={16} strokeWidth={3} /></span>
          TidyScore
        </a>
        <span className="privacy-pill"><Lock size={12} /> Photos stay on this device</span>
      </nav>

      <header id="top" className="hero">
        <span className="hero-kicker">Room reset, measured</span>
        <h1>How close is your room<br />to <em>baseline clean?</em></h1>
        <p>Upload your clean reference and a current photo. TidyScore compares what changed and gives you one simple score.</p>
        <div className="hero-steps">
          <span><b>01</b> Set baseline</span><ChevronRight size={14} />
          <span><b>02</b> Add today</span><ChevronRight size={14} />
          <span><b>03</b> See your score</span>
        </div>
      </header>

      <div className="upload-grid">
        <UploadCard
          eyebrow="Step 01 · Reference"
          title="Clean baseline"
          description="Use a photo that represents the room at its best. We'll remember it only on this device."
          blob={baseline}
          saved={baselineSaved}
          useGenericFilePicker
          onSelect={blob => void selectBaseline(blob)}
          onClear={() => void removeBaseline()}
        />
        <UploadCard
          eyebrow="Step 02 · Compare"
          title="Current room"
          description="For the best match, stand in roughly the same spot and point the camera in the same direction."
          blob={current}
          onSelect={blob => { setCurrent(blob); setResult(null); setError(null) }}
          onClear={resetCurrent}
          guideAction={baselineUrl ? { label: 'Line up with baseline', onClick: () => setGuideOpen(true) } : undefined}
        />
      </div>

      {guideOpen && baselineUrl && (
        <CameraGuide
          baselineUrl={baselineUrl}
          onClose={() => setGuideOpen(false)}
          onCapture={blob => {
            setCurrent(blob)
            setResult(null)
            setError(null)
            setGuideOpen(false)
          }}
        />
      )}

      <div className="compare-row">
        <button className="compare-button" disabled={!baseline || !current || loading} onClick={() => void compare()}>
          {loading ? <><RefreshCw className="spin" size={18} /> Analyzing on your device…</> : <>Compare room <ChevronRight size={17} /></>}
        </button>
        <span><ShieldCheck size={15} /> No upload. No account. No image storage.</span>
      </div>

      {error && <div className="error-message" role="alert">{error}</div>}

      {result && status && (
        <section className="results">
          <div className="results-heading">
            <div>
              <span className="step-label">Your result</span>
              <h2>Today compared with baseline</h2>
            </div>
            <button className="small-button" onClick={resetCurrent}><Camera size={15} /> Check again</button>
          </div>

          <div className="result-grid">
            <div className={`score-card ${status.tone}`}>
              <div className="score-ring" style={{ '--score': `${result.score * 3.6}deg` } as React.CSSProperties}>
                <div><strong>{result.score}</strong><span>%</span></div>
              </div>
              <h3>{status.label}</h3>
              <p>{status.detail}</p>
              <div className="score-meta">
                <span><b>{result.changedPercent}%</b> visually changed</span>
                <span><b>{result.matchQuality}%</b> photo match</span>
              </div>
            </div>

            <div className="zone-card">
              <div className="zone-header">
                <div>
                  <span className="step-label">Similarity by area</span>
                  <h3>Closeness to baseline</h3>
                </div>
                <span className="legend"><i /> Closer to baseline</span>
              </div>
              <div className="zone-list">
                {result.zones.map(zone => (
                  <div className="zone" key={zone.label}>
                    <div className="zone-title"><strong>{zone.label}</strong><b>{zone.score}%</b></div>
                    <div className="progress"><span style={{ width: `${zone.score}%` }} /></div>
                    <p>{zone.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="heatmap-card">
            <div className="heatmap-copy">
              <span className="step-label">Visual change map</span>
              <h3>See what changed</h3>
              <p>Warm areas show differences from the clean baseline. This can include clutter, moved furniture, bedding, or camera-angle differences.</p>
              <div className="heat-legend"><span>Low</span><i /><span>High change</span></div>
            </div>
            <img src={result.heatmapUrl} alt="Heatmap highlighting changes from the clean baseline" />
          </div>

          <p className="method-note"><b>Keep scores comparable:</b> use the same camera position, framing, and room layout each time. This is a visual change score—not a safety, hygiene, or medical assessment.</p>
        </section>
      )}

      <footer>
        <div><span className="brand-mark"><Check size={14} strokeWidth={3} /></span><b>TidyScore</b></div>
        <p>Private, local image comparison. Built for everyday room resets.</p>
      </footer>
    </main>
  )
}

export default App
