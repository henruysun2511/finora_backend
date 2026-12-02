// src/modules/ai-chat/services/ai-metrics.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getAiModelConfig } from '../../../config/ai-model.config';

export interface ModelGatewayMetric {
  path: string;
  result:
    | 'ok'
    | 'timeout'
    | 'http'
    | 'network'
    | 'circuit_open'
    | 'invalid_response'
    | 'not_configured';
  latencyMs: number;
  attempts: number;
  model?: string;
  promptTokens?: number;
  outputTokens?: number;
  thoughtsTokens?: number;
  totalTokens?: number;
  geminiCalls?: number;
}

export interface GeminiCallMetric {
  model: string;
  latencyMs: number;
  promptTokens?: number;
  outputTokens?: number;
  thoughtsTokens?: number;
  totalTokens?: number;
}

export interface TurnContext {
  turnId: string;
  caseId?: string;
  startTime: number;
  intent?: string;
  intentSource?: string;
  intentConfidence?: number;
  branch?: string;
  usedFallback?: boolean;
  gatewayCalls: ModelGatewayMetric[];
  geminiCalls: GeminiCallMetric[];
}

export interface TurnLogRecord {
  timestamp: string;
  turnId: string;
  caseId?: string;
  durationMs: number;
  status: number;
  intent?: string;
  intentSource?: string;
  intentConfidence?: number;
  branch?: string;
  usedFallback: boolean;
  model: string;
  geminiCalls: number;
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
  modelsUsed: string[];
  gatewayCalls: ModelGatewayMetric[];
}

@Injectable()
export class AiMetricsService {
  private readonly logger = new Logger(AiMetricsService.name);
  private readonly storage = new AsyncLocalStorage<TurnContext>();

  /**
   * Kiểm tra tính năng đo lường có đang được bật hay không.
   */
  isEnabled(): boolean {
    return getAiModelConfig().metricsEnabled;
  }

  /**
   * Khởi tạo và thực thi trong phạm vi AsyncLocalStorage cho 1 lượt hội thoại (turn).
   */
  async runWithContext<T>(
    context: Partial<TurnContext> & { turnId: string },
    fn: () => Promise<T>,
  ): Promise<T> {
    if (!this.isEnabled()) {
      return fn();
    }

    const fullContext: TurnContext = {
      turnId: context.turnId,
      caseId: context.caseId,
      startTime: context.startTime || Date.now(),
      intent: context.intent,
      intentSource: context.intentSource,
      intentConfidence: context.intentConfidence,
      branch: context.branch,
      usedFallback: context.usedFallback ?? false,
      gatewayCalls: context.gatewayCalls || [],
      geminiCalls: context.geminiCalls || [],
    };

    return this.storage.run(fullContext, fn);
  }

  /**
   * Lấy context của lượt hiện tại nếu có.
   */
  getContext(): TurnContext | undefined {
    if (!this.isEnabled()) return undefined;
    return this.storage.getStore();
  }

  /**
   * Ghi nhận 1 lần gọi ModelGatewayService.
   */
  recordGatewayCall(metric: ModelGatewayMetric): void {
    const ctx = this.getContext();
    if (!ctx) return;
    ctx.gatewayCalls.push(metric);
  }

  /**
   * Ghi nhận 1 lần gọi trực tiếp GeminiService.generateText.
   */
  recordGeminiCall(metric: GeminiCallMetric): void {
    const ctx = this.getContext();
    if (!ctx) return;
    ctx.geminiCalls.push(metric);
  }

  /**
   * Ghi nhận thông tin phân loại Intent.
   */
  recordIntent(intent: string, source: string, confidence: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    ctx.intent = intent;
    ctx.intentSource = source;
    ctx.intentConfidence = confidence;
  }

  /**
   * Ghi nhận thông tin nhánh xử lý và cờ fallback.
   */
  recordBranch(branch: string, usedFallback?: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    ctx.branch = branch;
    if (usedFallback !== undefined) {
      ctx.usedFallback = usedFallback;
    }
  }

  /**
   * Hoàn thành lượt hội thoại và ghi log JSON Lines vào thư mục metrics.
   */
  completeTurn(status: number = 200): void {
    const ctx = this.getContext();
    if (!ctx || !this.isEnabled()) return;

    try {
      const cfg = getAiModelConfig();
      const metricsDir = cfg.metricsDir || './metrics';

      if (!fs.existsSync(metricsDir)) {
        fs.mkdirSync(metricsDir, { recursive: true });
      }

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
      const filePath = path.join(metricsDir, `ai-metrics-${dateStr}.jsonl`);

      let totalPrompt = 0;
      let totalOutput = 0;
      let totalThoughts = 0;
      let totalTokens = 0;
      let totalCalls = 0;
      const modelsSet = new Set<string>();

      for (const g of ctx.gatewayCalls) {
        if (g.model) modelsSet.add(g.model);
        if (g.promptTokens) totalPrompt += g.promptTokens;
        if (g.outputTokens) totalOutput += g.outputTokens;
        if (g.thoughtsTokens) totalThoughts += g.thoughtsTokens;
        if (g.totalTokens) totalTokens += g.totalTokens;
        if (g.geminiCalls) totalCalls += g.geminiCalls;
      }

      for (const m of ctx.geminiCalls) {
        if (m.model) modelsSet.add(m.model);
        if (m.promptTokens) totalPrompt += m.promptTokens;
        if (m.outputTokens) totalOutput += m.outputTokens;
        if (m.thoughtsTokens) totalThoughts += m.thoughtsTokens;
        if (m.totalTokens) totalTokens += m.totalTokens;
        totalCalls += 1;
      }

      const modelsArray = Array.from(modelsSet);
      const modelStr = modelsArray.length > 0 ? modelsArray.join(', ') : 'none';

      const record: TurnLogRecord = {
        timestamp: now.toISOString(),
        turnId: ctx.turnId,
        caseId: ctx.caseId,
        durationMs: Date.now() - ctx.startTime,
        status,
        intent: ctx.intent,
        intentSource: ctx.intentSource,
        intentConfidence: ctx.intentConfidence,
        branch: ctx.branch,
        usedFallback: ctx.usedFallback ?? false,
        model: modelStr,
        geminiCalls: totalCalls,
        promptTokens: totalPrompt,
        outputTokens: totalOutput,
        thoughtsTokens: totalThoughts,
        totalTokens: totalTokens,
        modelsUsed: modelsArray,
        gatewayCalls: ctx.gatewayCalls,
      };

      fs.appendFileSync(filePath, JSON.stringify(record) + '\n', 'utf-8');
    } catch (err) {
      this.logger.warn(`Lỗi khi ghi ai-metrics log: ${(err as Error)?.message}`);
    }
  }
}
