"use client";

import { useEffect, useRef } from "react";

/** Small sparkline-style area chart tracking a signal's live P&L%. */
export default function ProfitChart({ data }: { data: number[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const padding = { top: 10, right: 14, bottom: 20, left: 40 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;

    ctx.clearRect(0, 0, w, h);

    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);
    const dataRange = dataMax - dataMin;

    // Use 15% padding on each side of the data range
    const pad = Math.max(dataRange * 0.15, 0.001);
    let minVal = dataMin - pad;
    let maxVal = dataMax + pad;

    // Ensure 0 is visible if data crosses zero
    if (minVal > 0) minVal = -pad * 0.3;
    if (maxVal < 0) maxVal = pad * 0.3;

    const range = maxVal - minVal || 0.002;

    const yScale = (v: number) => padding.top + chartH - ((v - minVal) / range) * chartH;
    const xScale = (i: number) => padding.left + (i / (data.length - 1)) * chartW;

    // Zero line
    const zeroY = yScale(0);
    ctx.strokeStyle = "rgba(113, 113, 122, 0.35)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padding.left, zeroY);
    ctx.lineTo(w - padding.right, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Grid + axis labels
    ctx.strokeStyle = "rgba(113, 113, 122, 0.08)";
    ctx.lineWidth = 1;
    const gridSteps = 3;
    for (let i = 0; i <= gridSteps; i++) {
      const val = minVal + (range * i) / gridSteps;
      const y = yScale(val);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();

      ctx.fillStyle = "rgba(113, 113, 122, 0.45)";
      ctx.font = "9px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(`${val >= 0 ? "+" : ""}${range < 0.1 ? val.toFixed(3) : val.toFixed(2)}%`, padding.left - 4, y + 3);
    }

    const currentVal = data[data.length - 1];
    const isPositive = currentVal >= 0;
    const lineColor = isPositive ? "#10b981" : "#f43f5e";

    ctx.save();
    ctx.shadowColor = isPositive ? "rgba(16, 185, 129, 0.6)" : "rgba(244, 63, 94, 0.6)";
    ctx.shadowBlur = 12;

    const fillColorTop = isPositive ? "rgba(16, 185, 129, 0.30)" : "rgba(244, 63, 94, 0.30)";
    const fillColorBottom = isPositive ? "rgba(16, 185, 129, 0.01)" : "rgba(244, 63, 94, 0.01)";

    const gradient = ctx.createLinearGradient(0, padding.top, 0, h - padding.bottom);
    gradient.addColorStop(0, fillColorTop);
    gradient.addColorStop(1, fillColorBottom);

    // Area
    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      const cx = (xScale(i - 1) + xScale(i)) / 2;
      ctx.quadraticCurveTo(xScale(i - 1), yScale(data[i - 1]), cx, (yScale(data[i - 1]) + yScale(data[i])) / 2);
    }
    ctx.quadraticCurveTo(
      xScale(data.length - 1),
      yScale(data[data.length - 1]),
      xScale(data.length - 1),
      yScale(data[data.length - 1]),
    );
    ctx.lineTo(xScale(data.length - 1), h - padding.bottom);
    ctx.lineTo(xScale(0), h - padding.bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    // Line
    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      const cx = (xScale(i - 1) + xScale(i)) / 2;
      ctx.quadraticCurveTo(xScale(i - 1), yScale(data[i - 1]), cx, (yScale(data[i - 1]) + yScale(data[i])) / 2);
    }
    ctx.lineTo(xScale(data.length - 1), yScale(data[data.length - 1]));
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // End dot
    const lastX = xScale(data.length - 1);
    const lastY = yScale(currentVal);

    ctx.beginPath();
    ctx.arc(lastX, lastY, 4, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = lineColor;
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${currentVal >= 0 ? "+" : ""}${range < 0.1 ? currentVal.toFixed(3) : currentVal.toFixed(2)}%`, lastX + 10, lastY + 3);
  }, [data]);

  const currentPnl = data.length > 0 ? data[data.length - 1] : 0;
  const isPositive = currentPnl >= 0;

  return (
    <div className="relative overflow-hidden rounded-lg border border-border-subtle bg-surface px-3 py-2">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-medium text-muted">Signal P&L</p>
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-1.5 w-1.5 animate-pulse rounded-full ${
              isPositive ? "bg-profit-500" : "bg-loss-500"
            }`}
          />
          {data.length > 0 && (
            <p
              className={`text-sm font-bold tabular ${isPositive ? "text-profit-500" : "text-loss-500"}`}
            >
              {isPositive ? "+" : ""}
              {Math.abs(currentPnl) < 0.1 ? currentPnl.toFixed(3) : currentPnl.toFixed(2)}%
            </p>
          )}
        </div>
      </div>
      <canvas ref={canvasRef} className="mt-1" style={{ width: "100%", height: "70px" }} />
    </div>
  );
}
