"use client";

import React, { useEffect, useRef, useState } from "react";
import bwipjs from "bwip-js";
import { Printer, Barcode } from "lucide-react";
import { ResponsiveDrawer } from "@/components/shared/ResponsiveDrawer";
import { Button } from "@/components/ui/button";

export interface LabelProduct {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  basePrice: number | null;
}

interface BarcodeLabelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: LabelProduct[];
}

function BarcodeCanvas({ text }: { text: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !text) return;
    try {
      bwipjs.toCanvas(canvas, {
        bcid: "code128",
        text,
        scale: 2,
        height: 11,
        includetext: true,
        textxalign: "center",
        textsize: 9,
      });
    } catch (err) {
      console.error("Barcode generation error:", err);
    }
  }, [text]);

  return (
    <canvas
      ref={canvasRef}
      className="max-w-full h-auto mx-auto bg-white p-1.5 rounded border border-border"
    />
  );
}

export function BarcodeLabelModal({
  open,
  onOpenChange,
  products,
}: BarcodeLabelModalProps) {
  const [copies, setCopies] = useState(1);

  const printableItems = products.filter((p) => Boolean(p.sku));

  const expandedLabels = printableItems.flatMap((p) =>
    Array.from({ length: Math.max(1, Math.min(24, copies)) }, (_, i) => ({
      ...p,
      copyIndex: i + 1,
    }))
  );

  return (
    <ResponsiveDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Print SKU Barcode Labels"
      description="Generate Code-128 inventory labels via bwip-js for shelving, bins, and kits."
      className="md:max-w-3xl"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto min-h-[44px]"
          >
            Close
          </Button>
          <Button
            type="button"
            onClick={() => window.print()}
            disabled={printableItems.length === 0}
            className="w-full sm:w-auto min-h-[44px]"
          >
            <Printer className="w-4 h-4 mr-1.5" />
            Print Labels ({expandedLabels.length})
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-muted/50 border border-border print-hide">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-foreground">
            <Barcode className="w-4 h-4 text-brand shrink-0" />
            <span>
              Generating labels for <strong>{printableItems.length}</strong> SKU(s)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="barcode-copies-input"
              className="text-xs font-medium text-muted-foreground"
            >
              Copies each:
            </label>
            <input
              id="barcode-copies-input"
              type="number"
              min={1}
              max={24}
              value={copies}
              onChange={(e) => setCopies(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
              className="w-20 min-h-[44px] h-10 px-2.5 text-sm text-center bg-card text-foreground border border-border rounded-lg"
            />
          </div>
        </div>

        {printableItems.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground border border-dashed border-border rounded-xl">
            No products with a SKU selected.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {expandedLabels.map((item) => (
              <div
                key={`${item.id}-${item.copyIndex}`}
                className="bg-white text-slate-900 border border-slate-300 rounded-lg p-3 flex flex-col items-center text-center gap-1.5 break-inside-avoid"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Tamizh Tech Private Limited
                </p>
                <p className="text-xs font-semibold line-clamp-1 text-slate-900">
                  {item.name}
                </p>
                <BarcodeCanvas text={item.sku || item.id} />
                <div className="flex items-center justify-between w-full text-[10px] text-slate-600 pt-1 border-t border-slate-200">
                  <span>{item.category || "Inventory"}</span>
                  <span className="font-bold text-slate-900">
                    {item.basePrice !== null && item.basePrice !== undefined
                      ? `₹${item.basePrice.toLocaleString("en-IN")}`
                      : "Quote"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ResponsiveDrawer>
  );
}
