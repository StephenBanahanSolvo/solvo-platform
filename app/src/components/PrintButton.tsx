"use client";

/** C14-12: print the page, or save it as a PDF from the browser's print dialog. */
export default function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button className="btn btn-secondary no-print" type="button" onClick={() => window.print()}>
      {label}
    </button>
  );
}
