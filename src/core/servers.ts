// Pure helpers for the saved vLLM server list (src/connection.ts), kept free of
// vscode so they are unit-testable.

/**
 * The `vllmCode.serverUrl` setting seeds the first saved server. When the
 * setting later changes (a LAN server moved to a new IP), the servers that
 * still carry the setting's previous URL follow it; servers the user added or
 * edited by hand keep their own URL. Returns the same array when nothing
 * matched. Both URLs must already be normalized.
 */
export function retargetSettingUrl<T extends { url: string }>(servers: T[], prev: string, next: string): T[] {
  if (!prev || prev === next || !servers.some((s) => s.url === prev)) {
    return servers;
  }
  return servers.map((s) => (s.url === prev ? { ...s, url: next } : s));
}
