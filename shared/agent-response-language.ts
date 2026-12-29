import { storyLanguageInstruction } from './content-language.ts';

export type AgentResponseLanguage = 'fr' | 'en';
export interface AgentResponseLanguagePreference {
  agentResponseLanguage?: AgentResponseLanguage;
}

export function normalizeAgentResponseLanguage(value: unknown): AgentResponseLanguage {
  return value === 'en' ? 'en' : 'fr';
}

export function agentResponseLanguageInstruction(language: AgentResponseLanguage): string {
  if (language === 'fr') {
    return [
      'Required conversation language: answer the user in French, including explanations, questions, confirmations, choice cards, and progress updates.',
      'Do not switch to English just because a model, tool, source, or instruction is in English.',
      `For generated deliverables such as scripts, dialogue, narration, or prompts: ${storyLanguageInstruction} If there is no source, use French unless the user requests another language.`,
      'Preserve code, identifiers, model names, proper nouns, and exact quotations.',
    ].join(' ');
  }
  return [
    'Required conversation language: answer the user in English, including explanations, questions, confirmations, choice cards, and progress updates.',
    'Do not switch to French just because a model, tool, source, or instruction is in French.',
    `For generated deliverables such as scripts, dialogue, narration, or prompts: ${storyLanguageInstruction} If there is no source, use English unless the user requests another language.`,
    'Preserve code, identifiers, model names, proper nouns, and exact quotations.',
  ].join(' ');
}
