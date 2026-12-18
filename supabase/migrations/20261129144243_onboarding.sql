-- Records that the post-signup onboard form was finished or skipped.
-- Existing accounts are marked done so only new sign-ups see the form.

alter table public.account_settings
  add column onboarding_completed_at timestamptz;

update public.account_settings
set onboarding_completed_at = now()
where onboarding_completed_at is null;
