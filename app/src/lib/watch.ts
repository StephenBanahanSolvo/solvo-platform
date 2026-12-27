/**
 * X-24: early warning for sign-up abuse and failing email.
 *
 * In December 2026 a bot made thousands of sign-ups in two days and used up the
 * day's email allowance, so real proposal emails failed and nobody was told.
 * Both numbers here are read live by the Overview (A1) and by the hourly cron,
 * which alerts the office once per six hours while either is over its limit.
 * Test accounts (ids E2E…, .invalid addresses) are never counted.
 */

/** New client accounts in the last hour at or above this is a burst. */
export const SIGNUP_BURST_PER_HOUR = 10;
/** Failed emails in the last 24 hours at or above this is worth a look. */
export const EMAIL_FAILURES_PER_DAY = 3;

export type Watch = {
  signupsHour: number;
  signupsDay: number;
  failedDay: number;
  quotaFailedDay: number;
  signupBurst: boolean;
  emailFailing: boolean;
};

export async function readWatch(d: D1Database, nowSec: number): Promise<Watch> {
  const [s, f] = await d.batch<{ hour: number; day: number; quota: number }>([
    d
      .prepare(
        `SELECT COALESCE(SUM(created_at > ?1), 0) AS hour, COUNT(*) AS day, 0 AS quota FROM users
          WHERE role = 'client' AND id NOT LIKE 'E2E%' AND email NOT LIKE '%.invalid' AND created_at > ?2`,
      )
      .bind(nowSec - 3600, nowSec - 86400),
    d
      .prepare(
        `SELECT 0 AS hour, COUNT(*) AS day, COALESCE(SUM(error LIKE '%quota%'), 0) AS quota FROM email_log
          WHERE error IS NOT NULL AND to_addr NOT LIKE '%.invalid' AND created_at > ?1`,
      )
      .bind(nowSec - 86400),
  ]);
  const sr = s.results?.[0] ?? { hour: 0, day: 0, quota: 0 };
  const fr = f.results?.[0] ?? { hour: 0, day: 0, quota: 0 };
  return {
    signupsHour: sr.hour,
    signupsDay: sr.day,
    failedDay: fr.day,
    quotaFailedDay: fr.quota,
    signupBurst: sr.hour >= SIGNUP_BURST_PER_HOUR,
    emailFailing: fr.day >= EMAIL_FAILURES_PER_DAY,
  };
}
