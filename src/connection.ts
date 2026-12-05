import * as vscode from 'vscode';
import { retargetSettingUrl } from './core/servers';
import { normalizeServerUrl } from './core/url';

export interface LmServer {
  id: string;
  name: string;
  url: string; // OpenAI-compatible vLLM base, e.g. http://127.0.0.1:8000/v1
}

let counter = 0;
function genId(): string {
  return 'srv_' + Date.now().toString(36) + (counter++).toString(36);
}

export { normalizeServerUrl };

const SERVERS_KEY = 'vllmCode.servers';
const ACTIVE_KEY = 'vllmCode.activeServer';
/** The `serverUrl` setting (normalized) as last seen, so a change can be followed. */
const SETTING_URL_KEY = 'vllmCode.settingUrl';

/** Persisted registry of vLLM servers the user can switch between. */
export class ServerRegistry {
  constructor(
    private readonly context: vscode.ExtensionContext,
    private defaultUrl: string,
  ) {}

  /**
   * Follow the `serverUrl` setting. Saved servers still pointing at the URL
   * the setting last had move to its new value. `explicit` says the user set
   * the setting themselves (not the default). Returns true when a saved
   * server changed.
   */
  async syncSettingUrl(raw: string, explicit = false): Promise<boolean> {
    const next = normalizeServerUrl(raw);
    this.defaultUrl = raw;
    let prev = this.context.globalState.get<string>(SETTING_URL_KEY);
    if (prev === next) {
      return false;
    }
    let changed = false;
    if (!prev && explicit) {
      // First run of a build that follows the setting. Someone who already
      // changed it still has only the auto-seeded "Local" server on the old
      // URL: treat that one as the setting's.
      const servers = this.list();
      if (servers.length === 1 && servers[0].name === 'Local') {
        prev = servers[0].url;
      }
    }
    if (prev) {
      const servers = this.list();
      const moved = retargetSettingUrl(servers, prev, next);
      if (moved !== servers) {
        await this.context.globalState.update(SERVERS_KEY, moved);
        changed = true;
      }
    }
    await this.context.globalState.update(SETTING_URL_KEY, next);
    return changed;
  }

  list(): LmServer[] {
    let servers = this.context.globalState.get<LmServer[]>(SERVERS_KEY);
    if (!servers || !servers.length) {
      servers = [{ id: genId(), name: 'Local', url: normalizeServerUrl(this.defaultUrl) }];
      void this.context.globalState.update(SERVERS_KEY, servers);
    }
    return servers;
  }

  active(): LmServer {
    const servers = this.list();
    const id = this.context.globalState.get<string>(ACTIVE_KEY);
    return servers.find((s) => s.id === id) ?? servers[0];
  }

  async setActive(id: string): Promise<void> {
    await this.context.globalState.update(ACTIVE_KEY, id);
  }

  async add(name: string, url: string): Promise<LmServer> {
    const servers = this.list();
    const server: LmServer = { id: genId(), name: (name || '').trim() || 'Server', url: normalizeServerUrl(url) };
    servers.push(server);
    await this.context.globalState.update(SERVERS_KEY, servers);
    return server;
  }

  async update(id: string, name: string, url: string): Promise<void> {
    const servers = this.list().map((s) =>
      s.id === id ? { ...s, name: (name || '').trim() || s.name, url: normalizeServerUrl(url) } : s,
    );
    await this.context.globalState.update(SERVERS_KEY, servers);
  }

  async remove(id: string): Promise<void> {
    let servers = this.list().filter((s) => s.id !== id);
    if (!servers.length) {
      servers = [{ id: genId(), name: 'Local', url: normalizeServerUrl(this.defaultUrl) }];
    }
    await this.context.globalState.update(SERVERS_KEY, servers);
    if (this.active().id === id) {
      await this.setActive(servers[0].id);
    }
  }
}
