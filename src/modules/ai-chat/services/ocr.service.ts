// src/modules/ai-chat/services/ocr.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { getAiModelConfig } from '../../../config/ai-model.config';
import { UploadedMedia } from '../interfaces/ai-chat.types';
import { AiReceiptOcrFailedException } from '../exceptions/ai-chat.exception';
import { ModelGatewayService } from './model-gateway.service';

export interface ParsedReceiptData {
  merchant_name?: string | null;
  merchant_address?: string | null;
  customer_name?: string | null;
  items?: Array<{
    name?: string | null;
    quantity?: number | null;
    unit_price?: number | null;
    total?: number | null;
  }> | null;
  subtotal?: number | null;
  tax?: number | null;
  tip?: number | null;
  total_amount?: number | null;
  currency?: string | null;
  date?: string | null;
}

export interface OcrResult {
  text: string;
  confidence: number | null;
  receipt?: ParsedReceiptData | null;
}

/** Local-first PaddleOCR + Privacy-safe JSON: ảnh hóa đơn -> text + receipt JSON. Không đọc được -> 422. */
@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  constructor(private readonly gateway: ModelGatewayService) {}

  async extractText(file: UploadedMedia): Promise<OcrResult> {
    const cfg = getAiModelConfig();
    let raw: {
      text?: unknown;
      lines?: unknown;
      confidence?: unknown;
      receipt?: ParsedReceiptData | null;
    };
    try {
      raw = await this.gateway.postFile(
        '/ocr',
        file,
        { language: 'vi', parse_receipt: 'true' },
        { timeoutMs: cfg.timeouts.ocrMs, retries: 0 },
      );
    } catch (err) {
      this.logger.warn(`OCR thất bại: ${(err as Error).message}`);
      throw new AiReceiptOcrFailedException(
        this.gateway.isConfigured()
          ? 'Dịch vụ đọc hóa đơn đang bận. Vui lòng thử lại hoặc nhập tay.'
          : 'Chưa bật đọc hóa đơn bằng ảnh. Vui lòng nhập tay.',
      );
    }

    let text = typeof raw?.text === 'string' ? raw.text : '';
    if (!text && Array.isArray(raw?.lines))
      text = (raw.lines as unknown[]).map(String).join('\n');
    text = text.trim();

    if (text.replace(/\s+/g, '').length < 5)
      throw new AiReceiptOcrFailedException();
    return {
      text,
      confidence: typeof raw?.confidence === 'number' ? raw.confidence : null,
      receipt:
        raw?.receipt && typeof raw.receipt === 'object' ? raw.receipt : null,
    };
  }
}
