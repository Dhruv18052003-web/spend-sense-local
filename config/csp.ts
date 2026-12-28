/**
 * Content Security Policy for the production build.
 *
 * GitHub Pages cannot send security headers, so this is injected as a <meta> tag
 * at build time (see vite.config.ts). The key never leaves the browser except to OpenAI,
 * and this policy is what stops any other site from receiving it.
 */
export const OPENAI_ORIGIN = "https://api.openai.com";

export function buildCsp(): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'none'"],
    "script-src": ["'self'"],
    "style-src": ["'self'"],
    "connect-src": ["'self'", OPENAI_ORIGIN],
    "img-src": ["'self'", "data:"],
    "font-src": ["'self'"],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'"],
    "base-uri": ["'none'"],
    "form-action": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}
