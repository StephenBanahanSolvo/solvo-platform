/**
 * Copy for C4 "About and rates", kept apart from the page (B-06: on-screen
 * text stored separately from code). Wording is Steve's (8 Dec 2026, C4-02 to
 * C4-06). No prices here: every figure is read from settings by the page.
 */
export const ABOUT = {
  tagline: "Home maintenance, engineered.",
  whoWeAre: [
    "Solvo lets you book home maintenance and improvement services in one place, while keeping an up-to-date profile of your home on the same platform.",
    "You book a service, we arrive and complete the work, and you receive a detailed breakdown of what was done and why. We provide reliable, high-quality services and keep you informed about what we are doing and why.",
  ],
  exampleWork: [
    "Plumbing repairs",
    "Electrical repairs",
    "Tiling, inside and out",
    "Kitchen and bathroom refits",
    "Bespoke carpentry",
    "Furniture repairs",
    "Furniture installation and assembly",
    "Water heating system installation",
    "Investigation and diagnostics",
    "Renovation project management",
  ],
  values: [
    { title: "Reliability", lead: "You book a service, we arrive on time.", body: "We are building Solvo on quality first in everything we do, and that starts with showing up on time with all the materials we need to complete the job." },
    { title: "Familiarity", lead: "We get to know your house, how it works and why things fail, and share all of that knowledge with you.", body: "We use engineering principles: we find the root cause of an issue and fix it at source, not just the symptom, documenting as we go to help you understand your home." },
    { title: "Transparency and communication", lead: "Clear objectives, communication, quotations and records, all at your fingertips when you need them.", body: "The way work is requested and scheduled gives you and the Solvo team full visibility from end to end. No more misunderstandings about scope, location, price or timing. If the job is not for us, we'll tell you and recommend someone else if we can." },
  ],
  steps: [
    { title: "Join", body: "Create a free Solvo account or join Solvo Plus (see the benefits below). Set up your house profile in a few minutes." },
    { title: "Schedule a job", body: "Use our simple booking system to pick a time that suits you, and describe the work with photos, videos and voice notes. We send you a proposal with an estimate; once you accept it, the job is scheduled." },
    { title: "Work is carried out", body: "We show up, complete the work, document everything and write a report of what was done, then send the invoice so you can pay. All through our platform." },
  ],
};

/** BR-14: work taken on only within a larger project. Fixed wording, not a setting (Steve, 8 Dec 2026). */
export const PROJECT_ONLY_WORK = "Plastering, concrete, demolition, and knocking down or building walls (not load-bearing) only as part of a larger project such as a kitchen or bathroom refit, not as jobs on their own";
