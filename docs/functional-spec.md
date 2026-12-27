# Solvo App — Functional Specification

**This is the master spec** (rules for changing it: `CLAUDE.md` at the project root).
The current version is in the Document control table and the last change log line.

**Live copy:** Steve also keeps this spec as a Claude Doc,
https://claude.ai/artifact/N5gqWDxrAeSU7iBfvky4wB (v0.9 was revision 164, last edited
16 Oct 2026; v0.10 and v0.11 were proposed there as suggestions on 5 Dec 2026).
The 20 screen mockups live only in the Claude Doc and its PDF export; each is marked
here by an `[embedded content: …]` placeholder.

Oct 16, 2026 · @Steve

## Document control

This is the living functional specification for the Solvo app, built section by section from Steve's wireframes. Sections 1 to 4 (Intro & Hook, Member dashboard and jobs, Admin, Backend) are drafted; later sections are added as they are wireframed.

| Item | Detail |
| --- | --- |
| Product | Solvo app (client side and admin side) |
| Version | 0.53 (draft) |
| Sections drafted | 1. Intro & Hook; 2. Member dashboard and jobs; 3. Admin; 4. Backend |
| Next sections | Statistics for A10 |
| Audience | Steve and the developer |

How to update: edit in place or leave a comment. Each change gets a line in the change log at the end, and requirement IDs are never reused.

## Product overview and platform decisions

The app runs Solvo's client relationship end to end: attract and sign up clients, take bookings, record jobs with media, and run the business behind it. It is built so it can later be sold as a standalone product to other maintenance businesses, with Solvo as customer zero.

| ID | Decision | Detail |
| --- | --- | --- |
| P-01 | Phone app and browser | One backend, two front ends. Same login and data everywhere. |
| P-02 | Phone for on-site work | Offline capture, camera, video, audio notes; uploads sync when signal returns. |
| P-03 | Browser for booking and admin | Booking, job history and reports for clients; calendar, database, stock and SOPs for admin. |
| P-04 | Client media | Clients can add photos, notes, audio and video. Video is compressed, length-capped and uploaded in the background. |
| P-05 | Multi-tenant from day one | Each business's data is fully separated, so the product can be sold on. |
| P-06 | Configurable business rules | Rates, tiers, credit rollover, service radius and base location are settings, not hard-coded. |
| P-07 | Cross-platform build | One codebase for iPhone and Android, ideally with a browser build (for example Flutter or React Native). Developer to confirm. |
| P-08 | Invoicing stays outside the app | Each business keeps its own invoicing system, which must meet its local rules; no invoicing API is built. Once a job is paid, the receipt PDF (for Solvo, a recibo verde from ATGO) is uploaded to the job. |
| P-09 | Operating language | English. |

## Conventions

Every screen has a unique ID and a platform tag, matching the hand-drawn wireframes.

| Mark | Position | Meaning |
| --- | --- | --- |
| C1, C2… | Top left | Client screen, numbered |
| A1, A2… | Top left | Admin screen, numbered |
| P | Top right | Phone app only |
| B | Top right | Browser only |
| PB | Top right | Phone app and browser |

On wireframes, arrows are labelled with the action ("tap Join"), post-its hold rules and limits, and a "?" marks anything undecided. In this spec, requirements carry IDs (for example C5-03) so they can be referenced and changed individually.

Mockups in this document are layout wireframes. Solvo brand styling (navy, cream and brass; Cormorant Garamond wordmark; IBM Plex text) is applied in the clickable prototype.

## Section 1: Intro & Hook

Section 1 turns strangers into members or enquiries: it welcomes people, explains Solvo, and leads every path to joining (C5) or enquiring (C6). The member dashboard (C3) begins Section 2.

| Screen | Name | Platform | Purpose |
| --- | --- | --- | --- |
| C1 | Home page | B | Public website landing page |
| C7 | App welcome | P | First screen in the app when signed out; the app's version of C1 |
| C2 | Sign-in | PB | Returning clients sign in |
| C4 | About and rates | PB | Story, value propositions and rates, ending in a call to action |
| C5 | Sign-up | PB | New members join and pay |
| C6 | Enquire | PB | Non-members request work without an account |

[embedded content: Section 1 screen flow · 2 entry points, 4 screens]

Both entry points reach the same four screens. C4 also links onward to C5 and C6, and C2 offers a "New here? Join" link to C5; these are left off the diagram for clarity.

## Section 1 screen specifications

Each screen lists its requirements with IDs, then a layout mockup. Phone mockups apply equally to the browser version of PB screens, laid out wider.

### C1 · Home page (B)

The public landing page on solvohome.pt; no sign-in needed.

| ID | Requirement |
| --- | --- |
| C1-01 | Browser only; in the app, C7 takes this role. |
| C1-02 | Navigation: About and rates → C4, Services → C22, Resources → C21 (only once something is published, C21-01), Tell me what needs doing → C6, Sign in → C2, Create account → C5. On phones the links sit under one Menu button, as for signed-in visitors. |
| C1-03 | Hero shows the tagline "Home maintenance, engineered.", Steve's name opening a one-line promise of how we work beside a round photo of Steve, a short list of what the client gets, then two calls to action with clear space between them, each with a short explainer directly beneath it (stacked on phones, side by side on computers): Create a free Solvo account (C5, the main one), explained in darker text as the usual way to work with Steve, then Tell me what needs doing (C6), explained as the way for a one-off, non-emergency job without an account. Then the WhatsApp and phone contacts for anyone who would rather talk (each shown only when its setting is filled in). |
| C1-04 | Below the hero, in this order: (1) a strip of four recent-work photos, each with a short caption, scrolling sideways on phones; (2) What you get with a free account: a short list of what the account holds (a record of the house, booking and following every job, reports and documents kept, a maintenance list), that it costs nothing and only booked work is paid for, and a Create a free Solvo account button; (3) How it works in four steps (tell me what needs doing, approve the estimate, we do the work, you get the report), then the service area and the work we don't do, with a link to C6; (4) Who comes to your house: four photos of Steve at work in a 2×2 grid, with his introduction and background, placed before the list of work so the page leads with the person; (5) What we do: a list of the kinds of work, and a line saying that if a job is not ours we say so and recommend someone where we can; (6) What it costs: the hourly rates and call-out, the IVA note with a link to C4, one line for people with a lot of work or several properties saying what Solvo Plus adds, with a link to C4 (no Solvo Plus box or join button on this page), and, while emergencies are members only (BR-50), a line pointing anyone with something urgent to WhatsApp; (7) a closing block with a short heading and the same two calls to action as the hero. Every price comes from Admin settings. The photos are fixed files in the app, so changing one needs a deploy. |
| C1-05 | States that rates include IVA and names the service area (about 15 km around Ericeira). |
| C1-06 | Footer: privacy policy, terms, WhatsApp contact, and the Instagram page with a small Instagram icon and the handle (link from settings; hidden when blank). |
| C1-07 | Header on every page: the Solvo wordmark with the base town (Ericeira, from settings) beneath it, and "Home Services" to its right in the wordmark's colour, banded above and below by a brass rule. |
| C1-08 | On phones, a Create a free Solvo account button appears pinned to the bottom of the screen once the hero's own buttons have scrolled out of view, and stays there while the visitor scrolls the landing page, except while another Create a free Solvo account button on the page (C1-04) is on screen. Hidden for signed-in visitors. |
| C1-09 | Link previews: a shared link to the landing page shows a title, a one-line description and a photo of recent work in WhatsApp and on social media. |

[embedded content: C1 home page · browser layout; on a phone the photo sits beside the greeting and the two choices stack]

### C7 · App welcome (P)

The first app screen for anyone signed out, so people who find Solvo in an app store can join or enquire directly.

| ID | Requirement |
| --- | --- |
| C7-01 | Shown when the app opens signed out; signed-in clients go straight to C3. |
| C7-02 | Create a free account → C5 is the primary button, with Join the membership beside it; Sign in → C2 is secondary. |
| C7-03 | Links: Enquire without an account → C6; About and rates → C4. |
| C7-04 | Shows the SOLVO wordmark and tagline. |

### C2 · Sign-in (PB)

| ID | Requirement |
| --- | --- |
| C2-01 | Sign in with email and password (email replaces username). |
| C2-02 | Successful sign-in → C3. The app keeps clients signed in on their device until they sign out. |
| C2-03 | Forgot password sends a reset link by email. |
| C2-04 | "New here? Join" link → C5. |
| C2-05 | Wrong details show one general error, without revealing whether the email is registered. Repeated failures are temporarily blocked. |
| C2-06 | Every password field (sign-in, sign-up, reset and change password) has a Show/Hide button, so a typing mistake can be seen before it locks someone out. |
| C2-07 | Any new password (sign-up C5-02, reset C2-03, change password C13-06) is typed twice and must match before it is saved; checked on screen and again by the server. |

[embedded content: C7 app welcome and C2 sign-in · phone layouts]

### C4 · About and rates (PB)

The page where visitors decide, so it ends with a clear next step rather than just "Back".

| ID | Requirement |
| --- | --- |
| C4-01 | Hero with the tagline "Home maintenance, engineered." |
| C4-02 | "Who we are": Solvo lets clients book home maintenance and improvement services in one place while keeping an up-to-date profile of their home; we arrive, complete the work and give a detailed breakdown of what was done and why. Followed by "Example work": plumbing repairs, electrical repairs, tiling inside and out, kitchen and bathroom refits, bespoke carpentry, furniture repairs, furniture installation and assembly, water heating system installation, investigation and diagnostics, renovation project management. |
| C4-03 | "Core principles", four cards: Reliability (you book a service, we arrive on time), Familiarity (we get to know your house and fix the root cause, documenting as we go), Transparency and communication (clear objectives, quotations and records; full end-to-end visibility; if a job is not for us we say so and recommend someone else where we can). |
| C4-04 | How it works in three steps: Join (free account or membership, house profile) → Schedule a job (pick a time, describe with photos, video and voice notes, accept the proposal) → Work is carried out (report, then invoice and payment in the app). |
| C4-05 | Rates table, read from settings (example values below); all prices include IVA: membership €59/month; handyman €30/h members, €35/h non-members; plumbing and electrical €60/h non-members, 10% off for members; tiling and carpentry price on application; emergency call-out €120 + €60/h. |
| C4-06 | Solvo Plus benefits box, from settings: the monthly price, the monthly credit and how long it builds up, the free call-outs a month and their value (the Solvo Free call-out price), member prices on work and services, each member hourly rate beside the Solvo Free rate. No saving figure is shown. Minimum term in small print beneath. The same box is used on Join step 3 (C5-05). |
| C4-07 | Emergencies (active leaks, total power loss, overflows) get no waiver or discount; 2-hour response target, not a guarantee. |
| C4-08 | "Work we don't do": structural work, roofing, locks, permit work and DGEG sign-offs on electrical work. Beneath it: plastering, concrete, demolition, and knocking down or building non-load-bearing walls only as part of a larger project such as a kitchen or bathroom refit, never as jobs on their own (BR-14). The home page shows the same. |
| C4-09 | Service area: about 15 km around Ericeira. |
| C4-10 | Ends with Join → C5 and Enquire → C6; Back returns to the previous screen. |
| C4-11 | All rates and terms are read from settings (P-06), never typed into the page. |

[embedded content: C4 about and rates · full page, top to bottom]

### C5 · Sign-up (PB)

Anyone can create a free account and house profile; joining the membership is an optional step (BR-48). Consent is given before the account is created, and payment activates the membership only for those who join.

| ID | Requirement |
| --- | --- |
| C5-01 | Two steps with a progress indicator: Account and Property. Clients can go back a step without losing what they entered. Then comes an optional Solvo Plus page (C5-05), and Payment only for clients who choose Solvo Plus (C5-06). The office is told of the new account once Property is done. |
| C5-02 | Step 1, Account: name, email, password. Email confirmed by a verification link. |
| C5-03 | Step 2, Property: address with autocomplete, converted to map coordinates; pin-drop fallback for imprecise rural addresses (the "use my location" button, placed above the address box); phone number. |
| C5-04 | Location check: the property must be within the service radius of the base (15 km at launch; both are settings). Outside it, the client sees "We don't cover your area yet" and can join a waiting list. |
| C5-05 | After Property, a page headed "Your account is ready" with "Go to my dashboard" as the main button, and Solvo Plus beneath it as a folded, optional extra: the benefits box (C4-06), a line on who it suits and "Add Solvo Plus". Clients who already have an account reach the same benefits from the dashboard or Account and settings, headed "Solvo Plus", with "Join Solvo Plus". |
| C5-06 | Step 4, Payment (only for clients who choose to join): recurring monthly charge by SEPA Direct Debit (default) or card through Stripe. The app never stores card or bank details. |
| C5-07 | Terms and privacy consent tick required before the account is created; the date and time of consent are stored. |
| C5-08 | No separate Welcome step: finishing sign-up, or coming back from payment, opens the dashboard with a one-time welcome note on what to do next, worded for Solvo Free, Solvo Plus, or a Solvo Plus payment still to arrange; receipt by email. |
| C5-09 | A free account works straight away; until the email is verified, the dashboard shows a reminder with a button to resend the link. A client who stops before adding their property is asked on the dashboard to carry on; one who chose Solvo Plus but did not pay gets a link back to Payment. No membership benefits until payment succeeds. |
| C5-10 | Step 4 opens Stripe's own payment page for the monthly membership, SEPA Direct Debit first and card as the alternative. The membership, and its first month of credit, start as soon as the client completes that page. A direct debit that later fails stops the membership, and the client and the office are told (BR-53). |
| C5-11 | An optional NIF (Portuguese tax number) when creating the account, beside the phone number, for invoices and receipts. It can be added or changed later (C13-10), and staff see it on the client record and at the receipt step. |

[embedded content: C5 sign-up · two steps to a free account, then optional Solvo Plus and payment]

### C6 · Enquire (PB)

Non-members request work without an account; Steve replies with a time and quote, so there are no self-booked time slots.

| ID | Requirement |
| --- | --- |
| C6-01 | Reachable without an account from C1, C7 and C4. |
| C6-02 | Shows non-member rates from settings, including IVA, with a "Members pay less" panel linking to C5. |
| C6-03 | Form: name, phone, email, type of job, address, description, preferred days or times of day. |
| C6-04 | Address goes through the same service-area check as C5-04. |
| C6-05 | Optional photos and short video, compressed on upload. |
| C6-06 | Privacy consent tick required before sending. |
| C6-07 | WhatsApp as a secondary option, opening a chat with Steve's business number. |
| C6-08 | On send: on-screen confirmation, a confirmation email to the client, and a notification to Steve's admin enquiries inbox. |
| C6-09 | Each enquiry is saved as a lead. Steve converts it into a booked job; if the client later joins, their history carries over. |
| C6-10 | Emergency service is for members only at launch (BR-50), so the form has no emergency option and points people to the membership. When BR-50 is opened to everyone, an urgency field returns and emergency enquiries are flagged in the admin inbox. |
| C6-11 | While emergency service is members only (BR-50), the enquiry form and the free-account dashboard say so, with a Message us on WhatsApp button and a Call us button, then the public email address (info@solvohome.com) shown in full with a Copy button and a note to put URGENT in the subject. Each shows only when its setting is filled in. The emergency screen (C20) shows the same box. Hidden once BR-50 is opened to everyone. |
| C6-12 | What happens next, on the form, its on-screen confirmation and the confirmation email: "A member of the team will assess your enquiry and, for requested work, propose a date and time for a first visit." |
| C6-13 | Spam check on sending. The form carries a hidden field only bots fill in and the time it was shown. An enquiry is caught as spam when the hidden field is filled, the form was not loaded or was sent within 3 seconds, the description reads like a sales pitch (SEO, web design and similar), the description is one random-looking word, or the name is one word with digits in it. The sender sees the normal "sent" message. A caught enquiry is saved with the reason but sends no emails, raises no notification, keeps no files and appears only under Spam (A3-10). |

[embedded content: C6 enquire · rates panel beside the enquiry form]

## Section 1 business rules and settings

Every value below is a setting per business (P-06), shown here with example values. Prices anywhere in this spec are examples that show how the rules work; the live prices are the ones set in Admin → Settings, and those win wherever the two differ. All prices include IVA.

**Copy rule.** This spec names every screen, section, heading, card and button, and says what each block covers. The exact wording of explainer and marketing text (page intros, card text, About page copy, confirmation lines) is Steve's, kept in the app, and can change without a spec update; such changes are noted in the project log. The wording is part of the spec only for the terms, consent and privacy text, plan and status names, and any line that states a price, limit, guarantee or response time.

| ID | Setting | Solvo launch value |
| --- | --- | --- |
| BR-01 | Membership tiers | One tier at launch: €59/month |
| BR-02 | Included work | 1 hour a month, or its value against pricier services |
| BR-03 | Member discount | 10% off all services |
| BR-04 | Call-out fee waiver | Up to 3 waived call-outs a month for members, counted per job, not per day: a job over several days is one call-out. Members see how many they have left |
| BR-05 | Credit rollover | Unused hours roll over for up to 3 months |
| BR-06 | Minimum term | 1 month |
| BR-07 | Handyman rate | €30/h members, €35/h non-members |
| BR-08 | Plumbing and electrical rate | €60/h non-members; members 10% off |
| BR-09 | Emergency rate | €120 call-out + €60/h; no waiver or discount |
| BR-10 | Emergency definition | Active leaks, total power loss, toilet or shower overflows |
| BR-11 | Emergency response | 2-hour target, not a guarantee, within emergency cover hours of 6am to midnight every day. Outside those hours Steve helps if he can be reached, with no response target |
| BR-12 | Service area | About 15 km radius from the base location |
| BR-13 | Non-member booking | Free account holders request jobs through the same flow as members (C11 to C19) at non-member rates; people without an account use the enquiry form (C6). Nobody self-books a slot: every job is proposed and accepted |
| BR-14 | Out-of-scope work | Structural, roofing, locks, permit work, DGEG sign-offs on electrical work; referrals offered. Plastering, concrete, demolition and non-load-bearing walls only as part of a larger project (for example a kitchen or bathroom refit), not on their own. The first list is a setting; the second is fixed wording |
| BR-48 | Free accounts | Anyone in the service area can create a free account: house profile, job requests, history, gallery, documents and to-do list, at Solvo Free rates. Solvo Plus (the paid membership) is an optional upgrade. Cancelling Solvo Plus returns the client to Solvo Free, keeping history, media and documents |
| BR-49 | Member priority | Member requests are marked and listed above free-account requests in A3. A members-only booking window is not built at launch; it is a later option if demand outgrows availability |
| BR-50 | Emergency access | Members only at launch: the C20 emergency button and emergency rates are offered to members; free accounts and enquiries have no emergency option. A setting can open emergency service to everyone later |
| BR-51 | Service member discount | Members pay 5% less than the listed price of a service (C22). Services are occasional, so the discount is a small extra rather than a reason to join |
| BR-52 | Inactive free accounts | A free account stays while its holder uses it: any sign-in or use of the app (a job, message or upload) resets the clock. After 2 years without activity the account is deleted as a deletion on request is (X-05): personal details, house profile, photos, videos and documents are removed; bills, charges and the credit ledger are kept without the name, as the law requires. A warning email goes 30 days before, with a link to sign in and download their data (C13-05), and a reminder 7 days before; signing in at any point keeps the account. An account with an open job (requested, up to awaiting payment) or an unpaid charge is not deleted until it is settled. Former members follow the same rule once they are free accounts (BR-22, BR-48). |
| BR-53 | Membership payments | Each monthly membership payment through Stripe adds that month's credit automatically (BR-02, BR-05). A payment that fails is retried by Stripe; if it is still unpaid when the retries end, the membership ends as if cancelled (BR-24) and the client and the office are told. |
| BR-54 | Nothing to pay | A job whose bill comes to €0 after credit goes straight to Completed when the office releases it; no payment or receipt is asked for. |
| BR-55 | Membership receipts | A receipt for each membership payment is uploaded to the client's Documents within 5 days of the renewal date. |
| BR-56 | Notice to change or cancel | The minimum notice to cancel or change the time of a confirmed visit free of charge is 24 hours before its start (BR-25); inside that window it is a late cancellation (BR-26, BR-29). Emergencies follow BR-28. Stated in the terms (X-18). |
| BR-57 | Plan names | The free account is Solvo Free and the paid membership Solvo Plus wherever the two are told apart, including the office screens, emails and Stripe (product name "Solvo Plus"). The terms keep "membership" until the next terms version. Client pages call the BR-04 allowance "free call-outs" and give their value, the Solvo Free call-out price from settings |
| BR-58 | Jobs over several visits | A job can run over several visits on different days: proposed at the start (A2-22), added later with the client's approval (A2-23), or agreed on site (A6-13). It stays one job: one call-out (BR-04), timer time added up across visits, and one bill when the work is finished (BR-46). Each visit follows the notice rule for changing or cancelling it (BR-56), measured from that visit's own start; cancelling the job cancels every visit still to come. |

Some existing clients keep a lower legacy handyman rate (€25/h); the admin side needs per-client rate overrides for this.

## Section 2: Member dashboard and jobs

Section 2 covers everything a signed-in member does: create and schedule jobs, follow them through to completion, and manage their membership. "Job", "task" and "work" mean the same thing until defined otherwise; this spec uses "job".

| Screen | Name | Platform | Purpose |
| --- | --- | --- | --- |
| C3 | Dashboard | PB | Member home: credit, next job, links to everything |
| C8 | Upcoming work | PB | List of jobs not yet completed |
| C9 | Work history | PB | Table of completed jobs |
| C10 | Gallery | PB | All job photos and videos |
| C11 | New work | PB | Start a new job or continue a draft |
| C12 | To-do list | PB | Reminders to turn into jobs later |
| C13 | Membership and settings | PB | Membership, preferences, app settings |
| C14 | Job | PB | Full detail of one job |
| C15 | Basics | PB | Job type and property |
| C16 | Details | PB | Description and media |
| C17 | Schedule | PB | Credit, preferred time, access, submit |
| C18 | Drafts | PB | Unfinished jobs to continue or delete |
| C19 | Submitted | PB | Confirmation and next steps |
| C20 | Emergency | PB | Call or WhatsApp Steve directly |
| C21 | Resources | PB | Steve's library of guides and checklists, saved to Documents |
| C22 | Services | PB | Fixed-scope services anyone can request |

[embedded content: Section 2 flow · create, submit, follow]

All job screens read from one job record, so a change made anywhere shows everywhere.

### Job data model, statuses and naming

One central database holds every job against the client number; C14 and the admin job view are windows onto the same record.

| ID | Requirement |
| --- | --- |
| J-01 | Structure: Client (account, membership, credit) → Property (a client can have several) → Job → media, notes, voice notes, the bill and the receipt PDF. |
| J-02 | Every client has an ID: the first three letters of their surname plus a client number, for example MUR01. Client numbers start at 01 and count up across all clients, adding digits as needed (MUR100). |
| J-03 | Job names are the client ID, a 3-digit job number and the type: for example MUR01-003 Plumbing for Murphy's third job. The name is created when a draft starts (MUR01-003) and the type is added once chosen. Clients never type a name. |
| J-04 | Job numbers count per client and are never reused, even if a draft is deleted. |
| J-05 | A confirmed job's date, start time and duration are fields on the job; the calendar is built from these, not stored separately. |
| J-06 | A job can include several job types, and the same type more than once, each as its own line item (BR-43). The job name uses the first type chosen. |

Job statuses, shown on C8, C9 and C14:

| Status | Meaning | Client sees | Shown on | Moved by |
| --- | --- | --- | --- | --- |
| Draft | Started, not submitted | Draft | C18 | Client |
| Requested | Submitted with a preferred time; awaiting review | Requested | C8 | Client |
| Proposed | Office has sent date, time, estimated duration and line items; the slot is held as tentative | Needs your approval | C8 | Office |
| Confirmed | Client accepted; locked into the calendars of the client and the assigned technician | Confirmed | C8 | Client (Office for emergencies) |
| In progress | Work under way | In progress | C8 | Technician |
| Under review | Technician has finished; the office checks the report and bill before the client sees them | Work complete, creating report | C8 | Technician |
| Invoiced | Report and bill released to the client; awaiting payment | Invoiced, awaiting payment | C8 | Office |
| Completed | Payment received, by Stripe or recorded by the office, or nothing to pay (BR-54); the final status | Completed | C9 | Office, or automatically when paid through Stripe |
| Cancelled | Ended before work started, for a recorded reason (J-07) | Cancelled | C9 | Client, Office or system |

J-07 · Declined is no longer a separate status. Every Cancelled job records a **reason** (proposal declined, proposal expired, cancelled before work started, no access on arrival, next booking moved by an extension) and **who initiated it** (client, office or system). The reason drives the charge rules: only a late cancellation of a Confirmed job or no access on arrival can carry a charge (BR-25 to BR-30); a declined or expired proposal, or a cancellation caused by Steve's schedule (BR-47), never does.

J-08 · From version 0.23 two statuses have new names: "Completed" (released, awaiting payment) is now **Invoiced**, and "Paid" is now **Completed**. Where a requirement written before 0.23 says Completed for a job awaiting payment it means Invoiced, and where it says Paid it means Completed.

Because client numbers are never shared, IDs stay unique even when surnames match (MUR01, MUR02). The client ID is also the customer number shown on C3.

### C3 · Dashboard (PB)

| ID | Requirement |
| --- | --- |
| C3-01 | Shows customer number and credit balance in euros, with the expiry date of any rolled-over credit. |
| C3-02 | Next job card (name, date, status) → C14. |
| C3-03 | "Schedule work" is the primary button → C11; with no drafts waiting it opens a new job straight away (C15), otherwise C11 offers the drafts first. |
| C3-04 | Links: Upcoming work → C8 and Work history → C9 on the Next job card; Maintenance list (the to-do list) → C12 and Photos and documents → C10 on the Your house card; Account and settings → C13 from the header, and for members from the credit line (C3-01). |
| C3-05 | Emergency button, visually distinct from everything else, shown to members only at launch (BR-50) → C20. |
| C3-06 | Alerts for proposals to accept, jobs confirmed and jobs completed, and a To pay alert, with the amount and Pay now, for each invoiced job. |
| C3-07 | Free accounts see the same dashboard without credit or the emergency button. Below the Your house card, one quiet Solvo Plus card for people with a lot of work or several properties: the monthly price and what it adds (lower rates, monthly work credit, free call-outs) in one line, and a link to C5-05. Every figure is read from settings. |
| C3-08 | Staff accounts (Owner, Office, Technician; A9-01) never see the prompt to finish joining (C5-09); the dashboard points them to the admin side instead. |
| C3-09 | Layout, top to bottom: alerts (email verification C5-09, proposals to approve and bills to pay C3-06); Next job across the full width, leaving out a job already shown in an alert; then one Your house card (the address and photo count, opening the house profile, with Maintenance list and Photos and documents beneath it); then the Solvo Plus card (free accounts, C3-07); then the urgent contact box (free accounts while emergencies are members only, C6-11). Services, Resources, Account and settings and Notifications are reached from the header and are not repeated as cards. For members, the line under the greeting shows the credit balance and free call-outs left (C3-01). "Schedule work" stays top right and is the only large button (C3-03). |
| C3-10 | Retired in 0.46: the dashboard no longer has Services and Resources cards; both stay in the header (C3-09). |

### C20 · Emergency (PB)

| ID | Requirement |
| --- | --- |
| C20-01 | Members only at launch (BR-50). Explains what counts as an emergency and shows emergency rates, both from settings. |
| C20-02 | "Call me" dials the business phone number; "Message me" opens a chat with the WhatsApp Business number. Both numbers are settings and can point to whoever is on call. |
| C20-03 | Short safety prompt: if safe, turn off water or power at the mains. |
| C20-04 | Each tap is logged on the client's record so Steve can turn it into a job afterwards. |
| C20-05 | Works without a data connection (calling needs no internet). |

### C8 · Upcoming work (PB)

| ID | Requirement |
| --- | --- |
| C8-01 | Lists jobs from Requested to Invoiced (shown as "Invoiced, awaiting payment"), soonest first; Under review shows as "Work complete, creating report". Drafts are in C18, not here. |
| C8-02 | Each row shows name, date (or "Date pending") and status; tapping opens C14. |
| C8-03 | Jobs needing client action, such as a proposal to accept, are highlighted as "Needs your approval". |
| C8-04 | "Schedule work" → C11. It is the page's only Schedule work button: an empty list says to use it rather than repeating it. |

[embedded content: C3, C20 and C8 · phone layouts; example values only]

### C11 · New work (PB)

| ID | Requirement |
| --- | --- |
| C11-01 | "Schedule work" creates a draft and its name (J-03), then opens C15. |
| C11-02 | "Continue a draft" → C18, showing how many drafts exist; hidden when there are none. |
| C11-03 | Bigger projects start here like any job; Steve proposes a quote instead of an hour estimate. |

### C18 · Drafts (PB)

| ID | Requirement |
| --- | --- |
| C18-01 | Lists drafts with name, when last saved and the step reached, laid out like C9. |
| C18-02 | Continue resumes at the step where the client left off (C15, C16 or C17). |
| C18-03 | Delete asks for confirmation; the job number is not reused. |
| C18-04 | Drafts untouched for 90 days get a reminder, then their media is deleted (period is a setting). |

### C15 · Basics (PB), step 1 of 3

| ID | Requirement |
| --- | --- |
| C15-01 | Shows the automatic job name; the type suffix appears as soon as a type is picked. Not editable by the client. |
| C15-02 | Job type: clients pick one or more types from the list set by each business. Solvo: assembly, repair, assessment, electrical, plumbing, tiling, carpentry, other (BR-41). |
| C15-03 | "Assessment" is for work that needs looking at first; Steve may arrange a site visit before proposing a quote. A first visit is never required for simple jobs (for example assembly or shelving). If Steve judges a request is larger or more complex than described, he can change its type to Assessment and propose a site visit instead (A2-12). |
| C15-04 | Property: Home by default, another saved property, or "+ Add a property", which runs the service-area check (C5-04). |
| C15-05 | On every step (C15 to C17): continuous autosave, "Save and exit", and "Delete draft" with confirmation. |
| C15-06 | All three steps work offline; the draft syncs when signal returns. |

[embedded content: C11, C18 and C15 · phone layouts; example values only]

### C16 · Details (PB), step 2 of 3

| ID | Requirement |
| --- | --- |
| C16-01 | Description by typing, a voice note, or both; voice notes are stored as audio on the job. |
| C16-02 | Photos and video captured in the app or uploaded from the phone's gallery, with three buttons: Take photo, Record video and Choose from gallery (X-17). Several can be chosen from the gallery at once; they upload one after another, with progress shown. |
| C16-03 | "Share to Solvo" from the phone's gallery adds photos or video to a draft. |
| C16-04 | Video is compressed and length-capped (60 seconds by default, a setting); uploads run in the background and queue when offline. |
| C16-05 | Leaving the app, for example to use the phone's own camera, loses nothing: the draft is autosaved. |
| C16-06 | Later phase: automatic transcription of voice notes so Steve can read them. |
| C16-07 | Tasks: a request can list several small items as tasks instead of a job for each (for example "fix the dripping tap", "rehang the bathroom door"). Each task has a name, an optional short description, and its own photos, video and voice notes. The request keeps one property, one preferred time and one overall description; a request without tasks works as before. |

### C17 · Schedule (PB), step 3 of 3

| ID | Requirement |
| --- | --- |
| C17-01 | "Use credit" toggle showing the available balance in euros; credit is applied to the final cost at completion. |
| C17-02 | Preferred day and start time chosen on a calendar grid like Google or Apple Calendar: hours down the left, days across the top, with arrows to move a week at a time on a computer or 3 days at a time on a phone. Free time within Steve's working hours is light, semi-transparent blue, and the client taps it to choose the start. Unavailable time is grey with no details: jobs holding time (BR-16), Steve's own blocks and busy time from his calendar (A5-08). This replaces a list of times to tick. |
| C17-03 | After choosing the start, the client says roughly how long they think it will take: 1 hour, 2 hours, 3 hours, half a day, a full day, or Not sure. It is a guide only and never stops a booking, even when it is longer than the free time after the start. Steve sets the estimated duration in his proposal (BR-15); hourly jobs are billed on actual time on site (BR-46). |
| C17-04 | Access details (keys, pets, parking) default from the property and can be changed for this job; "I will be home" option. |
| C17-05 | The client gives no price estimate. Steve adds an estimate or quote at review, with the duration informed by the client's guide (C17-03), and sends it as a proposal. |
| C17-06 | "Send request" sets the status to Requested, notifies Steve and opens C19. |

### C19 · Submitted (PB)

| ID | Requirement |
| --- | --- |
| C19-01 | Confirms submission and shows the job name. |
| C19-02 | Explains next steps: Steve reviews the request and sends a proposal (time, duration, estimate or quote); accepting it locks in the booking. |
| C19-03 | "Go to dashboard" → C3; "View this job" → C14. |

[embedded content: C16, C17 and C19 · phone layouts; example values only]

### C14 · Job (PB)

| ID | Requirement |
| --- | --- |
| C14-01 | A window onto one job record: name, status, date, time and estimated duration, property, description, voice notes, photos and videos. |
| C14-02 | On Proposed jobs, shows Steve's date, time, duration and line items (an estimate or quote on each) and any estimated materials (A2-17), the response deadline, and three buttons: Approve (navy) and Decline (red) side by side, with Request changes beneath them, opening a box for what the client wants changed (BR-31 to BR-33). Where credit will be used, the estimate shows the membership credit line (A2-19). |
| C14-03 | Once confirmed, the calendar invitation is emailed to the client, so the job page has no "Add to calendar" button. A calendar subscription stays planned (X-14). |
| C14-04 | "Request a new time" sends a reschedule request that Steve confirms. The form opens from a "Change the time…" button, like Cancel. Up to 3 requests per job (a setting); the limit is not shown to the client. Once used, the form is replaced by "To change the time of this visit again, please send Solvo a message below." Requests within 24 hours of the start count as a late change (BR-29). On a job with several visits the client picks which visit to move, from those still to come. The button shows only until work starts: once the job is In progress it is hidden, and the client sends Solvo a message instead. Whether a request is late is judged from the start of the visit being moved, not the job's first visit. |
| C14-05 | "Cancel job" is available until the job is In progress, except while a proposal waits for an answer, when Decline does the same. Within 24 hours of the start, the confirmation shows the late-cancellation charge, or notes that the client's free late cancellation for the year applies (BR-25 to BR-30). The Cancel button is red, with a "Back to dashboard" button below it at the bottom of the page. |
| C14-06 | Completed jobs show the report: work done, time spent, credit used, before and after photos, and the receipt PDF once paid. |
| C14-07 | Every job in Work history (C9), paid or cancelled, offers "Rebook", which copies the job into a new draft. |
| C14-08 | Steve sees the same record on the admin side, with editing controls. |
| C14-09 | Once a technician is assigned, shows who is coming: name and photo. |
| C14-10 | On Invoiced jobs ("Invoiced, awaiting payment"), a Pay now button opens a Stripe-hosted payment page for the bill total after credit (card, MB WAY, Apple Pay or Google Pay). A successful payment marks the job Completed. Cash and bank transfer stay available and are recorded by the office (A6-10). |
| C14-11 | Documents linked to the job (for example the PDF quote attached to a proposal) are listed on the job and open from there. |
| C14-12 | Every released job (Invoiced or Completed) has a job report: a printable page with the work done, time spent, line items, materials, credit used, and before and after photos, which the client can open or save as a PDF from the browser. It is listed in Documents as a Job report (C10-06). |
| C14-13 | When an extension moves a client's booking (BR-47), their job shows the old and new times with "Accept the new time" and "Cancel at no charge". Cancelling records the reason "Moved by an extension", started by the client, and never carries a charge (J-07). Until they answer, the booking stands at the new time. |
| C14-14 | A late-cancellation or no-access charge left to pay (BR-26, BR-27) has the same Pay now button, by card, MB WAY, Apple Pay or Google Pay; paying settles the charge. |
| C14-15 | The client's job page lists the tasks (C16-07) with their photos; once the work is done, each shows as done or not done with the reason, and the job report (C14-12) includes them. |
| C14-16 | On an Invoiced job the first box is the total due, in large text, with a prominent Pay now button on its right (C14-10). Beneath it, the breakdown (labour lines with hours and rate, call-out, materials, membership credit used, total) shows open and can be minimised. Beside Pay now, a line says bank transfer or cash also work, with the IBAN and reference available on request. The report, tasks and photos follow. Once paid, the box stays at the top as a green "Paid €X on <date>" with the receipt. |
| C14-17 | Next step first: the client's job page opens with what the client needs to do: continue a draft, add files a service asks for, answer a proposal, pay the bill or a charge. When nothing is needed, the first box says what happens next, for example "Solvo is preparing your proposal" or "Booked for Tuesday 14:00". The rest of the job follows. |
| C14-18 | Next to Approve on a proposal: "By approving you accept our terms", linking to the terms page (X-18). Approving records acceptance of the current terms version with the date and time, for every client, including those whose job came from an enquiry (C6-09) and who never ticked the terms at sign-up. |
| C14-19 | A job with more than one visit lists them in date order, for example "Visit 1 of 3: Tuesday 12 January, 09:00 to 13:00", with past visits marked done. The dashboard and Upcoming work (C8) show the job's next visit. To change one visit's time the client uses Change the time (C14-04) and picks the visit, or once work has started sends Solvo a message; Steve decides what moves (A2-24). |
| C14-20 | When more visits are proposed on a booked job (A2-23), the job page opens with them (C14-17): the new dates and times, the note, any extra lines and the new estimated total, with Approve, Decline and Request changes as on a proposal (C14-02, C14-18). Approving books them; declining removes them and the job carries on with the visits already agreed; Request changes sends the client's note to the office, who can send the visits again. Moved visits (A2-24) are shown the same way, each with its old and new time; approving moves them, declining keeps the times already agreed. Visits the office booked as already agreed with the client (A2-26) are not sent for approval: the client sees them booked, with a message on the job. |

### C9 · Work history (PB)

| ID | Requirement |
| --- | --- |
| C9-01 | Paid and cancelled jobs (including declined and expired proposals), newest first. Every job here offers "Rebook" (C14-07). |
| C9-02 | Columns: job number, title, date, description and cost in euros. The phone layout drops the description column. |
| C9-03 | Tapping a row opens C14. |
| C9-04 | Filter by property and job type. |

### C10 · Gallery (PB)

| ID | Requirement |
| --- | --- |
| C10-01 | Every photo and video is stored against its job. The gallery groups by job by default, with a date view and a photos or videos filter. |
| C10-02 | Opening an item shows it full size with a link to its job (C14). |
| C10-03 | Before, during and after tags (A6-05) show as labels and feed job reports. Within each job, media is grouped by tag, and a filter shows one tag across all jobs (for example every "during" photo of a property). Captions and the Important flag (A6-11) show here; Important items have their own filter and cannot be deleted by the client. |
| C10-04 | Shows the client's storage used against their allowance (a setting; 2 GB for members, 500 MB for free accounts (BR-21)). Steve's own job photos do not count towards it. |
| C10-05 | Clients can download their photos and videos. |
| C10-06 | Two tabs: Photos and videos, and Documents. Each document has a type (Quote, Job report, Floor plan, Troubleshooting, How to guide, Warranty or certificate, Manual, Saved resource, Other), a title, an optional caption, the date added and who added it. It belongs to a property and optionally to a job. Troubleshooting documents are guides specific to the client's house (for example "how to reset the boiler"). Job reports are created automatically for every released job (C14-12); saved resources come from the library (C21) |
| C10-07 | Clients can upload their own documents (PDF, images, Word, Excel), within their allowance and the per-file cap (BR-21). Clients can add a new version of a floor plan or of their own documents; earlier versions stay in the document's history. PDFs and images open in the app; Word and Excel files download. Clients can delete only documents they uploaded themselves, and not while Important; staff documents are deleted only by staff |
| C10-08 | Filters: type, job and Important. Documents Steve marks Important cannot be deleted by the client. Important documents are listed first, newest at the top, then all the others, newest at the top. Clients see only documents switched to "Visible to client". |
| C10-09 | Staff can add a link as a document: a title, a web address (https only), a type (for example Floor plan), an optional caption, the property and optionally the job. It is listed in the client's Documents with the others, under the same visibility, Important and filter rules, and opens in a new browser tab. It is used, for example, for the live, zoomable floor-plan viewer from the Plan Redraw Service (C22-03). A link uses none of the client's allowance, and staff can change its address later. Clients cannot add links. |
| C10-10 | Drawing files (DXF and DWG) can be uploaded as documents by staff and by clients, alongside PDF, images, Word and Excel, within the same allowance and per-file cap (BR-21). They download rather than open in the app, and take new versions like any floor plan (C10-07). |

[embedded content: C14, C9 and C10 · phone layouts; example values only]

### C21 · Resources (PB)

| ID | Requirement |
| --- | --- |
| C21-01 | A library of items Steve uploads (seasonal checklists, "what to do if…" guides and similar), each with a title, a description and a category. Reached from the main menu. The menu link appears only once at least one item is published. |
| C21-02 | Every signed-in account, free or member, can open and download every published item. Visitors who are not signed in see titles and descriptions only, with "Create a free account to download" (C5). |
| C21-03 | "Save to my documents" adds the item to the client's Documents as a Saved resource (C10-06). It is a link, not a copy: it uses none of the client's allowance, and when Steve updates the item every saved link shows the new version. The client can remove it again. |

### C22 · Services (PB)

| ID | Requirement |
| --- | --- |
| C22-01 | A catalogue of fixed-scope services (for example paper-to-digital floor plans, a full house assessment, an annual maintenance check), public and reached from the main menu. Each shows a title, a description, what is included, the price (or "from" a price), the member price (BR-51) and whether a site visit comes first. |
| C22-02 | Anyone with an account, free or member, can request a service. "Request this service" starts a normal job request (C15) with the service named, so it follows the usual proposal, booking and billing (A2-15). Visitors are asked to create a free account first. |
| C22-03 | What a service produces is filed in the client's Documents against the job (for example the digital floor plan as a Floor plan, the assessment as a Job report). |
| C22-04 | A service can have its own details page on the Solvo site: a full write-up with headings, lists and price tables (A13-02), reached by "More details and full prices" on its card and ending with the usual price and "Request this service". Services without one show the card only. |
| C22-05 | Staff (Owner, Office) see the catalogue and details pages as clients do, but where a client's "Request this service" button would be they see a note saying clients request the service there. Staff do not request services themselves; the office starts a job for a client from the client's record (A2). |
| C22-06 | A request made from a service names the service as its kind of work. Step 1 (C15) shows the service instead of the job type list, and the job name ends with the service's title instead of a type (J-06). |
| C22-07 | A service can ask the client for files (A13-03), for example the original plans as a PDF or photos. Step 2 (C16) then shows that request with an upload for PDFs and images; each file is filed in the client's Documents against the job, under the type the service sets (C10-06), and counts towards the client's allowance (BR-21). Where the service makes files required, the request cannot move past step 2 or be submitted without at least one. |

### C12 · To-do list (PB)

| ID | Requirement |
| --- | --- |
| C12-01 | Clients add short reminders at any time. The screen tells them Steve can see the list, so he can suggest work during visits. |
| C12-02 | "Make this a job" starts a new draft with the reminder's text as the description, then opens C15. |
| C12-03 | Items can be ticked off or deleted; ticked items move to a Done list. Items turned into jobs link to that job. |

### C13 · Account and settings (PB)

| ID | Requirement |
| --- | --- |
| C13-01 | Membership card: tier, price, status, credit balance with expiry, free call-outs left this month, next payment date. |
| C13-02 | Change payment method and view payment receipts. |
| C13-03 | Manage properties and their default access details; new properties run the service-area check. |
| C13-04 | Notification preferences (app and email) and the calendar subscription link. |
| C13-05 | Privacy and my data: download my data or request deletion (X-05). |
| C13-06 | Change password and sign out. |
| C13-07 | Cancel membership, respecting the 1-month minimum; the client keeps a free account with their history, media and documents (BR-48). Before confirming, the client is warned that unused credit is forfeited (BR-24). |
| C13-08 | Cancelling a membership paid through Stripe stops further payments and takes effect at the end of the month already paid: the client keeps member rates, waived call-outs and credit until then, and the credit is forfeited when it ends (BR-24). The 1-month minimum is met by this, since the first month is always paid. |
| C13-09 | "Manage payment" opens Stripe's billing page, where a member changes their card or bank account and sees their past membership payments (C13-02). |
| C13-10 | The client can add or change their NIF (C5-11). |

[embedded content: C12 and C13 · phone layouts; example values only]

### Section 2 business rules and settings

As in Section 1, each value is a setting per business, shown with Solvo's launch value.

| ID | Setting | Solvo launch value |
| --- | --- | --- |
| BR-15 | Scheduling | Client picks a preferred day and start time; Steve proposes the final time and an estimated duration; the client accepts to confirm |
| BR-16 | Availability | Working hours, minus jobs holding time (Requested jobs at the client's preferred time, for the client's guide length (C17-03) or one slot when none is given, until the office proposes, declines or cancels; Proposed jobs at the proposed time as a tentative hold, including jobs the office creates; Confirmed and In progress jobs), minus busy time in Steve's synced calendar |
| BR-17 | Credit | Shown and applied in euros, so it covers pricier services; applied to the final cost at completion |
| BR-18 | Quotes | Every job is sent as a proposal for the client to accept, carrying an hour estimate or, where Steve judges it needed, a fixed-price quote (BR-46) |
| BR-19 | Job name format | Client ID (first 3 letters of surname + client number) + 3-digit job number + type, for example MUR01-003 Plumbing |
| BR-20 | Draft expiry | Reminder, then media deleted after 90 days untouched |
| BR-21 | Client upload allowance | 2 GB per member, 500 MB per free account; videos up to 60 seconds; documents the client uploads count towards it, up to 50 MB per file. Staff uploads and saved resources never count. A client over their allowance (for example after leaving the membership) keeps everything but cannot upload more until they are under it or rejoin |
| BR-22 | Media retention | Active members: kept for the membership. After leaving: 2 years, then deleted, with a download offered first. Disputed jobs held until resolved. Free accounts with no activity for 2 years: a warning email, then deletion with a download offered first |
| BR-23 | Cancellation | Client can cancel until the job is In progress |
| BR-24 | Credit on cancellation | Use it or lose it: unused credit is forfeited when a membership ends, with no refund. Stated in the terms and shown at cancellation |
| BR-25 | Notice period | More than 24 hours' notice: cancel or reschedule free |
| BR-26 | Late cancellation | Under 24 hours: 50% of the estimated job cost. Members pay from credit first, then any shortfall by card; non-members get a payment link |
| BR-27 | No access on arrival | Charged as a late cancellation |
| BR-28 | Emergency cancellation | Once Steve is on the way, the €120 call-out is payable in full |
| BR-29 | Late rescheduling and grace | Rescheduling within 24 hours counts as a late cancellation. Each client gets one free late cancellation or reschedule per year |
| BR-30 | Waiver | Steve can waive any late-cancellation or no-access charge per job, for genuine mistakes or emergencies |

## Section 3: Admin

Section 3 is Steve's side of the app: reviewing and proposing jobs, running the calendar, doing and completing the work on site, and managing clients, stock, SOPs and settings. It reads and writes the same database as the client screens.

| Screen | Name | Platform | Purpose |
| --- | --- | --- | --- |
| A1 | Dashboard | PB | Today at a glance, links to everything |
| A2 | Job | PB | Create, edit and propose any job |
| A3 | Requests and enquiries | PB | Member requests and non-member enquiries to review |
| A4 | Clients | PB | Client list and full client record |
| A5 | Calendar | PB | Week, day or list view of jobs |
| A6 | In progress | PB, phone-first | Doing and completing a job on site, offline-capable |
| A7 | Gallery | PB | All media, by client or job |
| A8 | SOPs | PB | Create, edit and review procedures |
| A9 | Settings | PB | Users, business settings, integrations, data |
| A10 | Work and stats | PB | Completed work and business statistics (to be built out) |
| A11 | Stock | PB | Stock levels, minimums, shopping list |
| A12 | Resources | PB | Upload and publish library items (C21) |
| A13 | Services | PB | Add, edit, order and show or hide services (C22) |

[embedded content: Job lifecycle · client and admin steps]

Jobs Steve creates himself (for example, quoting on site) start at Proposed. Emergencies skip acceptance and go straight to Confirmed.

### A1 · Overview (PB)

| ID | Requirement |
| --- | --- |
| A1-01 | The office start page is called Overview (in the header too). Summary cards: today's jobs, tomorrow's jobs, requests waiting, to review, awaiting payment, low-stock items once stock exists, and open emergencies last. Each opens its screen. There is no enquiries card: new enquiries are in the action list (A1-03). |
| A1-02 | Today's and tomorrow's schedule, each day under its own date heading, in time order, as the calendar (A5) shows it: every job visit with its start and end time, the job, the client and the address the client gave for the property (opening in a map), plus Steve's own blocked time. Tapping a job opens it. |
| A1-03 | "Needs your action" list: every task waiting on Steve, each with what to do and a link to it: new requests to propose; new enquiries to answer; proposals or extra visits the client asked to change; new-time requests from clients (C14-04); client messages not yet answered; finished work to check and invoice (Under review); payments to add a receipt for. Each leaves the list once it is done. Nothing that waits on the client is listed (proposals sent, invoices awaiting payment, which have their own card), and nor are cancelled jobs. |
| A1-04 | Emergencies (C20 taps and emergency enquiries) are pinned to the top, with a distinct notification. |
| A1-05 | No "+ Create job" button on the Overview: jobs are created from Jobs, a client's record and the calendar (A2). |
| A1-06 | Navigation to every admin screen, A2 to A11. On phones the menu collapses. |
| A1-07 | Technician Today: a technician's own start page, with their jobs for today in time order, each with its tasks, from the calendar, and the rest of the week below. Tapping a job opens A6. |

[embedded content: A1 admin dashboard · browser layout; example values only]

### A3 · Requests and enquiries (PB)

| ID | Requirement |
| --- | --- |
| A3-01 | Four tabs with counts: Member requests, Enquiries (non-members, from C6), Completed jobs to review (from technicians), and Waiting list (out-of-area sign-ups). |
| A3-02 | Emergencies sit at the top of every tab. |
| A3-03 | Member requests list: job name, type, client's preferred time, when received, status. Includes Requested jobs and Proposed jobs where the client asked for changes, with their note. |
| A3-04 | Selecting a request opens it in A2, pre-filled with everything the client entered: description, voice notes, media, preferred time and access details. |
| A3-05 | "Ask for more info" sends the client a note; the job stays Requested. |
| A3-06 | Enquiries: view details and media, reply, convert to a job (creating a non-member client record), invite to join, or decline. |
| A3-07 | Waiting list: name, contact, area and date; Steve can invite people once the service area grows. |
| A3-08 | Member requests carry a Member badge and sit above free-account requests, below emergencies (BR-49); within each group, oldest first. |
| A3-09 | Admin screens use the short status names (Requested, Proposed, Under review, Completed and so on). The client labels in the status table are for client screens only (C8-01). |
| A3-10 | Admin → Enquiries has a Spam filter (with a count) beside New, Handled and All; spam appears nowhere else (dashboard counts, Requests, a client's record). Each enquiry shows why it was caught, with "Not spam" to move it back; any enquiry can be marked as spam. Any enquiry can be deleted for good after a confirm step: the enquiry, its files and the office notifications about it go; a job already made from it stays; the audit log keeps only that it was deleted. The Spam filter has "Delete all spam". |

[embedded content: A3 requests and enquiries · browser layout; example values only]

### A2 · Job (PB)

One screen to create, review and edit any job; it opens from A3, A5, a client record or "+ Create job".

| ID | Requirement |
| --- | --- |
| A2-01 | Creating a job: search for a client and property, then the same fields as the client flow (type, description, voice notes, media). The job name is generated as usual. |
| A2-02 | Proposal fields: date and start time, duration, line items and a note to client. Each line has a job type, a description, and either hours at that type's rate or a quoted price; the same type can appear on several lines (BR-43). Credit is applied at completion. |
| A2-03 | The response deadline is filled in automatically (BR-31, BR-32) and can be edited. |
| A2-04 | "Send proposal" sets the job to Proposed, holds the slot as tentative in the calendar and notifies the client. Jobs created here start at Proposed. |
| A2-05 | "Ask for more info" (on requests) sends the client a note; the job stays Requested. |
| A2-06 | Emergency option: create the job directly as Confirmed, at emergency rates, with no acceptance step. |
| A2-07 | Quotes can include planned materials, from stock or one-off, priced with the margin (BR-35). |
| A2-08 | On existing jobs: reschedule (sends a new proposal), cancel, apply a late-cancellation or no-access charge, or waive it (BR-25 to BR-30). |
| A2-09 | Shows any per-client rate override, such as a legacy handyman rate. |
| A2-10 | Internal notes, never shown to the client. |
| A2-11 | "Assign to": one or more technicians, suggested by matching their skills to the job's line items and their availability. Set at proposal or after acceptance; the technician is notified. |
| A2-12 | Change a request's job type, including to Assessment. When Steve judges a request is larger or more complex than described (for example "tiling" that is really a bathroom renovation), he sends a proposal for an assessment visit instead of a priced proposal, with a note explaining why. The client accepts, requests changes or declines as with any proposal. The client's original description and media stay attached for quoting afterwards; every type change is recorded in the job log and audit log. |
| A2-13 | Each proposal line is either hourly (an estimate, billed on actual time) or a fixed-price quote (BR-46). Clients see "Estimate: N hours at €X an hour, billed on actual time" or "Fixed price"; the bill shows the same wording |
| A2-14 | A PDF quote can be attached to a proposal; it is saved to the client's Documents as a Quote linked to the job. The client still accepts, requests changes or declines in the app: the PDF never replaces the approval flow. |
| A2-15 | A request made from a service (C22) arrives with the service named; the proposal starts with one fixed-price line at the service price, member-discounted where it applies (BR-51). |
| A2-16 | The proposal sits directly under the client's request, then messages, then documents. Date and start time are filled from the client's preferred time and the duration from the hours on the hourly lines (at least the slot length, 60 minutes), so the client sees one length; all can be changed. Line items start as one line, with "Add a line" for more and "Remove" on each. An hourly line's subtotal is filled from the client's rate × hours; typing a different subtotal makes it a fixed price, and quote-only types take a typed subtotal. A running total (lines, call-out and any estimated materials) sits just above the send button. |
| A2-17 | "Include estimated materials" is an optional toggle on the proposal with an estimated materials amount. The client sees it as its own estimated line and in the estimate total; the bill still uses the materials actually logged on the job (BR-35). A placeholder until planned materials from stock (A2-07) are built. |
| A2-18 | When a request lists tasks (C16-07), the proposal starts with one line per task, named after it, for Steve to price by the hour or at a fixed price; lines can still be added or removed. The call-out line (BR-43) stays one per visit. |
| A2-19 | When the client wants to use credit (C17-01), the proposal shows an estimated membership credit line: the smaller of their available credit and the estimated total, so the total never goes below €0, with a note of any credit left over. It is labelled "Membership credit (estimated)"; the credit actually used is worked out at release from the final bill and the credit available then. |
| A2-20 | Next step first: the job's office page opens with whatever the job needs next as its first box: the proposal on a request, review and release when Under review, marking it paid when Invoiced and not paid through Stripe, and the receipt when paid without one. Everything else follows. |
| A2-21 | The office can add, change or remove tasks on any job from Requested to Under review, and split a job the client sent without tasks into tasks ("Split this job into tasks"). Before the proposal is sent, its lines start from the tasks (A2-18); after that, prices stay as proposed unless Steve sends a revised proposal. The client sees the tasks on their job page (C14-15). |
| A2-22 | A proposal can hold several visits on different days. Under the date, start time and length, "Add a visit" adds another visit with its own date, start time and length, and "Remove" takes one away. The length filled from the line hours (A2-16) is the total across the visits. Every visit is held as tentative in the calendar until the client answers, and the client approves, changes or declines them together (C14-02). The job keeps one call-out and one bill (BR-58). |
| A2-23 | "Propose more visits" on a Confirmed or In progress job: the office adds one or more visits (date, start time, length) with a note to the client and, where the work has grown, extra lines priced as in a proposal (A2-02). The new visits are held as tentative and the client is notified by email; the job keeps its status and the visits already agreed. The response deadline follows BR-31 from the first new visit. Extra time agreed on site with the client present stays as it is (A6-13), with no approval. It can be used as often as needed, at any visit, with no limit on the number of visits; visits proposed while an earlier set still waits for an answer join that set, and the client is told again. |
| A2-24 | "Move this visit" on each booked visit still to come of a Confirmed or In progress job, used when the client asks (C14-04) or when Steve needs to. Steve picks the new date and start time (and length if it changes) and chooses whether the later visits shift by the same amount or stay where they are. The app warns, without blocking, when visits would change order or come closer together than before, so waiting times such as drying or curing to the manufacturer's instructions stay Steve's call. The moved visits go to the client for approval as in A2-23 (C14-20): the new times are held as tentative and the agreed times stay booked until the client answers. Clash and blocked-time checks apply as for a proposal. |
| A2-25 | The office Jobs page lists jobs in two cards. Upcoming: every job not yet finished (drafts the office made, Requested, Proposed, Confirmed, In progress), ordered by the next visit, soonest first, with jobs that have no date yet last. Complete: Under review, Invoiced and Completed jobs, most recently finished first. Cancelled jobs are in neither card; a link under them shows how many there are and lists them. The status filter and search work on both cards. |
| A2-26 | Booking visits already agreed with the client. When Steve has agreed more visits (A2-23) or a new time for a visit (A2-24) with the client in person or by phone, he can book them straight away instead of sending them for approval: “Propose more visits” and “Move this visit” each have a second button, “Book now, agreed with the client”, and visits already waiting for the client’s answer can be booked the same way. The visits are booked at once, any extra lines join the job, and the client gets a message on the job, a notification and the calendar invitations, with no Approve or Decline to answer. The job’s history and the audit log record who booked them and that they were agreed with the client. The notice rule (BR-56) still applies to later changes. |
| A2-27 | Lines on the bill at review. When a job is Under review (A6-09), the office (with finance access) can change the lines that make up the bill before releasing it: change a line’s job type, description, hours worked or price, add a line for work agreed with the client on site (for example an extra task found on the day), and remove a line. Hours are billed in quarter hours as in BR-46. A line keeps its proposed rate unless its type changes; a new or retyped line takes this client’s rate for that type. The call-out line stays as it is. The total updates as the lines change, and the client sees the lines on the invoice when it is released. The change is recorded in the audit log. |
| A2-28 | Book a proposal agreed with the client. On a proposal for any client, office-run or not, the office can mark the estimate and the time as agreed by phone or in person, which books the job as if the client had approved it; the job history records who marked it and when. For a client with their own account the office first ticks “The client agreed this estimate and time with me”; the client is then told and sent the calendar invitations for the job and any later visits, as with visits booked as agreed (A2-26). An office-run account is sent nothing (BR-59). Booking this way does not accept the terms for the client (C14-18). |
| A2-29 | Book a job paid in advance. On a new job (Draft or Requested), staff with finance access can enter the amount the client already paid and how they paid, then Book as paid in advance: the job is booked at the chosen time with no proposal and no client approval, and the job history records who booked it. No emails or calendar invitations go to the client about this job at any stage; they see it, its messages and its report in the app. Photos, tasks and the report work as usual. The amount paid is the price of the job: no call-out line is added, the client never has anything more to pay, and at release the job is marked Paid with the method recorded at booking. The lines still record the work and hours for the office; the client sees the work and times without prices, and the amount paid in advance. Solvo Plus credit is not used on these jobs. |
| A2-30 | Release as already paid. When a job is Under review (A6-09) and the client has already paid for it, staff with finance access can choose how the client paid, attach the receipt PDF if they have it, and Release as already paid. The job is released and marked Paid with that method and date, with no invoice and no Pay now. The amount is the bill as reviewed (A2-27); Solvo Plus credit is not used. The client is told the report is ready and the job is paid. The receipt can be added later, as in A6-10. Not shown on jobs paid in advance (A2-29), which are settled at release anyway. The job history records who released it and how it was paid. |

[embedded content: A2 job · client's request beside Steve's proposal; example values only]

### A5 · Calendar (PB)

| ID | Requirement |
| --- | --- |
| A5-01 | A calendar grid like Google or Apple Calendar: hours down the left, days across the top, a week at a time on a computer and 3 days on a phone, with arrows to move back and forward; a list view stays. Free working time is light, semi-transparent blue. Jobs show as labelled blocks with the client, job name and status colour and open the job (A5-03); Steve's own blocks and Google busy time (A5-08) are grey with their reason or title. |
| A5-02 | Shows confirmed jobs, proposed jobs as held but tentative (with their response deadline), personal busy time from the synced calendar, and working hours. |
| A5-03 | Tapping a job opens A2; on the day itself, it opens A6. |
| A5-04 | Built entirely from job records (J-05) and kept in two-way sync with Google or Apple Calendar (X-13). |
| A5-05 | Warns of a clash before a proposal is sent into an occupied slot. |
| A5-06 | When a proposal's deadline passes, its hold is released automatically and Steve is notified. |
| A5-07 | A column or filter per staff member, with drag to reassign. Technicians see only their own calendar. |
| A5-08 | Steve's busy time comes from his Google Calendar through its private iCal address, read every 15 minutes, with a "Sync now" button. It blocks those times for clients, shows on the admin calendar as busy with the event's title (seen only by staff), and a proposal into busy time warns first (A5-05). Clients only ever see the time as unavailable. The first step towards full two-way sync (X-13). |
| A5-09 | Blocked time can span several days: from a date, optionally from a time, until a date, optionally until a time, for example a week off or "Friday 14:00 to Monday 12:00". Leaving the times blank blocks whole days. |

[embedded content: A5 calendar · week view; example values only]

### A6 · In progress (PB, phone-first)

Used on site, so everything here works offline and syncs when signal returns.

| ID | Requirement |
| --- | --- |
| A6-01 | "Start job" sets the status to In progress and starts a timer, with pause and resume. |
| A6-02 | Shows client, property and access details, the client's request (description, voice notes, media) and internal notes. |
| A6-03 | Links to relevant SOPs (A8) and the job's gallery. |
| A6-04 | A checklist of required materials and tools, from planned materials and linked SOPs. |
| A6-05 | Capture photos, video and voice notes. Each item can be tagged before, during or after, and has a "Visible to client" switch, on by default (BR-37). Tags are set by mode: Steve picks Before, During or After once and every photo taken carries it until he switches; the mode is remembered for that job on that device, so it survives a page reload. A "Select" mode retags several items at once |
| A6-06 | Materials are optional. Each line is either from stock (deducted from stock as it is logged) or a one-off purchase (description, cost, receipt photo). |
| A6-07 | Every materials line is priced at cost including IVA plus margin, 15% by default and editable per line, and added to the client's bill (BR-35, BR-36). |
| A6-08 | "Complete job": the total time spent (from the timer, editable), a report for the client (optional, recommended), notes for the office (A6-17), and a bill summary. Hours are not entered per line: the total time is split across the hourly lines in proportion to their proposed hours, so the estimate carries into the job, and the office can change any line at review (A6-09). Before and after photos are on the tasks (A6-16). |
| A6-09 | Completing sets the status to Under review. The office checks the report and bill, edits if needed and releases them; the job becomes Invoiced (or Completed when nothing is owed, BR-54, or Paid when the client has already paid, A2-30), the client is notified and the report appears on C14 (BR-44). |
| A6-10 | When payment arrives, Steve marks the job paid with the payment method and, where issued, uploads the receipt PDF from his own invoicing system (ATGO for Solvo); the job becomes Completed. The receipt is always filed in the client's Documents. Cash and bank transfer are recorded by hand. A payment made with Pay now (C14-10) marks the job Completed automatically, and the receipt PDF is uploaded afterwards (X-09). Until then it is flagged on A1. A job the client paid before release is released as already paid instead (A2-30), and its receipt can be added afterwards in the same way. |
| A6-11 | Any media item can have an optional caption for location and relevance (for example "Kitchen, cold feed 30 cm above worktop"), added at capture or later, and can be flagged Important. Any staff member can flag Important; clients cannot. Important items cannot be deleted until unflagged; only Owner or Office can unflag, and each unflag is written to the audit log. Clients can caption their own items only; staff captions are read-only to them |
| A6-12 | Extend or shorten an active job, agreed with the client on site (no notification to them). An extension either runs into the following time, or continues in another free slot such as the next morning, as part of the same job: one call-out, one bill, timer time added across visits. If the extension overlaps another client's booking, that client is notified and can accept the new time or cancel at no charge (BR-47). The calendar updates either way. |
| A6-13 | On an In progress job, the technician or office can change today's end time, later to extend or earlier to shorten, or add another visit to the same job in a free slot (for example the next morning). Neither notifies the job's own client, as it is agreed on site. Later visits show on the calendar (A5), on Today (A1) and in the technician's list, and hold their time against new bookings; the timer adds up across visits; the job keeps one call-out and one bill (A6-12). |
| A6-14 | Before an extension is saved, any confirmed booking it would overlap is listed. Saving moves each one to start when the extension ends (and any later booking that then overlaps, in turn), updates the calendar, and tells that client and the office (BR-47). Proposals and requests in the way are not moved; the office is told they now clash. |
| A6-15 | On site, a job's tasks show as a checklist with their photos and voice notes. The technician ticks each task done, or marks it not done with a short reason, and can file new photos against a task. Completing the job (A6-08) shows any task still open. |
| A6-16 | Once a job is started, the page is laid out for the work: the job name with the timer in line with it on the right; then the tasks (C16-07) as the first box or, for a job without tasks, the job itself as a single item carrying its description. Photos, video and voice notes are added on each task, upload on the left and voice note on the right, with tags, Visible to client and Important set at upload (A6-05, A6-11); there is no separate media box, and the description and line items are not repeated. Where and when sit at the bottom in a collapsed box. Before Start job, the page shows where, when and the description (A6-02). |
| A6-17 | Notes for the office: an optional box just above "Complete and send for review" for anything to flag, such as materials not logged, extra work done in the time, or why a task was not done. It reaches the office only, as an internal note with a notification. After completing, the technician sees a short "Sent for review" confirmation, not the full summary. |
| A6-18 | Marking a task done or not done, or reopening it, returns to that task on the page, not to the top of the list. |
| A6-19 | Staff on the on-site page have an "Office view" button, styled like "On-site view" on A2, to go back to the job's office page. |
| A6-20 | On site, staff can do the same (A2-21): add a task, change or remove one, or split a job sent without tasks into tasks, then tick them off and add photos and voice notes to each as usual (A6-15, A6-16). |
| A6-21 | Staff can move their photos, videos and voice notes on a job to another task (or to no task), and delete them for good after a confirm step, on site and on the office job page, while the job is Confirmed, In progress or Under review. Items marked Important cannot be deleted until Important is removed (BR-51); the client's own uploads are not changed. Every move and delete is written to the audit log. |
| A6-22 | Save draft: while a job is in progress, a "Save draft" button beside "Complete and send for review" keeps the report for the client and the notes for the office on the job without completing it, so they can be added to through the day or across visits. The saved text shows in the boxes whenever the page is opened, on any device, with the time it was last saved. A draft is not sent to the client or the office; completing the job sends it as before (A6-08, A6-17) and clears the draft. |

[embedded content: A6 on site · job, materials and completion; example values only]

### A4 · Clients (PB)

| ID | Requirement |
| --- | --- |
| A4-01 | Client list with search, filters (member, non-member, lapsed) and sorting. Each row: client ID, name, status, next job, credit balance. |
| A4-02 | Client record tabs: Overview, Jobs, Credit, Properties, Wishlist, Media, Documents, Log. |
| A4-03 | Overview: member since, number of jobs, income, time spent; membership tier and status; payment state (up to date or overdue). |
| A4-04 | Jobs: every job for the client, with an option to show drafts. |
| A4-05 | Credit ledger: every top-up, deduction, expiry and forfeiture, with expiry dates. Manual adjustments need a reason. |
| A4-06 | Properties: addresses, map pins and access details; Steve can add a property. |
| A4-07 | Wishlist: the client's to-do list (C12). "Make job" starts a proposal in A2. |
| A4-08 | Media: the client's photos, videos and voice notes with the same grouping and filters as the client gallery (tags, captions, Important; C10-03). The full A7 gallery stays in Phase 2. |
| A4-09 | Log: emergency contacts (C20), cancellations, charges and waivers, free late cancellation used, consents and privacy requests. |
| A4-10 | Per-client settings: rate override (such as the legacy handyman rate) and internal notes. |
| A4-11 | "+ Job for client" opens A2 with the client already chosen. |
| A4-12 | Documents tab: every document for the client, with the C10 types and filters plus visible or internal. Steve can upload, add versions, switch "Visible to client" (on by default), flag Important (locked against deletion; only Owner or Office can unflag, logged) and link a document to a job. Staff uploads do not count towards the client's allowance. |
| A4-13 | The client record shows when the client was last active and, once they have been warned, the date their account is due for deletion (BR-52). |
| A4-14 | The client record shows how a membership is paid: through Stripe (active, payment failing, or ending on a date) or recorded by hand. Activating a membership and recording a membership payment by hand stay available for members who pay by transfer or cash, and are marked as outside Stripe. |
| A4-15 | "See as client" on a client's record shows that client's dashboard and job pages as they see them, read-only. Each use is written to the audit log. |
| A4-16 | The client record runs, top to bottom: Contact (with membership), Enquiries, Jobs, House, Documents, Credit, Charges, then Rates and notes. |
| A4-17 | Add a client from Admin → People, as a person or a company. A person has a name; a company has the company name and a contact person. Both take a phone number, a NIF for invoices, the first property’s address and access notes, and an email address, which is optional until handover (A4-19). The client gets a client number as usual and starts as an office-run account (A4-18, BR-59). A company can have several properties, as any client can. |
| A4-18 | An office-run account is marked as such on its record and in the People list. The office uses it like any client record: properties, jobs (A4-11), documents and notes. On a proposal for an office-run account the office can mark the estimate as agreed by phone or in person, which books the job as if the client had approved it; the job history records who marked it and when. |
| A4-19 | Hand over: once an office-run account has an email address, a Hand over button on its record sends the account set-up link (X-25). From then on it is an ordinary Solvo Free account with all its history (jobs, photos, reports, documents and invoices), and the app emails it as it does any client. The link can be sent again if it expires. |
| A4-20 | Changing a client’s rate override (A4-10) also updates the hourly lines on that client’s jobs not yet released (Requested to Under review, not emergencies) that still carry the client’s previous rate for that kind of work. Lines priced differently on purpose, fixed prices and released invoices are not changed. The office is told how many lines were updated. |

[embedded content: A4 client record · overview tab; example values only]

### A10 · Work and stats (PB)

To be built out once the core flow is settled.

| ID | Requirement |
| --- | --- |
| A10-01 | All completed work across clients, filterable by client, type, property and date, with Steve's comments. |
| A10-02 | Business statistics, first release: income by month, hours worked, jobs by type, membership numbers and churn, paid and unpaid subscriptions, materials margin earned, average time from request to confirmation. Phase 2 adds number of clients, jobs and average spend per client, most requested job types, time on site and use of materials, as those features are built out. |

### A7 · Gallery (PB)

| ID | Requirement |
| --- | --- |
| A7-01 | All media across clients, nested client → job → item, with a date view and filters (photos, videos, voice notes, before and after, visible or internal). |
| A7-02 | The same media store as the client gallery (C10), organised by business → client → job. |
| A7-03 | Edit tags, switch "Visible to client", place a dispute hold, or delete with confirmation (logged). |
| A7-04 | Storage used per client and in total. |
| A7-05 | Phase 2: a Documents tab beside media, across all clients, with the A4-12 filters. Until then documents are reached from each client's record (A4-12) |

### A8 · SOPs (PB)

| ID | Requirement |
| --- | --- |
| A8-01 | SOP list with search, grouped by job type or category. |
| A8-02 | Create and edit SOPs: title, steps, photos, required tools and materials (linked to stock items), safety notes, version and last-reviewed date. |
| A8-03 | SOPs link to job types so they appear automatically in A6, or can be attached to a single job. |
| A8-04 | SOPs not reviewed for 12 months are flagged (period is a setting). |
| A8-05 | SOPs are internal and never shown to clients. |

### A11 · Stock (PB)

| ID | Requirement |
| --- | --- |
| A11-01 | Stock list: item, category, quantity, minimum level, unit cost, supplier. |
| A11-02 | Add stock when a delivery arrives, edit minimum levels, and adjust quantities with a reason. |
| A11-03 | Quantities drop automatically as items are logged on jobs (A6-06), with a history per item. |
| A11-04 | Items at or below minimum raise a low-stock alert on A1. |
| A11-05 | Shopping list: every item at or below minimum, with a suggested order quantity, exported as a PDF or document. |

[embedded content: A11 stock · browser layout; example values only]

### A12 · Resources (PB)

| ID | Requirement |
| --- | --- |
| A12-01 | Owner and Office upload library items (PDF, images, Word, Excel, up to 50 MB each), with a title, a description and a category, and publish or hide each one. Replacing an item's file updates it for everyone who saved it (C21-03). |

### A13 · Services (PB)

| ID | Requirement |
| --- | --- |
| A13-01 | Owner and Office add and edit services (title, description, what is included, price, "from" price or exact, site visit first), order them, and show or hide each one. Prices are per service; the member discount is a setting (BR-51). |
| A13-02 | Each service has an optional "Full details" field, written with simple formatting (headings, lists, tables), which fills its details page (C22-04). Left empty, the service has no details page. |
| A13-03 | Each service can ask the client for files (C22-07): a short instruction (for example "Upload your original plans: a PDF, a scan or clear photos of every sheet"), whether at least one file is required, and the document type the files are filed as (for example Floor plan). Left empty, no files are asked for. |

### A9 · Settings (PB)

| ID | Requirement |
| --- | --- |
| A9-01 | Users and roles, with several people allowed in each: Owner (everything); Office (requests, proposals, assignment, review, calendar and clients, with finances optional); Technician (only their assigned jobs, their own calendar, A6, SOPs and stock use; no client list or finances). Each person has skills (trades), working hours and a profile photo. |
| A9-02 | Business details: name, logo, base location, service radius, working hours, emergency phone and WhatsApp numbers. |
| A9-03 | Pricing and membership: tiers, prices, included credit, discount, rollover, minimum term, rates per job type, emergency rates (BR-01 to BR-14, BR-41 to BR-43). |
| A9-04 | Membership exceptions: per-client overrides, such as legacy rates (also editable in A4). |
| A9-05 | Job settings: job type list, response deadlines, default materials margin, draft expiry, client upload allowance, video length cap, media retention periods. |
| A9-06 | Integrations: calendar (Google and Apple, Outlook later), payment gateway (Stripe: account, payment methods, payouts). No invoicing integration (X-09). |
| A9-07 | Subscription summary: number of clients, active and lapsed members, paid and unpaid subscriptions. Detailed statistics live in A10. |
| A9-08 | Deleting a member runs a proper GDPR process: personal data anonymised, financial records kept as the law requires, media deleted after the retention period. Confirmed and logged. |
| A9-09 | Every settings change is logged: who changed what, and when. |

### Section 3 business rules and settings

| ID | Setting | Solvo launch value |
| --- | --- | --- |
| BR-31 | Response deadline | 24 hours before the proposed start. For a visit less than 24 hours away, the office sets it, defaulting to the start time, so urgent work that is not an emergency can still be booked at short notice |
| BR-32 | Short-notice jobs | Jobs can be proposed for a visit less than 24 hours away, for example urgent work that is not an emergency, whenever a slot is free; the office sets the response deadline, which defaults to the start time (BR-31) |
| BR-33 | Missed deadline | The job is cancelled automatically (reason: proposal expired, J-07), the calendar hold is released and Steve is notified |
| BR-34 | Emergencies | Created directly as Confirmed, at emergency rates, with no acceptance step or deadline |
| BR-35 | Materials margin | 15% on cost by default, editable per line; applies to stock and one-off items |
| BR-36 | Materials cost basis | Stock and one-off costs are always recorded the same way (including IVA; decided 12 Oct 2026) so client prices stay correct |
| BR-37 | Media visibility | Steve's job photos and videos are visible to the client by default, can be hidden per item, and do not count towards the client's allowance |
| BR-38 | Jobs created by Steve | Start at Proposed and follow the same acceptance rules as client requests; the office can record the client’s agreement made by phone or in person, for any client (A2-28, BR-59) |
| BR-59 | Office-run accounts | Clients the office adds (A4-17) get no emails, reminders or notifications from the app until they are handed over (A4-19); the office tells them about work directly. Their jobs follow the usual rules, except that the office can record their agreement to an estimate (A4-18). |
| BR-39 | Access levels | Owner, Office and Technician, built in from launch; several admins allowed |
| BR-40 | Non-member payment | Pay on completion. A payment link (such as MB WAY or card), or another method such as bank transfer or cash, recorded by Steve when he marks the job paid |
| BR-41 | Job types | Assembly, repair, assessment, electrical, plumbing, tiling, carpentry, other |
| BR-42 | Rate per job type | Assembly, repair, assessment: handyman rate (€30/h members, €35/h non-members). Electrical, plumbing: €60/h non-members, members 10% off. Tiling, carpentry: price on application, always proposed as a quote. Other: price on application, always proposed as a quote |
| BR-43 | Line items | Every job is priced as separate line items, each with its own type and rate or quoted price, never grouped under one heading. The member discount applies per line where eligible; the call-out fee counts once per job |
| BR-44 | Office review | Every job a technician completes is checked by the office before the report and bill go to the client |
| BR-45 | Staff and availability | Each job has one or more assigned technicians. Clients see a slot as available if a technician with the right skills is free. Electrical work is only assigned to suitably qualified staff |
| BR-46 | Jobs and projects | Jobs are smaller work priced by the hour: the proposal's hours are an estimate and the bill uses actual time on site, rounded up to the next quarter hour, with a grace of 5 minutes (set in Admin settings): up to 4 minutes past a quarter hour is not charged, so 1 h 04 min bills as 1 h and 1 h 05 min as 1 h 15 min. Any time recorded bills at least one quarter hour. Projects are larger work priced as a fixed quote: the quoted price stands and any overrun is Solvo's. A proposal can mix both; each line follows its own basis |
| BR-47 | Job extensions | An active job can be extended or shortened on site (A6-12). If an extension moves another client's booking, that client can accept the new time or cancel free of any charge, as the change was Solvo's |

## Section 4: Backend and technical foundations

The technical direction for the developer: what the system is made of, who can do what, and how it connects to the outside world. Technology choices are the developer's to confirm; the decisions below are fixed requirements.

### Architecture and accounts

| ID | Requirement |
| --- | --- |
| B-01 | One backend (database, sign-in, file storage, scheduled tasks) serving the phone app and the browser. |
| B-02 | Hosted in the EU. A managed platform (for example Supabase, which bundles database, sign-in and storage) is preferred over custom servers, to keep running costs and maintenance low. |
| B-03 | Multi-tenant from day one: every record belongs to a business. Only Solvo is live at launch. |
| B-04 | Separate test and live environments; changes are tried in test first. |
| B-05 | Every account (hosting, storage, app stores, domain, email, payments) is registered to Steve or the business, never the developer. The business owns all code and data. |
| B-06 | English only at launch, but all on-screen text is stored separately from the code so other languages can be added later. |

### Data model

The main records, all scoped to a business: business and settings; users and roles; clients; properties; memberships and credit ledger; jobs; line items; materials lines; media (photos, video, voice notes); documents and document versions; notes; payments and receipts; enquiries; waiting list; stock items and stock movements; SOPs; notifications; audit log.

### Users, roles and sign-in

| ID | Requirement |
| --- | --- |
| B-07 | Roles: Client, Technician, Office and Owner (A9-01). Several people can hold each role. Permissions are enforced by the backend, not just hidden in the screens. |
| B-08 | Every job record has an "assigned to" field for one or more technicians, built in from launch even while Steve is the only one. |
| B-09 | Sign-in by email and password, Sign in with Apple, or Sign in with Google. No other social sign-in options. |
| B-10 | Two-step sign-in for Owner and Office accounts. |

### Notifications

App notifications for every event below. Email only where marked, plus essential account emails (verification and password reset).

| Event | Who | Email too |
| --- | --- | --- |
| New request or enquiry | Office | Yes, to Steve |
| Proposal sent, and reminder before its deadline | Client | Yes (proposal only) |
| Proposal accepted, declined or changes requested | Office | No |
| More visits proposed on a booked job (A2-23) or visits moved (A2-24), and reminder before their deadline | Client | Yes (proposal only) |
| More visits approved, declined or changes requested | Office | No |
| Job confirmed | Client | Yes |
| Job assigned | Technician | No |
| Reminder the day before a job | Client, technician | No |
| Job completed by technician | Office | No |
| Report and bill released | Client | Yes (work complete, bill payable, report) |
| Payment received, receipt attached | Client | Yes |
| Emergency (C20 tap or emergency enquiry) | On-call staff, with a distinct alert | Yes, to Steve |
| Late-cancellation charge applied or waived | Client | No |
| Credit about to expire | Client | No |
| Low stock | Office | No |
| New document added by Solvo | Client | No |

| ID | Requirement |
| --- | --- |
| B-24 | The notifications list shows unread notifications first, then today's read ones; read notifications from before today move under a collapsed "Earlier" section at midnight, which opens on a tap. The same for clients and staff. |
| B-25 | Notifications about the same job show as one entry, for example "3 updates on TES04-002", newest first, which opens to show each one. Opening a group marks its notifications read. |
| B-26 | After signing in, Owner and Office land on the admin dashboard (A1) and Technicians on their Today (A1-07), not the client dashboard. The header shows "Signed in as" with the person's name and their role beneath it (Owner, Office or Technician), and staff see the admin menu by default. |
| B-27 | Staff can switch from the header to their own client side (their own house, jobs and membership) and back. |

### Membership billing

| ID | Requirement |
| --- | --- |
| B-11 | Members are charged on the same day each month as they signed up; the first payment is taken at sign-up. |
| B-12 | Credit tops up on the same day as each payment. |
| B-13 | Sign-ups on the 29th to 31st are charged on the last day of shorter months. |
| B-14 | Failed payments are retried by the payment gateway; the client and office are told, and membership benefits pause until payment succeeds. |
| B-15 | Later phase: a monthly list of membership payments to issue recibos verdes from. Not needed for the first build. |

### Scheduled tasks

Run automatically: proposal deadlines and hold release (BR-31 to BR-33), proposal reminders, membership charges and credit top-ups, credit expiry, waived call-out counts reset monthly, draft expiry, media retention and deletion, low-stock alerts, day-before job reminders.

### Integrations

| Service | Use | Notes |
| --- | --- | --- |
| Google and Apple calendars | Two-way sync for staff; subscription feed for clients | X-13, X-14 |
| Payment gateway | Memberships, payment links, MB WAY and cards | Stripe (X-08) |
| Address lookup and maps | Autocomplete, coordinates, service-area check | X-07 |
| Email sending | Job confirmed, receipts, account emails | Low volume |
| Push notifications | All app notifications | Apple and Google services, free |
| Media storage | Photos, video, voice notes | EU, encrypted |

No invoicing integration: receipt PDFs are uploaded (X-09).

### Claude connector (Phase 2)

A connector lets Steve work on the app from Claude: an MCP (Model Context Protocol) server hosted with the backend, which Steve adds once in Claude's settings and signs into with his Owner account.

| ID | Requirement |
| --- | --- |
| B-20 | Read access to clients, properties, wishlists, jobs, media, documents and the calendar built from job records (J-05), within the signed-in user's role (B-07). |
| B-21 | Anything created or changed in the app through the connector (proposals, line items, messages, job changes) is saved as a draft and reaches the client only when Steve approves it in the app. |
| B-22 | Exception: when Steve explicitly asks, Claude uploads a document (for example a quote, floor plan or options report) straight to a named client's Documents, with type, job link and visibility set. Claude confirms the client and file name with Steve before uploading; the client gets an in-app notification. |
| B-23 | Files move both ways: Claude can download a client's files to work on them and upload results as new document versions. Every connector action is written to the audit log as "via Claude" (B-19). The privacy notice states that Solvo uses AI (artificial intelligence) tools to prepare quotes and documents. |

### Offline, media and security

| ID | Requirement |
| --- | --- |
| B-16 | The phone app stores drafts and A6 work locally and syncs when signal returns. If the same job is edited in two places, the office or technician version wins over the client's. |
| B-17 | Media is compressed on the phone before upload, thumbnails are generated, and retention rules are applied automatically (BR-22). |
| B-18 | Data encrypted in storage and in transit; daily backups kept for at least 7 days. |
| B-19 | Audit log of who changed what and when, for jobs, money, settings and deletions. |

### Running costs

Budget: about €100 a month. Estimated at Solvo's size; check prices before committing.

| Item | Rough monthly cost |
| --- | --- |
| Managed backend, live and test (Supabase Pro, with an extra project) | About $35 (roughly €30) |
| Email sending | €0 to €20 |
| Extra media storage beyond what's included | A few euros as video grows |
| Apple developer account (€99 a year) | About €8 |
| Domain | About €1 to €2 |
| Maps and address lookup | Usually within free usage at this volume |
| Estimated total | Roughly €40 to €70, leaving headroom |

Payment gateway fees are charged per transaction and are not included. With Stripe (Oct 2026 prices): a €59 membership costs about €0.76 by SEPA Direct Debit or €1.55 by card (including the 0.7% subscription fee); a €120 job paid by EU card or MB WAY costs €2.05. Fees cannot be passed on to consumers as a card surcharge. Google Play is a one-off fee.

## Cross-cutting requirements

These apply across all sections and shape the architecture, so the developer should plan for them from the start.

| ID | Area | Requirement |
| --- | --- | --- |
| X-01 | GDPR: hosting | Data hosted in the EU, with a data processing agreement for every provider holding it (hosting, storage, email, payments). |
| X-02 | GDPR: notice and consent | Privacy notice explaining what is collected, why and for how long. Consent recorded with date and time. |
| X-03 | GDPR: access | Clients see only their own account, property and job records. Home photos and video are encrypted and access-controlled. |
| X-04 | GDPR: retention | Set retention periods, such as deleting job media a fixed time after a client leaves, and deleting free accounts after 2 years without activity (BR-22). |
| X-05 | GDPR: client rights | Clients can export or delete their data on request. |
| X-06 | GDPR: breaches | A process to report breaches to the CNPD within 72 hours. |
| X-07 | Location | Address autocomplete converts addresses to coordinates; distance from base checked against the radius; pin-drop fallback; out-of-area waiting list. |
| X-08 | Payments | A gateway handling card, SEPA Direct Debit and MB WAY, decided: Stripe, on Steve's registered freelancer account. Memberships recur by SEPA Direct Debit (default) or card; bills can be paid with Pay now by card or MB WAY (C14-10). Memberships recur automatically; MB WAY and card suit one-off non-member jobs; bank transfer stays a manual fallback. |
| X-09 | Invoicing | Invoicing stays outside the app, with no API integration. The app's own document is the invoice the client pays (labour and materials, less credit), shown on the job once the office releases it (Invoiced status, J-08). Each business uses its own system; Solvo issues recibos verdes in ATGO. The receipt PDF is uploaded to the job once payment is received. |
| X-10 | Offline | The phone app captures jobs offline and syncs when signal returns. |
| X-11 | Media | Video compressed and length-capped; uploads run in the background; storage costs monitored. |
| X-12 | Notifications | Push notifications in the app and email for key events (enquiry received, sign-up complete). |
| X-13 | Calendar: business | Two-way sync with Google Calendar and Apple (iCloud) Calendar from launch; Outlook later. Apple works through CalDAV with an app-specific password. Confirmed jobs appear in the calendar, and personal busy time blocks availability. |
| X-14 | Calendar: clients | A per-client calendar subscription that updates itself when jobs are confirmed, moved or cancelled, alongside the invitation emailed when a job is confirmed; both work with Apple, Google and Outlook. |
| X-15 | Payments: how | Payments run on Stripe's hosted pages; the app stores only Stripe's references, never card or bank details. The app learns of payments from Stripe's signed notifications (webhooks) and ignores any it cannot verify. Built and tried with Stripe test keys; switching to live keys is a setting change, done once Steve's Stripe account is verified. Stripe's fees are absorbed, not passed on (see Running costs). |
| X-16 | Media: viewer | Tapping a photo or video anywhere in the app opens it large in a viewer over the page (not full screen) on a dark backdrop, with its caption and tags beneath. Videos play there with normal controls, and full screen stays available. ‹ › arrows, or a swipe on touch screens, step through the other items in the same set; ✕, a tap outside or Esc closes it. The same for clients and staff. |
| X-17 | Media: camera | Wherever photos or video are added there are three buttons: Take photo and Record video open the camera directly, and Choose from gallery picks one or several existing files. |
| X-18 | Terms and conditions | A public terms page (/terms), linked from the footer (C1-06) and the consent ticks (C5-07, C6-06). Each consent stores the date, time and terms version. When the terms change, account holders are emailed at least 30 days before and asked to accept the new version in the app. Draft for review: https://claude.ai/artifact/9mhzqtofBLK51NiLhDXjE7 |
| X-19 | Accepting the terms | Terms acceptance is stored apart from the privacy consent, with the version and date: ticked at sign-up (C5-07), by approving a proposal (C14-18), or by continuing to the membership payment ("By continuing you accept our terms"). Accounts made before terms version 1.0, and every account when the version changes, see a "Please read and accept our terms" notice at the top of their dashboard with an Accept button until they accept. Staff accounts are not asked. |
| X-20 | Search and AI visibility | The site serves /robots.txt, which lets search engines and AI assistants read the public pages (home, About and rates, Services and their details pages, Resources, Enquire, Join, Sign up, Terms, Privacy) and keeps account, staff and API pages out, and /sitemap.xml listing those public pages. Whether AI crawlers are blocked or allowed is also a Cloudflare setting that Steve controls. |
| X-21 | Collapsible cards | Cards that hold reference information fold away, on phones and computers alike: a navy down arrow beside the card heading opens it and an up arrow closes it. The heading stays visible when closed and may carry a count, for example "Visits (4)". Alerts, money owed, proposals waiting for an answer and the next action never fold. Used on Settings (A9; every group starts closed except one just saved), the client Job page (C14: Your request and Messages close once the job is booked; the breakdown, C14-16), Account and settings (C13: Privacy, Password and Delete account start closed), the house profile (each area), the admin Job page (A2: History, Internal notes and Charges start closed), the client record (A4: Visits, Enquiries, Credit and Notes), the Services and Resources edit forms (A12, A13) and the In progress page (A6-16), and each task on a job (C16-07, A6-15), with its status and number of files on the closed heading: on site the first task still to do starts open, in a request the newest task, and on the client and office job pages every task starts closed. |
| X-22 | Date and time format | Every date shown in the app, its emails and its calendars reads DD/MM/YYYY, and every time HH:MM on the 24-hour clock, in Lisbon time. A weekday name may go before the date (for example Tue 15/12/2026, 11:00). Date and time pickers follow the phone or browser's own settings. |
| X-23 | Sign-up bot checks | The sign-up form refuses an attempt that fills a hidden field, is sent within 3 seconds of the form opening, or has a name that is not a name (over 60 characters, a web address, emoji or symbols), with one plain message asking for just a name. Emails greet a person by first name only, and only when it looks like a name; otherwise just "Hello". Verification emails stop for the hour once 40 have been sent in an hour, so a bot cannot use up the day's email allowance. |
| X-24 | Sign-up and email alerts | The Overview (A1) shows a Check this box while 10 or more client accounts have been made in the last hour, or 3 or more emails have failed in the last 24 hours (saying how many failed because the daily sending limit was reached). Each hour the office also gets an urgent notification for each, at most once every 6 hours; a sign-up burst is emailed to the office too. Test accounts are not counted. |
| X-25 | Account set-up for clients made from an enquiry | A client the office makes from an enquiry (A3-06, C6-09) has no password until they set one. Every email to them that links into the app (proposals, reminders, other notifications) carries instead a one-time link, valid for 14 days, to set a password; it then opens the page the email was about, and counts as confirming their email. If they try to sign up or sign in with that email, they are told their details are already held from the enquiry and are emailed the same link (at most one every 10 minutes). The office job page says when the client hasn't set up their account yet. |
| X-26 | Bot protection on public forms | Sign-up (C5-02), the enquiry form (C6) and Forgot password carry Cloudflare Turnstile, invisible unless Cloudflare needs the visitor to tick a box. A failed check refuses a sign-up or a password reset with a plain message; a failed enquiry is kept in Spam for the office (C6-13), so nothing typed is lost. If Cloudflare's check cannot be reached, the form goes through. Each of the three forms takes at most 5 sends an hour from one connection; the connection is stored only in a scrambled form and kept for a day. |
| X-27 | Company clients | A company client (A4-17) has one login, shared by its people; several people can be signed in at once, and what they do shows as the company’s. Proposals, reports and invoices show the company name, with the contact person beneath, and the company’s NIF. Separate logins for each person may come later. |

## Open questions

- [ ] Decided: C4 wording supplied by Steve on 8 Dec 2026 (C4-02 to C4-08).
- [ ] Decided: up to 3 waived call-outs a month, counted per job (BR-04).
- [ ] Decided: non-members pay on completion (BR-40).
- [ ] Should emergency enquiries trigger a louder alert than routine ones (C6-10)?
- [ ] Decided: availability wording on C6 (C6-12).
- [ ] Decided: the waiting list stays as specified (A3-07). No member limit is set; the terms allow one (X-18).
- [ ] Decided: no invoicing API; receipt PDFs uploaded on payment (X-09). Membership receipts are uploaded to Documents within 5 days of each renewal (BR-55).
- [ ] Decided: Stripe, with SEPA Direct Debit and card for memberships and Pay now on bills (X-08).
- [ ] Developer's framework choice and mobile app experience (P-07).
- [ ] "Solvo" trademark check, which affects the app store listing name.

* [ ] Decided: late cancellation rules (BR-25 to BR-30).
* [ ] Decided: unused credit is forfeited when a member cancels (BR-24).
* [ ] Decided: Steve can see clients' to-do lists as a wishlist (A4-07, C12-01).
* [ ] Decided: job types, rates and line items (BR-41 to BR-43).
* [ ] Decided: 3 new-time requests per job, not shown to the client (C14-04).

- [ ] Decided: stock and one-off materials costs are recorded including IVA (BR-36).
- [ ] Decided: A10 statistics as listed for the first release; more in phase 2 (A10-02).
- [ ] Decided: Owner, Office and Technician roles (A9-01, BR-39).

* [ ] Decided: multi-type jobs are named after the first type chosen (J-06).

## Change log

| Date | Version | Change |
| --- | --- | --- |
| 26 Sep 2026 | 0.1 | Document created. Section 1 (Intro & Hook) drafted: C1, C7, C2, C4, C5, C6 with mockups; business rules; cross-cutting requirements. |
| 26 Sep 2026 | 0.2 | Invoicing made provider-agnostic (P-08, X-09): each business connects its own system; ATGO is Solvo's choice, not a requirement. |
| 28 Sep 2026 | 0.3 | Section 2 (Member dashboard and jobs) drafted: C3, C8 to C20 with mockups, job data model and statuses, business rules BR-15 to BR-23; calendar requirements X-13 and X-14 added. |
| 28 Sep 2026 | 0.4 | Client IDs and job names changed to MUR01-003 format (J-02, J-03, BR-19); credit forfeited on cancellation (BR-24); late cancellation rules added (BR-25 to BR-30); mockups updated. |
| 5 Oct 2026 | 0.5 | Section 3 (Admin) drafted: A1 to A11 with mockups and BR-31 to BR-39. Job flow changed to propose-and-accept for every job (Proposed and Declined statuses replace the quote statuses). Client wishlist visible to Steve. |
| 5 Oct 2026 | 0.6.1 | No invoicing API: receipt PDFs uploaded on payment, and the Invoiced status becomes Paid. Non-members pay on completion (BR-40). Call-out waiver limit set (BR-04). Job types set (BR-41); "Larger project" replaced by Assessment. |
| 5 Oct 2026 | 0.6.2 | Rates per job type added (BR-42); tiling and carpentry are price on application; C4 rates updated. |
| 5 Oct 2026 | 0.6.3 | "Other" is price on application. Jobs can carry several types as separate line items (J-06, BR-43); A2 proposal, C14, C15 and A6 billing updated; A2 mockup shows line items. |
| 5 Oct 2026 | 0.7 | Staff structure built in: Owner, Office and Technician roles, job assignment, office review before release (Under review status, BR-44, BR-45). Section 4 (Backend) drafted: architecture, accounts, roles and sign-in, notifications, membership billing, integrations, security, running costs. |
| 12 Oct 2026 | 0.8 | Contradictions resolved with Sam. Statuses: Declined merged into Cancelled with a recorded reason and initiator (J-07); client labels added (Under review = "Work complete, creating report", Completed = "Work complete, awaiting payment"); Paid is final and moves to C9 (C8-01, C9-01). Rebook on every history job (C14-07). Duration set as an estimate in the proposal (C17-03, BR-15); jobs hourly vs projects fixed-price (BR-46); extend or shorten active jobs (A6-12, BR-47). First visit only where Steve judges it needed; type change and assessment proposal (C15-03, A2-12). Week-view scheduling calendar (C17-02). Photo tags before/during/after set by mode, captions, Important flag (C10-03, A6-05, A6-11); same filters in A4-08. Materials recorded including IVA (BR-36). App issues a bill, never an invoice (P-08, J-01, X-09, A9-06). Stripe chosen: SEPA and card memberships, Pay now on bills (X-08, C5-06, C14-10). Emails: new requests and emergencies to Steve; proposal and work complete with bill and report to clients. A9-03 also covers BR-41 to BR-43. Change log 0.6 entries renumbered 0.6.1 to 0.6.3. |
| 16 Oct 2026 | 0.9 | Free accounts for everyone, membership an optional upgrade (BR-48; C1-03, C3-07, C5, C7-02, C13-07, BR-13); enquiry form kept. Member priority in A3 (BR-49, A3-08); no members-only booking window at launch. Emergency service members only at launch (BR-50; C3-05, C6-03, C6-10, C20-01). Storage 2 GB members, 500 MB free accounts, 50 MB per document (BR-21, C10-04); free accounts deleted after 2 years without activity (BR-22, X-04). Documents for clients, jobs and admin: types, client uploads, versions, visibility, Important lock (C10-06 to C10-08, C14-11, A2-14, A4-02, A4-12, A7-05); PDF quotes attach to proposals, approval stays in the app. Claude connector added for Phase 2 (B-20 to B-23). |
| 5 Dec 2026 | 0.10 | Show/Hide button on every password field (C2-06). New passwords typed twice and must match, at sign-up, reset and change password (C2-07). Staff never asked to finish joining (C3-08). Recorded after the fact: live on solvohome.com since 4 Dec 2026. |
| 5 Dec 2026 | 0.11 | Round 1 refinements agreed with Steve. Free accounts work straight away, with a reminder until the email is verified (C5-09). The join panel lists membership benefits before any past jobs (C3-07). Non-members see an urgent-email option while emergency service is members only (C6-11). Requests oldest first within each group (A3-08). Admin keeps the short status names (A3-09). Requested and proposed jobs hold their time in availability (BR-16, C17-02). |
| 6 Dec 2026 | 0.12 | Dashboard refinements from Steve. Why join panel moved below the cards, with a rates table and what membership adds (C3-07). Dashboard order and six-card grid; larger Schedule work button (C3-09). |
| 6 Dec 2026 | 0.13 | Round 2 agreed with Steve. Allowance over the limit keeps files but blocks uploads (BR-21). Document types Quote, Job report, Floor plan, Troubleshooting, Warranty or certificate, Manual, Saved resource, Other (C10-06); PDFs and images open in the app, Word and Excel download, clients delete only their own (C10-07). Printable job report (C14-12). All-clients documents tab moved to Phase 2 (A7-05). Line wording "Fixed price" and "Estimate: … billed on actual time" (A2-13). Tag mode remembered per job, Select mode to retag (A6-05). Staff flag Important, clients caption their own items (A6-11). New Resources library (C21, A12) and Services catalogue (C22, A13, A2-15) with a 5% member discount (BR-51). |
| 6 Dec 2026 | 0.14 | Proposal screen streamlined from Steve's mobile review: proposal first under the request, then messages and documents; one line to start with "Add a line"; subtotal filled from rate × hours, a typed subtotal makes a fixed price; running total with call-out above the send button (A2-16). Optional estimated materials on a proposal, shown to the client (A2-17, C14-02). |
| 6 Dec 2026 | 0.15 | Optional details page for a service, filled from a "Full details" field in Admin → Services (C22-04, A13-02); first used for the plan redraw service. |
| 6 Dec 2026 | 0.16 | Service requests: staff see a note where clients see "Request this service" (C22-05); a request from a service shows the service as its kind of work and in the job name (C22-06); a service can ask the client for files, optionally required, filed in Documents against the job (C22-07, A13-03). |
| 6 Dec 2026 | 0.17 | Free accounts unused for 2 years are deleted: any sign-in or use counts as activity, warning emails 30 and 7 days before with a download link, open jobs and unpaid charges hold the deletion (BR-52, A4-13, X-04). |
| 6 Dec 2026 | 0.18 | Job extensions built: change today's end time or add another visit on site (A6-13); bookings an extension overlaps are moved, with their clients and the office told (A6-14); a moved client accepts the new time or cancels at no charge (C14-13, BR-47). |
| 6 Dec 2026 | 0.19 | Stripe payments specified with Steve: membership sign-up on Stripe's page with SEPA first, starting at once and stopped if the debit fails (C5-10); automatic monthly credit and failed-payment handling (BR-53); cancel at the end of the paid month (C13-08); Manage payment (C13-09); Pay now on charges (C14-14); office view and hand-recorded fallback (A4-14); how payments are wired (X-15). |
| 6 Dec 2026 | 0.20 | Several photos or videos can be picked at once wherever they are uploaded, on the house profile, a job request and on site (C16-02). From Steve's tablet test. |
| 6 Dec 2026 | 0.21 | Round 4 from Steve: a request can list tasks, each with a name, description and its own photos, video and voice notes (C16-07); the proposal starts with one line per task (A2-18); tasks are a checklist on site, done or not done with a reason (A6-15), shown to the client and in the job report (C14-15). Notifications: unread first with read ones under "Earlier" (B-24), grouped by job (B-25), for clients and staff. |
| 7 Dec 2026 | 0.22 | Google Calendar busy time blocks availability, read from its private iCal address every 15 minutes (A5-08); blocked time can span several days, whole days or from a time to a time (A5-09). Full two-way sync (X-13) stays to come. |
| 7 Dec 2026 | 0.23 | Round 5 from Steve. Calendar grid with hours down the left for clients and office, blue free time and grey busy time (C17-02, A5-01); the client gives a guide length when booking (C17-03, C17-05). Photo and video viewer (X-16); Take photo, Record video and Choose from gallery (C16-02, X-17). Staff land on their own side with name and role in the header and a switch to their client side (B-26, B-27); technician Today (A1-07); See as client and record order (A4-15, A4-16). On site: tasks first with media per task (A6-16), total time only, split across lines, optional report and notes for the office (A6-08, A6-17), task buttons stay in place (A6-18), Office view button (A6-19). Estimated credit line (A2-19); Approve / Decline / Request changes (C14-02); statuses renamed Invoiced and Completed (J-08), €0 bills go straight to Completed (BR-54); invoiced job page with total and Pay now first (C14-16); receipts always in Documents (A6-10); optional NIF (C5-11, C13-10). Next step first for office and client (A2-20, C14-17). Today's notifications stay until midnight (B-24); no Add to calendar (C14-03, X-14); red Cancel and Back to dashboard (C14-05). |
| 7 Dec 2026 | 0.24 | The app's bill is now called an invoice, matching the Invoiced status (X-09). Staff can add or split tasks on a job, in the office (A2-21) or on site (A6-20). |
| 7 Dec 2026 | 0.25 | Answers from Steve. Availability wording on C6 (C6-12). Up to 3 new-time requests per job, not shown to the client (C14-04). Membership receipts in Documents within 5 days of renewal (BR-55). Minimum notice to change or cancel stated (BR-56). Terms page and versioned consent (X-18); draft terms written for review. A10 statistics set for the first release, more in phase 2 (A10-02). Contact phone and WhatsApp +351 968 674 043 set. Prices in the spec are examples; the live prices in Admin → Settings win (Section 1 rules, C4-05). Emergency cover hours 6am to midnight (BR-11). Approving a proposal accepts the terms (C14-18). |
| 7 Dec 2026 | 0.26 | Terms version 1.0 published at /terms. Acceptance stored with version and date at sign-up, on approving a proposal and on joining; existing accounts are asked once on their dashboard (X-19). |
| 8 Dec 2026 | 0.27 | Header lockup: wordmark, Ericeira beneath, "Home Services" between brass rules (C1-07). About page wording from Steve: Who we are, Core principles (Reliability, Familiarity, Transparency and communication; root-cause diagnosis folded into Familiarity, Honest scope into Transparency), How it works (C4-02 to C4-04). Membership benefits with potential savings (C4-06). "Work we don't do", now including DGEG sign-offs on electrical work (C4-08, BR-14). Services page intro reworded by Steve (C22-01). Instagram link in the footer (C1-06). robots.txt and sitemap for search engines and AI assistants (X-20). |
| 8 Dec 2026 | 0.28 | Example work list under Who we are (C4-02). "We say so plainly" line dropped from Work we don't do (C4-08). Kitchen and bathroom refits; plastering, concrete, demolition and non-load-bearing walls only within a larger project (C4-08, BR-14). Tenant Turnover Service added to the Services catalogue from €500 (C22). |
| 8 Dec 2026 | 0.29 | Plans named Solvo Free and Solvo Plus (BR-57, BR-48). Join step 3 renamed Solvo Plus, with the About page benefits box and the buttons Continue with Solvo Free / Join Solvo Plus (C5-05); Welcome heading by plan (C5-08). Membership and settings renamed Account and settings (C13); dashboard card Your account, header link Account and settings. Free call-outs with their value (BR-57, C4-06, C13-01); late-change rule out of the benefits box (C4-06). Dashboard Services and Resources cards (C3-09, C3-10). |
| 9 Dec 2026 | 0.30 | Copy rule: the spec names blocks and says what they cover; Steve's wording lives in the app and changes without a spec update, except legal text, names, and prices, limits or promises (Section 1 rules). Enquiry spam check (C6-13); Admin Spam filter, Not spam, Mark as spam, Delete and Delete all spam (A3-10). |
| 9 Dec 2026 | 0.31 | Fixes from the Impeccable design review, agreed with Steve. "Schedule work" names the ask-for-work action throughout and opens a new job straight away unless drafts wait (C3-03, C8-04, C11-01); the last step's button is "Send request" (C17-06). Dashboard: a To pay alert, Next job full width, the other cards as a compact grid, two across on a phone (C3-06, C3-09). The proposal's duration comes from its line hours (A2-16). Response deadline 24 hours before the visit, or set by the office for visits sooner (BR-31, BR-32). Billed time rounded up to the quarter hour (BR-46). Change the time behind a button; Cancel hidden while a proposal waits (C14-04, C14-05). The invoice says IBAN and reference are available on request (C14-16). |
| 9 Dec 2026 | 0.32 | Collapsible cards with a navy arrow for reference information, never for alerts, money owed or the next action (X-21). Settings jump links replaced by its collapsed groups. |
| 9 Dec 2026 | 0.33 | Jobs over several visits, agreed with Steve: a proposal can hold several visits (A2-22); the office can propose more visits on a booked job for the client to approve (A2-23, C14-20); the client's job lists its visits (C14-19). One call-out and one bill at the end (BR-58). Two notification rows added. Documents: staff can add a web link as a document, for example a floor plan's live viewer (C10-09); DXF and DWG drawing files can be uploaded and downloaded (C10-10). |
| 10 Dec 2026 | 0.34 | Moving visits, agreed with Steve: "Move this visit" on a booked visit still to come, with the choice to shift later visits or leave them, a warning (not a block) when the order or the gaps change, and the client's approval (A2-24, C14-20). The client picks which visit to move, and the button is hidden once work has started, when the client sends a message instead (C14-04, C14-19). The notice rule is measured from the visit being moved (BR-58). Notification row extended. |
| 10 Dec 2026 | 0.35 | Office start page, from Steve: renamed Overview; cards for today's and tomorrow's jobs, no enquiries card, open emergencies last (A1-01); today's and tomorrow's schedule with times and addresses (A1-02); the action list holds every task waiting on Steve and nothing that waits on the client or was cancelled (A1-03); no Create job button there (A1-05). New document type How to guide (C10-06). Important documents listed first (C10-08). |
| 10 Dec 2026 | 0.36 | From Steve: the office Jobs page has two cards, Upcoming (soonest next visit first) and Complete (most recently finished first); cancelled jobs behind a link (A2-25). Spam check: "your website" and our own web address no longer count as a sales pitch, so real enquiries that mention them reach the office (C6-13). |
| 11 Dec 2026 | 0.37 | From Steve's first real job: staff can move a photo or video to another task, or delete it (A6-21). |
| 13 Dec 2026 | 0.38 | On site, the report and the notes for the office can be saved as a draft before completing (A6-22). |
| 14 Dec 2026 | 0.39 | Before inviting existing clients: a booking waiting for Steve or the client is blocked for every other client. A request holds the client's guide length; a proposal holds the proposed time, including jobs the office creates (BR-16). |
| 14 Dec 2026 | 0.40 | Dates DD/MM/YYYY and times on the 24-hour clock everywhere (X-22). The office calendar shows requests waiting for a proposal, as its key already said (A5-02, BR-16). |
| 15 Dec 2026 | 0.41 | After a sign-up bot used the verification emails to send adverts: bot checks on sign-up, first-name-only greetings and an hourly cap on verification emails (X-23); office alerts for sign-up bursts and failing emails (X-24). |
| 15 Dec 2026 | 0.42 | Clients made from an enquiry get a one-time link to set a password in their emails, at sign-up and at sign-in, so they can see their proposal; the office sees who hasn't set up yet (X-25). |
| 15 Dec 2026 | 0.43 | Cloudflare Turnstile and an hourly limit per connection on sign-up, enquiries and Forgot password (X-26). |
| 15 Dec 2026 | 0.44 | New landing page: two calls to action in the hero (C1-03); recent-work photos, What we do, Who comes to your house, What it costs and How it works in four steps (C1-04); pinned Create a free account button on phones (C1-08). |
| 15 Dec 2026 | 0.45 | The pinned Create a free account button on phones appears only once the hero's own buttons have scrolled out of view, so the two are never on screen together (C1-08). |
| 16 Dec 2026 | 0.46 | After the landing page critique and a tester's feedback: the free account is the landing page's main offer, with a What you get section, the hero promise as a short list, How it works moved up, Solvo Plus as one line in the prices, and a closing block (C1-03, C1-04); navigation names and a phone Menu for visitors (C1-02); pinned phone button steps aside for the other account buttons (C1-08); link previews (C1-09). Sign-up in two steps, Account and Property, then an optional Solvo Plus page and Payment only if chosen; Welcome becomes a note on the dashboard (C5-01, C5-03, C5-05, C5-08, C5-09). Simpler dashboard: one Your house card, one quiet Solvo Plus card, the credit line under the greeting, no cards that repeat the header (C3-04, C3-07, C3-09; C3-10 retired). Urgent contact by WhatsApp, phone or a copyable email address (C6-11). One Schedule work button on Upcoming work (C8-04). Resources link only once something is published (C21-01). After a second critique: Steve's photo and name in the hero (C1-03); the Solvo Plus potential saving shown as a range set in Admin settings (C4-06). "Tell us what needs doing" renamed "Tell me what needs doing", and "Create a free account" renamed "Create a free Solvo account", each with its explainer beneath it (C1-02, C1-03, C1-04). |
| 16 Dec 2026 | 0.47 | Clients added by the office, agreed with Steve: Add a client for a person or a company (A4-17); office-run accounts get no emails until handover, and the office can mark an estimate as agreed by phone or in person (A4-18, BR-59, BR-38); Hand over sends the account set-up link (A4-19, X-25); company clients share one login and show the company name and NIF on proposals, reports and invoices (X-27). From Steve, built and live 16 Dec: when more visits or a moved visit were already agreed with the client in person or by phone, the office can book them straight away, without the client’s approval; the client is told and sent the calendar invitations (A2-26, C14-20). Links back to the page above are one style, an underlined arrow (no requirement change). |
| 16 Dec 2026 | 0.48 | From Steve: the Solvo Plus benefits box no longer shows a potential saving a month; it lists the credit, the free call-outs and the member prices, each member hourly rate beside the Solvo Free rate (C4-06). The saving range settings are removed. The free account’s Solvo Plus card on the dashboard no longer says what the client would have saved (C3-07). Each task on a job folds under its heading with a navy arrow, to save scrolling on phones (X-21). |
| 17 Dec 2026 | 0.49 | From Steve: 5 minutes’ grace on billed time. Time up to 4 minutes past a quarter hour is not charged; from 5 minutes it rounds up to the next quarter hour as before. Any time recorded bills at least one quarter hour. The grace is a setting (BR-46). At review the office can change, add or remove the lines on the bill, including the job type, so work agreed on site is billed (A2-27). |
| 18 Dec 2026 | 0.50 | From Steve: the office can book a proposal the client agreed by phone or in person for any client, not only office-run accounts. Clients with their own account are told and sent the calendar invitations; the terms are not accepted for them. Where: Section 3, A2 Job: new row A2-28 (Book a proposal agreed with the client: any client; a tick box for clients with their own account, who then get the booking and calendar invitations; office-run accounts are sent nothing). Section 3, A4 Clients: A4-18 still describes this for office-run accounts. Section 3 business rules: BR-38 changed from “for an office-run account the office can record the client’s agreement (BR-59)” to “the office can record the client’s agreement made by phone or in person, for any client (A2-28, BR-59)”. Version 0.49 to 0.50. |
| 19 Dec 2026 | 0.51 | From Steve: a changed client rate carries onto their open jobs, after an invoice went out at the old rate (A4-20). Jobs paid in advance can be booked with no proposal and no emails to the client; the payment comes off the bill at release. Where: Section 3, A2 Job: new row A2-29 (Book a job paid in advance: amount and method entered on a Draft or Requested job, booked with no proposal, no client emails or calendar invitations at any stage, payment taken off the bill at release, no Solvo Plus credit). Section 3, A4 Clients: new row A4-20 (changing a client’s rate override updates the hourly lines still at the old rate on their unreleased, non-emergency jobs; the office is told how many). Version 0.50 to 0.51. |
| 21 Dec 2026 | 0.52 | From Steve, after the first job paid in advance: the amount paid is the job’s price, so the client has nothing more to pay whatever the lines add up to; no call-out line is added; the client sees the work and times, not prices. Where: Section 3, A2 Job: A2-29, the sentence “At release the amount paid comes off the bill: if nothing is left the job is marked Paid with the method recorded at booking; if more is due, the rest is billed as usual; if the client paid more than the bill, the office is told to refund or credit it.” was replaced by “The amount paid is the price of the job: no call-out line is added, the client never has anything more to pay, and at release the job is marked Paid with the method recorded at booking. The lines still record the work and hours for the office; the client sees the work and times without prices, and the amount paid in advance.” Version 0.51 to 0.52. |
| 22 Dec 2026 | 0.53 | From Steve: a job the client has already paid for can be released at review as paid, with no invoice. Where: Section 3, A2 Job: new row A2-30 (Release as already paid: payment method, optional receipt PDF, job marked Paid on release, no invoice or Pay now, no Solvo Plus credit; not on jobs paid in advance). Section 3, A6 In progress: A6-09 adds “or Paid when the client has already paid, A2-30” to what a job becomes on release; A6-10 adds “A job the client paid before release is released as already paid instead (A2-30), and its receipt can be added afterwards in the same way.” The change-log entries for 0.50, 0.51 and 0.52 now list the rows each changed and where. Version 0.52 to 0.53. |
