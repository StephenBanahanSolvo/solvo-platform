import { EmailMessage } from "cloudflare:email";
import { WorkerEntrypoint } from "cloudflare:workers";

/**
 * solvo-mailer — the only thing in the Solvo stack that may send email.
 *
 * Why this is a separate Worker rather than a `send_email` binding on the
 * Next app: `cloudflare:email` is a workerd-only module, and the OpenNext
 * build pipeline cannot carry it. `next build` evaluates route modules under
 * Node (fails to collect page data), and OpenNext's esbuild pass then cannot
 * resolve the bare specifier ("Could not resolve cloudflare:email") because
 * it configures no externals for `cloudflare:*`. Both failures are in the
 * build, not the runtime.
 *
 * Isolating it also matches the calendar-broker posture: the capability to
 * send mail to arbitrary addresses lives in a small, auditable Worker with no
 * public route, reachable only over a service binding.
 *
 * It takes pre-built raw MIME and does not construct messages itself — the
 * app owns the templates, this owns the capability.
 */
export default class extends WorkerEntrypoint {
  /**
   * @param {{from: string, to: string, raw: string}} msg
   * @returns {Promise<{sent: boolean, error?: string}>}
   */
  async sendRaw(msg) {
    const { from, to, raw } = msg || {};
    if (!from || !to || !raw) {
      return { sent: false, error: "from, to and raw are all required" };
    }
    try {
      await this.env.EMAIL.send(new EmailMessage(from, to, raw));
      return { sent: true };
    } catch (e) {
      return { sent: false, error: String(e?.message || e) };
    }
  }

  // No fetch handler on purpose: nothing should be able to reach this over
  // HTTP, only over the service binding.
  async fetch() {
    return new Response("not found", { status: 404 });
  }
}
