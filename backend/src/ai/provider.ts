import { AIProvider } from '../types';
import { ClaudeProvider } from './claudeProvider';
import { GeminiProvider } from './geminiProvider';
import { MockAIProvider } from './mockProvider';
import { config, assertAiConfigured, assertGeminiConfigured } from '../config';

// Default models per provider (used when AI_MODEL env var is not set)
const DEFAULT_MODELS: Record<'claude' | 'gemini' | 'mock', string> = {
  claude: 'claude-sonnet-4-6',
  gemini: 'gemini-2.0-flash',
  mock: '',
};

let cached: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (cached) return cached;

  const model = config.aiModel || DEFAULT_MODELS[config.aiProvider] || '';

  if (config.aiProvider === 'mock') {
    cached = new MockAIProvider();
  } else if (config.aiProvider === 'gemini') {
    assertGeminiConfigured();
    cached = new GeminiProvider(config.geminiApiKey, model);
  } else {
    // default: 'claude'
    assertAiConfigured();
    cached = new ClaudeProvider(config.anthropicApiKey, model);
  }

  return cached;
}
