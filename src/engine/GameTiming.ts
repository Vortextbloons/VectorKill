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
