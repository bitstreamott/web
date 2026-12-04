/**
 * Path the panel is served under: "/" or "/<access code>/". bs-control writes it in the
 * <base href> of index.html, so one build works with and without the access code.
 */
export const BASE = document.querySelector('base')?.getAttribute('href') ?? import.meta.env.BASE_URL
