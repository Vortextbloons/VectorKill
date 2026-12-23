export type RenderCadenceHz = 30 | 60;

function locationSearch(): string {
  const host = globalThis as { location?: { search?: string } };
  return host.location?.search ?? '';
}

/** Opt-in render cadence via `?renderHz=30`; default stays 60Hz. */
export function resolveRenderHz(search: string = locationSearch()): RenderCadenceHz {
  const raw = new URLSearchParams(search).get('renderHz');
  return raw !== null && Number(raw) === 30 ? 30 : 60;
}

/** URL override wins when present; otherwise the persisted settings cadence applies. */
export function resolveRenderHzWithSetting(
  configured: RenderCadenceHz,
  search: string = locationSearch(),
): RenderCadenceHz {
  const raw = new URLSearchParams(search).get('renderHz');
  if (raw !== null) return Number(raw) === 30 ? 30 : 60;
  return configured === 30 ? 30 : 60;
}
