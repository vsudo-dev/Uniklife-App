-- 0265_business_name_word_case.sql
--
-- Follow-up to 0264's name tidy. That pass left mixed-case names alone, which
-- kept "sree Gowthami townships pvt lmt" and "Virtue lifecare marketing pvt
-- Ltd" as typed. For BUSINESS names a word written entirely in lower case is
-- never intentional, so each such word (2+ letters) gets a capital first
-- letter. Words that already contain a capital ("iPhone", "McDonald", "LLP")
-- are untouched.

begin;

create or replace function public.tidy_business_name_words(p text)
returns text
language plpgsql
immutable
as $$
declare
  parts text[];
  out   text[] := '{}';
  w     text;
begin
  if p is null or btrim(p) = '' then return p; end if;
  parts := regexp_split_to_array(regexp_replace(btrim(p), '\s+', ' ', 'g'), ' ');
  foreach w in array parts loop
    if w ~ '^[a-z][a-z.&''-]+$' then
      w := upper(left(w, 1)) || substr(w, 2);
    end if;
    out := out || w;
  end loop;
  return array_to_string(out, ' ');
end;
$$;

update public.businesses
   set name = public.tidy_business_name_words(name)
 where deleted_at is null
   and name is distinct from public.tidy_business_name_words(name);

commit;
