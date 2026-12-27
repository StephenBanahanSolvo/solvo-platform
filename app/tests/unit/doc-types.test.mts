// C10-07: what a document upload may be, checked against its first bytes.
import assert from "node:assert/strict";
import { classifyDocument, opensInApp } from "../../src/lib/doc-types.ts";

const b = (...xs: number[]) => new Uint8Array(xs);
const PDF = b(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31);
const ZIP = b(0x50, 0x4b, 0x03, 0x04);
const OLE = b(0xd0, 0xcf, 0x11, 0xe0, 0xa1);

assert.equal(classifyDocument("application/pdf", "quote.pdf", PDF), "application/pdf");
assert.equal(classifyDocument("", "quote.pdf", PDF), "application/pdf");
assert.equal(classifyDocument("application/pdf", "quote.pdf", ZIP), null, "a PDF must start %PDF-");
assert.equal(classifyDocument("image/jpeg", "plan.jpg", b(0xff, 0xd8)), "image/jpeg");
assert.equal(classifyDocument("image/svg+xml", "x.svg", b(0x3c)), null, "no SVG: it can carry script");
assert.equal(classifyDocument("", "manual.docx", ZIP), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
assert.equal(classifyDocument("", "costs.xlsx", ZIP), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
assert.equal(classifyDocument("", "old.doc", OLE), "application/msword");
assert.equal(classifyDocument("", "old.xls", OLE), "application/vnd.ms-excel");
assert.equal(classifyDocument("", "fake.docx", OLE), null);
assert.equal(classifyDocument("text/html", "page.html", b(0x3c)), null);
assert.equal(classifyDocument("application/zip", "x.zip", ZIP), null);
assert.ok(opensInApp("application/pdf") && opensInApp("image/png") && !opensInApp("application/msword"));
console.log("doc-types: ok");
