import { useEffect, useRef, useState } from 'react'
import { Camera, SlidersHorizontal, X } from 'lucide-react'
import { clampOverlayOpacity, DEFAULT_OVERLAY_OPACITY } from './cameraGuide'

interface CameraGuideProps {
  baselineUrl: string
  onCapture: (blob: Blob) => void
  onClose: () => void
}

/**
 * Live camera view with the saved baseline photo ghosted on top as a
 * translucent overlay, so the user can visually line up furniture and
 * walls with the reference shot before capturing — instead of guessing the
 * right spot and hoping the alignment algorithm can fix it afterward.
 */
export function CameraGuide({ baselineUrl, onCapture, onClose }: CameraGuideProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [opacity, setOpacity] = useState(DEFAULT_OVERLAY_OPACITY)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is not available in this browser. Use the file picker instead.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach(track => track.stop())
          return
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          setReady(true)
        }
      } catch {
        setError('Camera permission was denied or no camera is available. Use the file picker instead.')
      }
    }

    void start()
    return () => {
      cancelled = true
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [])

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

  return (
    <div className="camera-guide" role="dialog" aria-label="Line up your shot with the baseline">
      <div className="camera-guide-stage">
        <video ref={videoRef} playsInline muted className="camera-guide-video" />
        <img
          src={baselineUrl}
          alt="Baseline reference, shown as a ghost to help you line up the shot"
          className="camera-guide-ghost"
          style={{ opacity }}
        />
        {error && <div className="camera-guide-error">{error}</div>}
        {!error && !ready && <div className="camera-guide-loading">Starting camera…</div>}
      </div>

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
