"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  BarcodeFormat,
  BrowserMultiFormatReader,
  ChecksumException,
  DecodeHintType,
  FormatException,
  NotFoundException,
} from "@zxing/library"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, ScanBarcode } from "lucide-react"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDetected: (barcode: string) => void
}

/** Play a short, soft beep using the Web Audio API (no asset needed). */
function playBeep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = "sine"
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.2)
    osc.onended = () => ctx.close().catch(() => {})
  } catch {
    // Audio is best-effort only.
  }
}

const BARCODE_PATTERN = /^\d{6,14}$/

type CameraSession = {
  video: HTMLVideoElement
  reader: BrowserMultiFormatReader
  stream?: MediaStream
  onEnded: () => void
}

export function BarcodeScanner({ open, onOpenChange, onDetected }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <ScannerContent onOpenChange={onOpenChange} onDetected={onDetected} />}
    </Dialog>
  )
}

function ScannerContent({ onOpenChange, onDetected }: Omit<Props, "open">) {
  const cameraRef = useRef<CameraSession | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const handledRef = useRef(false)
  const manualInputRef = useRef<HTMLInputElement>(null)
  const callbacks = useRef({ onDetected, onOpenChange })
  const [status, setStatus] = useState<"idle" | "starting" | "resume" | "scanning" | "error">("idle")
  const [errorMsg, setErrorMsg] = useState("")
  const [manual, setManual] = useState("")
  const [manualError, setManualError] = useState("")

  const releaseCamera = useCallback(() => {
    const session = cameraRef.current
    if (!session) return
    cameraRef.current = null
    session.reader.reset()
    session.stream?.getTracks().forEach((track) => {
      track.removeEventListener("ended", session.onEnded)
      track.stop()
    })
    session.video.srcObject = null
  }, [])

  useEffect(() => releaseCamera, [releaseCamera])
  useEffect(() => {
    callbacks.current = { onDetected, onOpenChange }
  }, [onDetected, onOpenChange])

  function finish(code: string) {
    if (handledRef.current) return
    handledRef.current = true
    releaseCamera()
    playBeep()
    callbacks.current.onDetected(code)
    callbacks.current.onOpenChange(false)
  }

  function cameraFailed(message: string) {
    releaseCamera()
    setErrorMsg(message)
    setStatus("error")
  }

  async function playCamera(session: CameraSession) {
    try {
      await session.video.play()
    } catch (error) {
      if (cameraRef.current !== session) return
      // Some mobile browsers require another tap after the permission prompt.
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        setStatus("resume")
      } else {
        cameraFailed("Could not display the camera. Try again or enter the barcode below.")
      }
      return
    }
    if (cameraRef.current !== session) return
    setStatus("scanning")

    session.reader.decodeContinuously(session.video, (result, error) => {
      if (cameraRef.current !== session) return
      const code = result?.getText()
      if (code && BARCODE_PATTERN.test(code)) {
        finish(code)
      } else if (error && !(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException)) {
        cameraFailed("Could not read from the camera. Try again or enter the barcode below.")
      }
    })
  }

  async function startCamera() {
    const video = videoRef.current
    if (!video || cameraRef.current || handledRef.current) return
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraFailed(window.isSecureContext
        ? "Camera scanning is unavailable in this browser. Enter the barcode below."
        : "Camera scanning needs a secure (HTTPS) connection. Enter the barcode below instead.")
      return
    }

    const hints = new Map<DecodeHintType, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.UPC_A, BarcodeFormat.EAN_8, BarcodeFormat.UPC_E]],
      [DecodeHintType.TRY_HARDER, true],
    ])
    const session: CameraSession = {
      video,
      reader: new BrowserMultiFormatReader(hints, 300),
      onEnded: () => {
        if (cameraRef.current === session) {
          cameraFailed("The camera stopped. Try again or enter the barcode below.")
        }
      },
    }
    cameraRef.current = session
    setStatus("starting")

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      if (cameraRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      session.stream = stream
      stream.getVideoTracks().forEach((track) => track.addEventListener("ended", session.onEnded))
      video.muted = true
      video.srcObject = stream
      await playCamera(session)
    } catch (error) {
      if (cameraRef.current !== session) return
      cameraFailed(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Camera access was denied. Enable camera permissions and try again, or enter the barcode below."
        : "Could not start the camera. Try again or enter the barcode below.")
    }
  }

  function resumeCamera() {
    const session = cameraRef.current
    if (!session || status !== "resume") return
    setStatus("starting")
    void playCamera(session)
  }

  function submitManual() {
    const code = manual.replace(/\D/g, "")
    if (!BARCODE_PATTERN.test(code)) {
      setManualError("Enter the 6–14 digits printed under the barcode.")
      manualInputRef.current?.focus()
      return
    }
    finish(code)
  }

  return (
    <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ScanBarcode className="size-5" />
          Scan barcode
        </DialogTitle>
        <DialogDescription>
          Point your camera at a product barcode. Detection is automatic.
        </DialogDescription>
      </DialogHeader>

      <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-border bg-background">
        <video ref={videoRef} className="size-full object-cover" playsInline muted />

        {status === "scanning" ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <div className="h-1/3 w-4/5 rounded-lg border-2 border-primary/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background p-4 text-center text-sm text-foreground">
            {status === "starting" ? (
              <div role="status" className="flex flex-col items-center gap-2">
                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
                Starting camera...
              </div>
            ) : (
              <>
                {status === "error" && <p role="alert">{errorMsg}</p>}
                <Button type="button" onClick={status === "resume" ? resumeCamera : () => void startCamera()}>
                  {status === "resume" ? "Resume camera" : status === "error" ? "Retry camera" : "Start camera"}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="manual-barcode" className="text-sm font-semibold text-foreground">
          Or enter the barcode
        </label>
        <div className="flex gap-2">
          <Input
            ref={manualInputRef}
            id="manual-barcode"
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. 9300605090152"
            value={manual}
            onChange={(e) => {
              setManual(e.target.value)
              if (manualError) setManualError("")
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return
                e.preventDefault()
                submitManual()
              }
            }}
            aria-invalid={manualError ? true : undefined}
            aria-describedby={manualError ? "manual-barcode-error" : undefined}
            className="h-11 min-w-0 flex-1 rounded-md border-0 bg-inset px-3.5 text-sm shadow-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <Button
            type="button"
            className="h-11 shrink-0 rounded-xl px-5 font-semibold"
            onClick={submitManual}
          >
            Look up
          </Button>
        </div>
        {manualError ? (
          <p id="manual-barcode-error" className="text-xs text-destructive">
            {manualError}
          </p>
        ) : (
          <p className="text-xs text-faint">
            Typed from the label? Digits only, usually 8–13 numbers.
          </p>
        )}
      </div>
    </DialogContent>
  )
}
