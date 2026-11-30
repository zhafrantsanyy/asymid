-- let the API embed author names (profiles.id = auth.users.id)
alter table public.posts add constraint posts_author_profile_fkey foreign key (author_id) references public.profiles(id) on delete cascade;
alter table public.submissions add constraint submissions_user_profile_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
