"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { BrowserMultiFormatReader, DecodeHintType, BarcodeFormat } from "@zxing/library"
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

export function BarcodeScanner({ open, onOpenChange, onDetected }: Props) {
  const readerRef = useRef<BrowserMultiFormatReader | null>(null)
  const handledRef = useRef(false)
  const manualInputRef = useRef<HTMLInputElement>(null)
  // The <video> node lives in a ref, while `videoReady` state signals when it
  // is mounted in the DOM so the camera effect only runs once the real node is
  // available. The Dialog is a portal with an entry animation, so a plain ref
  // can still be null when `open` flips true — in that case zxing silently
  // spins up its own detached video element (the decode loop runs but the
  // on-screen video stays black).
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [videoReady, setVideoReady] = useState(false)
  const setVideoNode = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node
    setVideoReady(node !== null)
  }, [])
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting")
  const [errorMsg, setErrorMsg] = useState("")
  const [manual, setManual] = useState("")
  const [manualError, setManualError] = useState("")

  // Reset the scanner UI whenever the dialog is (re)opened. Adjusting state
  // during render avoids a synchronous setState inside an effect.
  const [prevOpen, setPrevOpen] = useState(open)
  if (prevOpen !== open) {
    setPrevOpen(open)
    if (open) {
      setStatus("starting")
      setErrorMsg("")
      setManual("")
      setManualError("")
    }
  }

  // Keep the latest callbacks in refs so the camera effect doesn't restart when
  // the parent passes new callback identities on every render.
  const onDetectedRef = useRef(onDetected)
  const onOpenChangeRef = useRef(onOpenChange)
  useEffect(() => {
    onDetectedRef.current = onDetected
    onOpenChangeRef.current = onOpenChange
  }, [onDetected, onOpenChange])

  useEffect(() => {
    if (status === "error") manualInputRef.current?.focus()
  }, [status])

  useEffect(() => {
    const videoNode = videoRef.current
    if (!open || !videoReady || !videoNode) return
    const videoEl: HTMLVideoElement = videoNode

    handledRef.current = false

    // Focus on standard retail barcode formats (EAN-13, UPC-A, EAN-8, UPC-E).
    const hints = new Map<DecodeHintType, unknown>()
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.UPC_A,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_E,
    ])
    hints.set(DecodeHintType.TRY_HARDER, true)

    const reader = new BrowserMultiFormatReader(hints, 300)
    readerRef.current = reader
    let cancelled = false
    let stream: MediaStream | null = null

    async function start() {
      try {
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
          const err = new Error("Insecure context")
          err.name = "InsecureContextError"
          throw err
        }

        // Acquire the stream ourselves and bind it to the visible <video> so we
        // are certain the on-screen element is the one showing the camera.
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        videoEl.srcObject = stream
        videoEl.setAttribute("playsinline", "true")
        await videoEl.play().catch(() => {})
        if (cancelled) return
        setStatus("scanning")

        // zxing just reads frames from the element we already set up and play.
        reader.decodeContinuously(videoEl, (result) => {
          if (cancelled || handledRef.current) return
          if (result) {
            const text = result.getText().replace(/\D/g, "")
            // Accept standard 8/12/13-digit retail barcodes.
            if (text.length >= 8 && text.length <= 14) {
              handledRef.current = true
              playBeep()
              onDetectedRef.current(text)
              onOpenChangeRef.current(false)
            }
          }
        })
      } catch (e) {
        if (cancelled) return
        console.log("[v0] Barcode scanner init failed:", e)
        setStatus("error")
        const errName = e instanceof Error ? e.name : ""
        setErrorMsg(
          errName === "NotAllowedError"
            ? "Camera access was denied. Enable camera permissions and try again, or enter the barcode below."
            : errName === "InsecureContextError"
              ? "Camera scanning needs a secure (HTTPS) connection. Enter the barcode below instead."
              : "Could not start the camera. Check that a camera is available, or enter the barcode below.",
        )
      }
    }

    start()

    return () => {
      cancelled = true
      readerRef.current?.reset()
      readerRef.current = null
      stream?.getTracks().forEach((t) => t.stop())
      videoEl.srcObject = null
    }
  }, [open, videoReady])

  function submitManual() {
    const code = manual.replace(/\D/g, "")
    if (!BARCODE_PATTERN.test(code)) {
      setManualError("Enter the 6–14 digits printed under the barcode.")
      manualInputRef.current?.focus()
      return
    }
    setManualError("")
    handledRef.current = true
    playBeep()
    onDetectedRef.current(code)
    onOpenChangeRef.current(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanBarcode className="size-5" />
            Scan barcode
          </DialogTitle>
          <DialogDescription>
            Point your camera at a product barcode (EAN-13 or UPC-A). Detection is automatic.
          </DialogDescription>
        </DialogHeader>

        <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-border bg-black">
          <video ref={setVideoNode} className="size-full object-cover" autoPlay playsInline muted />

          {/* Aiming guide */}
          {status === "scanning" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-1/3 w-4/5 rounded-lg border-2 border-primary/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}

          {status === "starting" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-6 animate-spin" />
              Starting camera...
            </div>
          )}

          {status === "error" && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
              {errorMsg}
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
              className="h-11 flex-1 rounded-md border-0 bg-inset px-3.5 text-sm shadow-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring/40"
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
    </Dialog>
  )
}
