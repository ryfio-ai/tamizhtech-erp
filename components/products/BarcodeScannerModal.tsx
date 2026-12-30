"use client";

import React, { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, IScannerControls } from "@zxing/browser";
import { Camera, Search, AlertCircle } from "lucide-react";
import { ResponsiveDrawer } from "@/components/shared/ResponsiveDrawer";
import { Button } from "@/components/ui/button";

interface BarcodeScannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
}

export function BarcodeScannerModal({
  open,
  onOpenChange,
  onDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!open) {
      controlsRef.current?.stop();
      controlsRef.current = null;
      setScanning(false);
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setManualCode("");

    async function startScanner() {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access is not available in this browser. Enter SKU manually below.");
        return;
      }

      if (!videoRef.current) return;
      setScanning(true);

      try {
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (cancelled) return;
            if (result) {
              const text = result.getText().trim();
              if (text) {
                controlsRef.current?.stop();
                controlsRef.current = null;
                onDetected(text);
                onOpenChange(false);
              }
            }
          }
        );

        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;
      } catch (err: any) {
        if (!cancelled) {
          setCameraError(
            err?.message?.includes("Permission") || err?.name === "NotAllowedError"
              ? "Camera permission denied. Allow camera access or type SKU manually below."
              : "No camera detected or stream unavailable. Enter SKU manually below."
          );
          setScanning(false);
        }
      }
    }

    const timer = setTimeout(startScanner, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controlsRef.current?.stop();
      controlsRef.current = null;
      setScanning(false);
    };
  }, [open, onDetected, onOpenChange]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onDetected(cleaned);
    onOpenChange(false);
  };

  return (
    <ResponsiveDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Scan Inventory Barcode / SKU"
      description="Point your device camera at a SKU Code-128 or QR label, or enter the code manually."
      footer={
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          className="w-full sm:w-auto min-h-[44px]"
        >
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950 aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            playsInline
            muted
          />
          {scanning && !cameraError && (
            <div className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-brand shadow-[0_0_8px_#FF6B00]" />
          )}
          {!scanning && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/70 text-xs gap-2">
              <Camera className="w-6 h-6 text-brand" />
              <span>Starting camera...</span>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
        )}

        <form onSubmit={handleManualSubmit} className="space-y-2 pt-2 border-t border-border">
          <label
            htmlFor="manual-barcode-input"
            className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Manual / Handheld USB Scanner Entry
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="manual-barcode-input"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Scan or type SKU (e.g. TTRC-MOT-001)..."
              className="flex-1 min-h-[44px] px-3.5 text-sm bg-background text-foreground border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
            />
            <Button type="submit" disabled={!manualCode.trim()} className="min-h-[44px]">
              <Search className="w-4 h-4 mr-1.5" />
              Lookup Item
            </Button>
          </div>
        </form>
      </div>
    </ResponsiveDrawer>
  );
}
