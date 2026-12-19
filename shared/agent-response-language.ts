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
      'For generated deliverables such as scripts, dialogue, narration, or prompts, follow the language explicitly requested by the user; otherwise use French.',
      'Preserve code, identifiers, model names, proper nouns, and exact quotations.',
    ].join(' ');
  }
  return [
    'Required conversation language: answer the user in English, including explanations, questions, confirmations, choice cards, and progress updates.',
    'Do not switch to French just because a model, tool, source, or instruction is in French.',
    'For generated deliverables such as scripts, dialogue, narration, or prompts, follow the language explicitly requested by the user; otherwise use English.',
    'Preserve code, identifiers, model names, proper nouns, and exact quotations.',
  ].join(' ');
}
