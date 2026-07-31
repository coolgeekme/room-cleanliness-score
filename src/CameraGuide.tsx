import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Maximize2, SlidersHorizontal, X } from 'lucide-react'
import { clampGhostOffset, clampGhostScale, clampOverlayOpacity, DEFAULT_GHOST_SCALE, DEFAULT_OVERLAY_OPACITY, filterRearLensDevices, labelForCameraDevice } from './cameraGuide'

interface CameraGuideProps {
  baselineUrl: string
  onCapture: (blob: Blob) => void
  onClose: () => void
}

interface LensOption {
  deviceId: string
  label: string
}

const PAN_LIMIT = 260

/**
 * Live camera view with the saved baseline photo ghosted on top as a
 * translucent, resizable/draggable overlay, so the user can visually line up
 * furniture and walls with the reference shot before capturing.
 *
 * Different lenses (ultra-wide vs. main vs. telephoto) frame the same room
 * very differently, so lining up the ghost isn't just a position problem —
 * the baseline and the live feed may simply have different fields of view
 * (e.g. baseline shot on the 1x lens, current shot attempted on the 0.5x
 * ultra-wide). Two complementary controls handle this:
 *   1. A lens picker, when the browser exposes multiple physical rear
 *      cameras as separate devices (notably iOS Safari) — switching to the
 *      same lens used for the baseline is the most reliable fix.
 *   2. Manual pinch/drag-to-fit on the ghost image itself, for browsers that
 *      don't expose per-lens devices, or when the exact original lens isn't
 *      known/available.
 */
export function CameraGuide({ baselineUrl, onCapture, onClose }: CameraGuideProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [opacity, setOpacity] = useState(DEFAULT_OVERLAY_OPACITY)
  const [ghostScale, setGhostScale] = useState(DEFAULT_GHOST_SCALE)
  const [ghostOffset, setGhostOffset] = useState({ x: 0, y: 0 })
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [lenses, setLenses] = useState<LensOption[]>([])
  const [activeLensId, setActiveLensId] = useState<string | null>(null)

  const startStream = useCallback(async (deviceId?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not available in this browser. Use the file picker instead.')
      return
    }
    try {
      setReady(false)
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      const previous = videoRef.current?.srcObject as MediaStream | null
      previous?.getTracks().forEach(track => track.stop())
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setReady(true)
        setError(null)
      }
      const track = stream.getVideoTracks()[0]
      const settings = track?.getSettings()
      if (settings?.deviceId) setActiveLensId(settings.deviceId)

      // Enumerate available rear lenses once we have camera permission —
      // device labels are blank until getUserMedia has been granted at
      // least once, so this has to happen after the first successful call.
      // Only devices whose label confirms a rear-facing lens are offered:
      // a naive "does the label mention wide/tele" match previously let the
      // front camera slip in as a lens option on some devices.
      const devices = await navigator.mediaDevices.enumerateDevices()
      const videoInputs = devices
        .filter(device => device.kind === 'videoinput')
        .map(device => ({ deviceId: device.deviceId, label: device.label }))
      const rearLenses = filterRearLensDevices(videoInputs)
      if (rearLenses.length > 1) {
        setLenses(rearLenses.map(device => ({
          deviceId: device.deviceId,
          label: labelForCameraDevice(device.label),
        })))
      }
    } catch {
      setError('Camera permission was denied or no camera is available. Use the file picker instead.')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (cancelled) return
      await startStream()
    })()
    return () => {
      cancelled = true
      const stream = videoRef.current?.srcObject as MediaStream | null
      stream?.getTracks().forEach(track => track.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const switchLens = (deviceId: string) => {
    void startStream(deviceId)
  }

  const capture = () => {
    const video = videoRef.current
    if (!video || video.videoWidth === 0) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(blob => { if (blob) onCapture(blob) }, 'image/jpeg', 0.92)
  }

  const resetGhostFit = () => {
    setGhostScale(DEFAULT_GHOST_SCALE)
    setGhostOffset({ x: 0, y: 0 })
  }

  // Pointer-drag-to-pan on the ghost image, plus a pinch gesture (two active
  // pointers) to resize it — this is how a user compensates for the live
  // camera using a different lens than the baseline was captured with.
  const dragState = useRef<{ pointers: Map<number, { x: number; y: number }>; startOffset: { x: number; y: number }; startScale: number; startDistance: number } | null>(null)
  const dragAnchor = useRef<{ x: number; y: number; offset: { x: number; y: number } } | null>(null)

  const handlePointerDown = (event: React.PointerEvent) => {
    // setPointerCapture can throw if the pointer id is no longer active by
    // the time this runs (observed with rapid multi-touch). Guard it so a
    // capture failure never aborts the pointer bookkeeping below — losing
    // track of a second/third finger would silently break pinch-to-resize.
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Ignore: capture is an optimization (keeps receiving events if the
      // finger drifts off the element), not a correctness requirement.
    }
    if (!dragState.current) {
      dragState.current = { pointers: new Map(), startOffset: ghostOffset, startScale: ghostScale, startDistance: 0 }
    }
    dragState.current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (dragState.current.pointers.size === 2) {
      const [a, b] = Array.from(dragState.current.pointers.values())
      dragState.current.startDistance = Math.hypot(a.x - b.x, a.y - b.y)
      dragState.current.startScale = ghostScale
      dragAnchor.current = null
    } else {
      dragAnchor.current = { x: event.clientX, y: event.clientY, offset: ghostOffset }
    }
  }

  const handlePointerMove = (event: React.PointerEvent) => {
    const state = dragState.current
    if (!state || !state.pointers.has(event.pointerId)) return
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (state.pointers.size === 2) {
      const [a, b] = Array.from(state.pointers.values())
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      if (state.startDistance > 0) {
        setGhostScale(clampGhostScale(state.startScale * (distance / state.startDistance)))
      }
    } else if (state.pointers.size === 1 && dragAnchor.current) {
      const dx = event.clientX - dragAnchor.current.x
      const dy = event.clientY - dragAnchor.current.y
      setGhostOffset({
        x: clampGhostOffset(dragAnchor.current.offset.x + dx, PAN_LIMIT),
        y: clampGhostOffset(dragAnchor.current.offset.y + dy, PAN_LIMIT),
      })
    }
  }

  const handlePointerUp = (event: React.PointerEvent) => {
    dragState.current?.pointers.delete(event.pointerId)
    if (dragState.current?.pointers.size === 0) {
      dragState.current = null
      dragAnchor.current = null
    }
  }

  return (
    <div className="camera-guide" role="dialog" aria-label="Line up your shot with the baseline">
      <div
        className="camera-guide-stage"
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <video ref={videoRef} playsInline muted className="camera-guide-video" />
        <img
          src={baselineUrl}
          alt="Baseline reference, shown as a ghost to help you line up the shot"
          className="camera-guide-ghost"
          draggable={false}
          style={{
            opacity,
            transform: `translate(-50%, -50%) translate(${ghostOffset.x}px, ${ghostOffset.y}px) scale(${ghostScale})`,
          }}
        />
        {error && <div className="camera-guide-error">{error}</div>}
        {!error && !ready && <div className="camera-guide-loading">Starting camera…</div>}
        {ready && (
          <div className="camera-guide-hint">
            <Maximize2 size={13} /> Drag to move, pinch to resize the ghost
          </div>
        )}
      </div>

      {lenses.length > 1 && (
        <div className="camera-guide-lenses" role="group" aria-label="Choose a camera lens">
          {lenses.map(lens => (
            <button
              key={lens.deviceId}
              className={`camera-guide-lens ${activeLensId === lens.deviceId ? 'active' : ''}`}
              onClick={() => switchLens(lens.deviceId)}
            >
              {lens.label}
            </button>
          ))}
        </div>
      )}

      <div className="camera-guide-controls">
        <label className="camera-guide-opacity">
          <SlidersHorizontal size={15} />
          <input
            type="range"
            min={15}
            max={85}
            value={Math.round(opacity * 100)}
            onChange={event => setOpacity(clampOverlayOpacity(Number(event.target.value) / 100))}
            aria-label="Ghost overlay strength"
          />
        </label>
        <button className="camera-guide-reset" onClick={resetGhostFit} aria-label="Reset ghost position and size">
          Reset fit
        </button>
        <button className="camera-guide-shutter" onClick={capture} disabled={!ready} aria-label="Capture photo">
          <Camera size={22} />
        </button>
        <button className="camera-guide-close" onClick={onClose} aria-label="Close camera guide">
          <X size={18} />
        </button>
      </div>
    </div>
  )
}
