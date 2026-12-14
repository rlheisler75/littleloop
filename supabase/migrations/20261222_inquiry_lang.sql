-- Spanish step 3: remember the language a family used on the public page (tour request or
-- application), so the daycare-inquiry confirmation and a later "a spot is open" email
-- (daycare-notify) go out in that language. Only 'en' or 'es'; old rows stay English.
alter table public.facility_inquiries
  add column if not exists lang text not null default 'en';

do $$ begin
  alter table public.facility_inquiries
    add constraint facility_inquiries_lang_check check (lang in ('en', 'es'));
exception when duplicate_object then null; end $$;
