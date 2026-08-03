"use client";

import { useReducedMotion } from "framer-motion";

export type HeroSlideArtId =
  | "bonus"
  | "trade"
  | "forex"
  | "funding"
  | "staking"
  | "portfolios"
  | "copy"
  | "algo";

type Props = {
  id: HeroSlideArtId;
  className?: string;
};

/** Animated inline SVG art for homepage hero slides. */
export default function HeroSlideArt({ id, className = "" }: Props) {
  const reduce = useReducedMotion();
  const anim = reduce ? "none" : undefined;

  return (
    <div className={`relative aspect-[16/10] w-full ${className}`} aria-hidden>
      <svg
        viewBox="0 0 640 400"
        className="h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={anim === "none" ? { animation: "none" } : undefined}
      >
        <defs>
          <linearGradient id="hx-brand" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#04ac79" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
          <linearGradient id="hx-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="55%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id="hx-panel" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#111113" />
          </linearGradient>
          <filter id="hx-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <style>{`
            @media (prefers-reduced-motion: reduce) {
              .hx-spin, .hx-pulse, .hx-float, .hx-draw, .hx-rise, .hx-dash, .hx-blink { animation: none !important; }
            }
            .hx-spin { animation: hx-spin 12s linear infinite; transform-origin: 320px 200px; }
            .hx-pulse { animation: hx-pulse 2.4s ease-in-out infinite; }
            .hx-float { animation: hx-float 3.2s ease-in-out infinite; }
            .hx-float-d { animation: hx-float 3.6s ease-in-out infinite 0.4s; }
            .hx-draw { stroke-dasharray: 420; animation: hx-draw 3.8s ease-in-out infinite; }
            .hx-rise { animation: hx-rise 2.8s ease-in-out infinite; transform-box: fill-box; transform-origin: bottom; }
            .hx-dash { stroke-dasharray: 6 8; animation: hx-dash 1.4s linear infinite; }
            .hx-blink { animation: hx-blink 1.6s ease-in-out infinite; }
            .hx-node { animation: hx-pulse 2.2s ease-in-out infinite; }
            @keyframes hx-spin { to { transform: rotate(360deg); } }
            @keyframes hx-pulse { 0%,100% { opacity: .55; } 50% { opacity: 1; } }
            @keyframes hx-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
            @keyframes hx-draw { 0% { stroke-dashoffset: 420; opacity: .3; } 45%,55% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: -420; opacity: .3; } }
            @keyframes hx-rise { 0%,100% { transform: scaleY(.72); opacity: .7; } 50% { transform: scaleY(1); opacity: 1; } }
            @keyframes hx-dash { to { stroke-dashoffset: -28; } }
            @keyframes hx-blink { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
          `}</style>
        </defs>

        {/* shared frame */}
        <rect
          x="24"
          y="28"
          width="592"
          height="344"
          rx="28"
          fill="url(#hx-panel)"
          stroke="rgba(255,255,255,0.08)"
        />
        <circle cx="54" cy="58" r="5" fill="#f43f5e" className="hx-blink" />
        <circle cx="74" cy="58" r="5" fill="#fbbf24" opacity="0.7" />
        <circle cx="94" cy="58" r="5" fill="#04ac79" opacity="0.85" />

        {id === "bonus" && <BonusArt />}
        {id === "trade" && <TradeArt />}
        {id === "forex" && <ForexArt />}
        {id === "funding" && <FundingArt />}
        {id === "staking" && <StakingArt />}
        {id === "portfolios" && <PortfoliosArt />}
        {id === "copy" && <CopyArt />}
        {id === "algo" && <AlgoArt />}
      </svg>
    </div>
  );
}

function BonusArt() {
  return (
    <g>
      <ellipse
        cx="320"
        cy="300"
        rx="120"
        ry="18"
        fill="#04ac79"
        opacity="0.12"
        className="hx-pulse"
      />
      <g className="hx-float" filter="url(#hx-glow)">
        <rect x="250" y="140" width="140" height="120" rx="16" fill="url(#hx-gold)" />
        <rect x="262" y="152" width="116" height="96" rx="10" fill="#b45309" opacity="0.35" />
        <text
          x="320"
          y="212"
          textAnchor="middle"
          fill="#09090b"
          fontSize="42"
          fontWeight="700"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          $30
        </text>
        <text
          x="320"
          y="238"
          textAnchor="middle"
          fill="#78350f"
          fontSize="14"
          fontWeight="600"
          letterSpacing="3"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          GOLD
        </text>
      </g>
      <circle cx="200" cy="160" r="10" fill="#fbbf24" className="hx-float-d" opacity="0.85" />
      <circle cx="430" cy="180" r="7" fill="#fde68a" className="hx-float" opacity="0.7" />
      <path
        d="M180 250c40-30 80-20 120 0s90 28 140-8"
        stroke="url(#hx-brand)"
        strokeWidth="2"
        className="hx-draw"
      />
    </g>
  );
}

function TradeArt() {
  const candles = [
    { x: 140, h: 70, up: true },
    { x: 190, h: 110, up: false },
    { x: 240, h: 90, up: true },
    { x: 290, h: 140, up: true },
    { x: 340, h: 85, up: false },
    { x: 390, h: 125, up: true },
    { x: 440, h: 95, up: true },
    { x: 490, h: 60, up: false },
  ];
  return (
    <g>
      <path
        d="M120 280 L180 240 L230 255 L290 180 L340 210 L400 150 L460 170 L520 130"
        stroke="url(#hx-brand)"
        strokeWidth="2.5"
        className="hx-draw"
      />
      {candles.map((c, i) => (
        <g key={c.x} className="hx-rise" style={{ animationDelay: `${i * 0.12}s` }}>
          <line
            x1={c.x + 10}
            y1={290 - c.h - 18}
            x2={c.x + 10}
            y2={290 + 12}
            stroke={c.up ? "#04ac79" : "#f43f5e"}
            strokeWidth="1.5"
            opacity="0.55"
          />
          <rect
            x={c.x}
            y={290 - c.h}
            width="20"
            height={c.h}
            rx="3"
            fill={c.up ? "#04ac79" : "#f43f5e"}
            opacity="0.9"
          />
        </g>
      ))}
      <text
        x="520"
        y="118"
        fill="#04ac79"
        fontSize="13"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        className="hx-pulse"
      >
        +2.4%
      </text>
    </g>
  );
}

function ForexArt() {
  return (
    <g>
      <g className="hx-spin" opacity="0.35">
        <circle cx="320" cy="200" r="110" stroke="#38bdf8" strokeWidth="1" strokeDasharray="4 10" />
        <circle cx="320" cy="200" r="78" stroke="#04ac79" strokeWidth="1" strokeDasharray="2 8" />
      </g>
      <g className="hx-float">
        <rect x="210" y="150" width="100" height="64" rx="14" fill="#1565C0" />
        <text
          x="260"
          y="190"
          textAnchor="middle"
          fill="white"
          fontSize="22"
          fontWeight="700"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          EUR
        </text>
      </g>
      <g className="hx-float-d">
        <rect x="330" y="170" width="100" height="64" rx="14" fill="#04ac79" />
        <text
          x="380"
          y="210"
          textAnchor="middle"
          fill="#09090b"
          fontSize="22"
          fontWeight="700"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          USD
        </text>
      </g>
      <path
        d="M310 182 L330 202 L310 222"
        stroke="#fafafa"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="hx-pulse"
      />
      <rect
        x="268"
        y="268"
        width="104"
        height="36"
        rx="10"
        fill="rgba(4,172,121,0.15)"
        stroke="#04ac79"
        strokeWidth="1.2"
      />
      <text
        x="320"
        y="292"
        textAnchor="middle"
        fill="#04ac79"
        fontSize="16"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        className="hx-pulse"
      >
        ×500
      </text>
    </g>
  );
}

function FundingArt() {
  const steps = [70, 110, 150, 190, 230];
  return (
    <g>
      {steps.map((h, i) => (
        <g key={h} className="hx-rise" style={{ animationDelay: `${i * 0.15}s` }}>
          <rect
            x={150 + i * 70}
            y={300 - h}
            width="48"
            height={h}
            rx="10"
            fill={i === 2 ? "#04ac79" : "rgba(255,255,255,0.08)"}
            stroke={i === 2 ? "#1dbf8e" : "rgba(255,255,255,0.12)"}
          />
          <text
            x={174 + i * 70}
            y={300 - h - 12}
            textAnchor="middle"
            fill={i === 2 ? "#04ac79" : "#71717a"}
            fontSize="11"
            fontWeight="600"
            fontFamily="ui-monospace, monospace"
          >
            {["5K", "10K", "25K", "50K", "100K"][i]}
          </text>
        </g>
      ))}
      <path
        d="M160 120 C240 90, 400 90, 480 130"
        stroke="url(#hx-gold)"
        strokeWidth="2"
        className="hx-dash"
      />
    </g>
  );
}

function StakingArt() {
  return (
    <g>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          className="hx-rise"
          style={{ animationDelay: `${i * 0.18}s` }}
          x={180 + i * 55}
          y={220 - i * 18}
          width="36"
          height={80 + i * 18}
          rx="8"
          fill={`rgba(4,172,121,${0.35 + i * 0.12})`}
        />
      ))}
      <g className="hx-float">
        <circle cx="420" cy="150" r="36" fill="rgba(4,172,121,0.18)" stroke="#04ac79" />
        <text
          x="420"
          y="156"
          textAnchor="middle"
          fill="#04ac79"
          fontSize="14"
          fontWeight="700"
          fontFamily="ui-monospace, monospace"
        >
          APY
        </text>
      </g>
      <path
        d="M170 300 C260 250, 360 250, 470 210"
        stroke="#38bdf8"
        strokeWidth="2"
        className="hx-draw"
      />
    </g>
  );
}

function PortfoliosArt() {
  return (
    <g>
      <g className="hx-spin" opacity="0.5">
        <circle cx="250" cy="200" r="70" stroke="#04ac79" strokeWidth="10" strokeDasharray="110 330" />
        <circle cx="250" cy="200" r="70" stroke="#38bdf8" strokeWidth="10" strokeDasharray="80 360" strokeDashoffset="120" />
        <circle cx="250" cy="200" r="70" stroke="#fbbf24" strokeWidth="10" strokeDasharray="60 380" strokeDashoffset="220" />
      </g>
      <circle cx="250" cy="200" r="38" fill="#111113" stroke="rgba(255,255,255,0.1)" />
      <text
        x="250"
        y="206"
        textAnchor="middle"
        fill="#fafafa"
        fontSize="13"
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        AI
      </text>
      {[
        [400, 130],
        [460, 180],
        [430, 250],
        [360, 280],
        [390, 200],
      ].map(([x, y], i) => (
        <g key={i}>
          <line
            x1="288"
            y1="200"
            x2={x}
            y2={y}
            stroke="rgba(4,172,121,0.35)"
            className="hx-dash"
          />
          <circle
            cx={x}
            cy={y}
            r="8"
            fill="#04ac79"
            className="hx-node"
            style={{ animationDelay: `${i * 0.2}s` }}
          />
        </g>
      ))}
    </g>
  );
}

function CopyArt() {
  return (
    <g>
      <g className="hx-float">
        <circle cx="220" cy="180" r="42" fill="rgba(4,172,121,0.2)" stroke="#04ac79" strokeWidth="2" />
        <circle cx="220" cy="168" r="14" fill="#04ac79" />
        <path d="M196 214c8-16 40-16 48 0" stroke="#04ac79" strokeWidth="8" strokeLinecap="round" />
      </g>
      <g className="hx-float-d">
        <circle cx="420" cy="200" r="42" fill="rgba(56,189,248,0.15)" stroke="#38bdf8" strokeWidth="2" />
        <circle cx="420" cy="188" r="14" fill="#38bdf8" />
        <path d="M396 234c8-16 40-16 48 0" stroke="#38bdf8" strokeWidth="8" strokeLinecap="round" />
      </g>
      <path
        d="M270 180 C310 160, 330 160, 370 190"
        stroke="url(#hx-brand)"
        strokeWidth="2.5"
        className="hx-dash"
      />
      <path
        d="M270 210 C310 230, 330 230, 370 210"
        stroke="url(#hx-brand)"
        strokeWidth="2.5"
        className="hx-dash"
        opacity="0.55"
      />
      <text
        x="320"
        y="290"
        textAnchor="middle"
        fill="#a1a1aa"
        fontSize="13"
        fontWeight="600"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        className="hx-pulse"
      >
        COPY
      </text>
    </g>
  );
}

function AlgoArt() {
  return (
    <g>
      <rect x="150" y="110" width="340" height="200" rx="16" fill="#0c0c0e" stroke="rgba(255,255,255,0.08)" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} className="hx-blink" style={{ animationDelay: `${i * 0.25}s` }}>
          <rect
            x="174"
            y={140 + i * 28}
            width={40 + (i % 3) * 36}
            height="10"
            rx="3"
            fill={i % 2 === 0 ? "#04ac79" : "#38bdf8"}
            opacity="0.75"
          />
          <rect
            x={230 + (i % 3) * 36}
            y={140 + i * 28}
            width={80 + (i % 2) * 40}
            height="10"
            rx="3"
            fill="rgba(255,255,255,0.12)"
          />
        </g>
      ))}
      <path
        d="M160 330 L220 280 L280 300 L360 220 L440 250 L500 180"
        stroke="url(#hx-brand)"
        strokeWidth="2.5"
        className="hx-draw"
      />
      <circle cx="500" cy="180" r="7" fill="#04ac79" className="hx-pulse" filter="url(#hx-glow)" />
    </g>
  );
}
