/** Task detection for Multi-Model Router in Copilot. */
import type { ModelTask } from './model-router.service';

export function detectCopilotTask(message: string): ModelTask {
  const m = (message || '').toLowerCase();
  if (
    /ترجم|translate|translation|به انگلیسی|به فارسی|به عربی/.test(m)
  ) {
    return 'translate';
  }
  if (/خبر|news|headline|fear\s*&?\s*greed|فیر.?گرید/.test(m)) {
    return 'news';
  }
  if (
    /بهینه|optimize|backtest|lean|quant|ایچیموکو|ichimoku|استراتژی بساز|strategy|monte\s*carlo|walk.?forward/.test(
      m,
    )
  ) {
    return 'optimize';
  }
  if (
    /پرتفوی|portfolio|diversif|ریسک کل|پوزیشن.?هامو|موجودی|wallet|exposure/.test(
      m,
    )
  ) {
    return 'analysis';
  }
  if (
    /چرا|دلیل|deep\s*analy|تحلیل عمیق|reasoning|explain in depth|استدلال/.test(
      m,
    )
  ) {
    return 'reasoning';
  }
  return 'default';
}
