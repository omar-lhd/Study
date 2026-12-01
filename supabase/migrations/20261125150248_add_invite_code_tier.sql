ALTER TABLE public.code_batches
  ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'standard'
  CHECK (char_length(tier) <= 60);
