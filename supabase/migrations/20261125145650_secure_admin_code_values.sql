CREATE TABLE IF NOT EXISTS public.code_admin_values (
  code_id uuid PRIMARY KEY REFERENCES public.invite_codes(id) ON DELETE CASCADE,
  code_value text NOT NULL CHECK (char_length(code_value) BETWEEN 4 AND 64),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.code_admin_values ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.code_admin_values FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.code_admin_values TO service_role;
COMMENT ON TABLE public.code_admin_values IS 'Private administrator-only original invite code values. Access exclusively through the server-authorized invite-code-admin Edge Function.';
