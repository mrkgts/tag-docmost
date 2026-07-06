import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createAnthropic } from '@ai-sdk/anthropic';
import type { LanguageModel } from 'ai';
import { EnvironmentService } from '../environment/environment.service';

/**
 * Builds the Anthropic Claude model used by the Knowledge Agent.
 *
 * Auth is pluggable:
 *  - Default & documented path: ANTHROPIC_API_KEY (Console, pay-as-you-go).
 *  - Optional seam: ANTHROPIC_AUTH_TOKEN — a bearer/OAuth token (e.g. a Claude
 *    Code subscription token) used for personal, single-instance use. This is
 *    unofficial and not recommended for multi-user deployments.
 *
 * The model id is overridable via KNOWLEDGE_AGENT_MODEL.
 */
@Injectable()
export class AiProviderService {
  constructor(private readonly environmentService: EnvironmentService) {}

  isConfigured(): boolean {
    return Boolean(
      this.environmentService.getAnthropicApiKey() ||
        this.environmentService.getAnthropicAuthToken(),
    );
  }

  getKnowledgeAgentModel(): LanguageModel {
    return this.buildModel(this.environmentService.getKnowledgeAgentModel());
  }

  /**
   * Model used by "Ask TAG KB" (RAG Q&A). Defaults to KB_QA_MODEL, falling back
   * to the Knowledge Agent model so a single ANTHROPIC_* config drives both.
   */
  getAnswerModel(): LanguageModel {
    const modelId =
      process.env.KB_QA_MODEL?.trim() ||
      this.environmentService.getKnowledgeAgentModel();
    return this.buildModel(modelId);
  }

  private buildModel(modelId: string): LanguageModel {
    const apiKey = this.environmentService.getAnthropicApiKey();
    const authToken = this.environmentService.getAnthropicAuthToken();
    // The Anthropic API base must include the `/v1` version path. The SDK
    // default (and a bare `ANTHROPIC_BASE_URL=https://api.anthropic.com`, which
    // some environments export) omit it, yielding `/messages` -> 404. Normalize
    // so a host with no version path gets `/v1`, while a real proxy path is kept.
    const baseURL = this.resolveBaseUrl(
      this.environmentService.getAnthropicBaseUrl(),
    );

    if (!apiKey && !authToken) {
      throw new ServiceUnavailableException(
        'Knowledge Agent is not configured. Set ANTHROPIC_API_KEY on the server.',
      );
    }

    // API-key path (default).
    if (apiKey) {
      const anthropic = createAnthropic({ apiKey, baseURL });
      return anthropic(modelId);
    }

    // Bearer/OAuth-token seam. Strip the SDK's x-api-key header and send the
    // token via Authorization + the oauth beta header instead.
    const anthropic = createAnthropic({
      apiKey: '',
      baseURL,
      headers: {
        authorization: `Bearer ${authToken}`,
        'anthropic-beta': 'oauth-2025-04-20',
      },
      fetch: (input: any, init?: any) => {
        const headers = new Headers(init?.headers);
        headers.delete('x-api-key');
        return fetch(input, { ...init, headers });
      },
    });
    return anthropic(modelId);
  }

  private resolveBaseUrl(raw?: string): string {
    const fallback = 'https://api.anthropic.com/v1';
    if (!raw || raw.trim() === '') return fallback;
    try {
      const url = new URL(raw.trim());
      // No meaningful path (bare origin) -> add the required /v1 version path.
      if (url.pathname === '' || url.pathname === '/') {
        url.pathname = '/v1';
      }
      return url.toString().replace(/\/+$/, '');
    } catch {
      return fallback;
    }
  }
}
