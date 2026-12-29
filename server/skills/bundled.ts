import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ASTRA_GUIDE } from '../../shared/skill-catalog.ts';
import { skillResourcesRoot } from '../paths.ts';
import { SkillStoreError } from './error.ts';
import type { SkillStore } from './store.ts';

export async function readSkillMarkdown(id: string) {
  const skillPath = path.join(skillResourcesRoot(), 'skills', id, 'SKILL.md');
  if (!existsSync(skillPath)) throw new Error(`Skill file not found: ${skillPath}`);
  return readFile(skillPath, 'utf8');
}

// Match standalone commands, not paths such as /director/notes.md.
export function skillCommands(text: string) {
  const tokens = text.matchAll(/(?:^|\s)(\/[a-z0-9][a-z0-9-]{1,38})(?=$|[\s,，。；;:!?)\]}])/gi);
  return new Set(Array.from(tokens, match => match[1].toLowerCase()));
}

export async function mountTurnSkills(store: SkillStore, ids: string[], content: string) {
  const command = '/' + ASTRA_GUIDE.resourceSlug;
  const isAstra = (id: string) => id === ASTRA_GUIDE.id || id === ASTRA_GUIDE.resourceSlug || id === command;
  if (content.trimStart().split(/\s/, 1)[0] === command || ids.some(isAstra)) {
    // Never truncate the approval steps or combine them with a different execution boundary.
    if (!ids.every(isAstra) || ![...skillCommands(content)].every(isAstra)) {
      throw new SkillStoreError('SKILL_CONFLICT', 'Use /astra-studio separately from other skills.', 400);
    }
    return { promptBlock: await readSkillMarkdown(ASTRA_GUIDE.id), enforcePlanOnly: false, astraStudio: true };
  }
  if (ids.length) return store.buildMountedSkillsContext(ids, content);
  return store.buildMountedSkillsContext([], content).catch(() => ({ promptBlock: '', enforcePlanOnly: false }));
}
