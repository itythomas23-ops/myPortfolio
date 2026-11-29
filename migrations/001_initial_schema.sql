CREATE TABLE public.admin_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  password_salt text NOT NULL,
  password_hash text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true
);

CREATE TABLE public.admin_sessions (
  token_hash text PRIMARY KEY,
  csrf_token text NOT NULL,
  expires_at bigint NOT NULL
);

CREATE INDEX admin_sessions_expires_at_idx
  ON public.admin_sessions (expires_at);

CREATE TABLE public.site_profile (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL,
  location text NOT NULL,
  headline text NOT NULL,
  summary text NOT NULL,
  profile_image text
);

CREATE TABLE public.site_content (
  section text PRIMARY KEY,
  content_json jsonb NOT NULL
);

ALTER TABLE public.admin_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
