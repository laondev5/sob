/**
 * Vitest resolves `server-only` to this empty module.
 *
 * The real package throws unless the bundler is running with the `react-server`
 * export condition, which means every module it protects — the whole of
 * `src/lib/google`, `src/lib/db`, `src/lib/services` — would be untestable in Node.
 * The guard exists to stop a *Client Component* importing server code, and that is
 * Next's build checking, not something a unit test can invalidate.
 */
export {};
