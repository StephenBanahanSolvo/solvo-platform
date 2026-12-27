/**
 * X-26: the Turnstile check. Renders nothing until the site key is set.
 * "interaction-only" keeps it invisible unless Cloudflare needs the visitor to
 * tick a box, which most people never see.
 */
export default function Turnstile({ siteKey, action }: { siteKey: string; action: string }) {
  if (!siteKey) return null;
  return (
    <>
      <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
      <div className="cf-turnstile" data-sitekey={siteKey} data-action={action} data-appearance="interaction-only" />
    </>
  );
}
