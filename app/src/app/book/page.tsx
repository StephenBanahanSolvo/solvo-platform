import { redirect } from "next/navigation";

/** Phase 1's "Book a visit" became the three-step job request (C11, C15-C17). */
export default function BookPage() {
  redirect("/jobs/new");
}
