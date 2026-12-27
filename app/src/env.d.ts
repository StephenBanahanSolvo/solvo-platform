// Secrets are not part of wrangler.jsonc, so `wrangler types` cannot see them.
// Declared here by interface merging; keep in step with `wrangler secret list`.
interface CloudflareEnv {
  SESSION_SECRET: string;
  /** RPC into the solvo-mailer Worker. `wrangler types` emits this as the
   *  generic Service type, which does not know the entrypoint's methods. */
  MAILER: {
    sendRaw(msg: { from: string; to: string; raw: string }): Promise<{
      sent: boolean;
      error?: string;
    }>;
  };
}
