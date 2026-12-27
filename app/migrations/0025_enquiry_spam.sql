-- C6-13, A3-10: an enquiry the spam check caught. NULL means not spam; the
-- text says why it was caught, and the office can clear it ("Not spam").
ALTER TABLE enquiries ADD COLUMN spam_reason TEXT;
