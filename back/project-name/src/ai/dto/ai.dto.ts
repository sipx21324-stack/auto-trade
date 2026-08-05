import { IsString, IsOptional, IsNumber, IsEnum, IsBoolean } from 'class-validator';

export enum ChatRole {
  USER = 'user',
  ASSISTANT = 'assistant',
  SYSTEM = 'system',
}

export class ChatMessageDto {
  @IsEnum(ChatRole)
  role: ChatRole;

  @IsString()
  content: string;
}

export class AiChatRequestDto {
  @IsString()
  message: string;

  @IsOptional()
  @IsString()
  symbol?: string;

  @IsOptional()
  @IsString()
  resolution?: string;

  @IsOptional()
  @IsNumber()
  maxTokens?: number;

  @IsOptional()
  @IsString()
  model?: string;

  /** Redis session id — multi-turn memory */
  @IsOptional()
  @IsString()
  sessionId?: string;

  /** fa | en | auto */
  @IsOptional()
  @IsString()
  locale?: string;

  /** Clear session before this turn */
  @IsOptional()
  @IsBoolean()
  reset?: boolean;
}

export class AiAnalysisRequestDto {
  @IsOptional()
  @IsString()
  symbol?: string;

  @IsOptional()
  @IsString()
  resolution?: string;

  @IsOptional()
  @IsString()
  model?: string;
}

export class AiEnsureRequestDto {
  @IsOptional()
  @IsString()
  symbol?: string;

  @IsString()
  resolution: string;

  @IsOptional()
  @IsString()
  signalType?: string;

  @IsOptional()
  @IsNumber()
  price?: number;

  @IsOptional()
  @IsNumber()
  signalId?: number;

  @IsOptional()
  @IsString()
  candleTime?: string;

  @IsOptional()
  @IsString()
  model?: string;
}

export class AiDeskStrategyRequestDto {
  @IsString()
  symbol: string;

  @IsOptional()
  @IsNumber()
  markPrice?: number;

  @IsOptional()
  @IsNumber()
  change24hPct?: number;

  @IsOptional()
  @IsNumber()
  high24h?: number;

  @IsOptional()
  @IsNumber()
  low24h?: number;

  @IsOptional()
  @IsString()
  model?: string;
}

// ─── OpenRouter Response ────────────────────────────────────────────────
export interface OpenRouterChoice {
  index: number;
  message: {
    role: string;
    content?: string | Array<{ type?: string; text?: string }> | null;
    tool_calls?: Array<{
      id: string;
      type: 'function';
      function: { name: string; arguments: string };
    }>;
    reasoning?: string;
    reasoning_content?: string;
  };
  finish_reason: string;
}

export interface OpenRouterResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: OpenRouterChoice[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// ─── AI Trading Analysis Result ─────────────────────────────────────────
export interface AiTradingAnalysis {
  signal: 'BUY' | 'SELL' | 'HOLD' | 'STRONG_BUY' | 'STRONG_SELL';
  confidence: number; // 0-100
  /** Overall signal quality score 1–10 for UI display */
  signalScore: number;
  /** Absolute BTC price the move may reach */
  priceTarget: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  timeframe: string;
  reasoning: string;
  keyFactors: string[];
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'EXTREME';
  departureScore: number;
  trendStrength: number;
  continuationProbability: number;
  fakeSignalProbability: number;
  expectedMove: string;
  stopLossQuality: number;
  marketStructure: string;
  momentumAnalysis: string;
  volumeAnalysis: string;
  indicatorConfluence: string;
  warnings: string[];
}
