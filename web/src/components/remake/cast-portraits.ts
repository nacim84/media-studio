import { zhRemakeWorkspace } from '../../i18n/remake-workspace-zh.ts';
import type { RemakeWorkspaceCopy } from '../../i18n/remake-workspace.ts';
import { ApiError } from '../../api/job-poll.ts';

export function portraitError(error: unknown, copy: RemakeWorkspaceCopy = zhRemakeWorkspace): string {
  if (error instanceof TypeError || (error instanceof ApiError && error.status === 0)) {
    return copy.requestRetryUnknown;
  }
  if (error instanceof ApiError) {
    const code = (error.body as { code?: string } | null)?.code ?? '';
    const message = error.message.trim();
    // Only display the portrait route's localized errors. Older servers and
    // gateways can return English diagnostics, upstream bodies or credentials.
    if (copy === zhRemakeWorkspace && /^PORTRAIT_[A-Z_]+$/.test(code) && message.length <= 240 && /\p{Script=Han}/u.test(message) &&
        !/[\r\n{}<>]|https?:|Bearer\s|sk-|api[_ -]?key|HTTP\b|provider_error|request_id/i.test(message)) {
      return message;
    }
    if (code === 'INVALID_MEDIA') return copy.portraitUnreadable;
    if (error.status === 429) return copy.portraitRateLimited;
    if (error.status === 401) return copy.portraitSignIn;
  }
  return copy.portraitUnavailable;
}

// The same synchronous lock covers single clicks and batches. Leaving a draft
// stops subsequent requests and prevents a late result being applied to a new run.
export async function runPortraitQueue<T, R>(
  lock: { current: AbortController | null }, items: T[],
  generate: (item: T, index: number) => Promise<R>,
  accept: (item: T, result: R) => void,
) {
  if (lock.current || !items.length) return;
  const controller = new AbortController();
  lock.current = controller;
  try {
    for (const [index, item] of items.entries()) {
      if (controller.signal.aborted) break;
      try {
        const result = await generate(item, index);
        if (!controller.signal.aborted) accept(item, result);
      } catch (error) {
        if (!controller.signal.aborted) return { item, error, remaining: items.length - index - 1 };
        break;
      }
    }
    return null;
  } finally {
    lock.current = null;
  }
}
