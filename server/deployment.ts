import type { ServerOptions } from './index.ts';

/**
 * Build the process-entry options without changing the default local/desktop
 * behavior. Dokploy's Compose deployment opts into the hosted single-user
 * mode and puts Basic Auth at Traefik, before traffic reaches this process.
 */
export function serverEntryOptions(
  env: NodeJS.ProcessEnv,
  desktop: boolean,
  embedded: boolean,
  initialProxy: Promise<void> | undefined,
): ServerOptions {
  const singleUserHosted = !desktop && env.OPENTV_HOSTED_SINGLE_USER === '1';
  const publicOrigin = env.OPENTV_PUBLIC_ORIGIN?.trim();
  return {
    initialProxy,
    writeRuntimeState: !embedded,
    enableCodexImage: !embedded,
    ...(singleUserHosted ? {
      host: env.OPENTV_HOST || '0.0.0.0',
      canAccessProject: () => true,
      trustedOrigins: [
        ...(publicOrigin ? [publicOrigin] : []),
        'http://localhost:41730',
        'http://127.0.0.1:41730',
      ],
    } : {}),
  };
}
