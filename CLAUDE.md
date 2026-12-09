# Working on Miraflores

## Releasing: Claude ships it, the owner doesn't click anything

The owner doesn't want to accept, merge, pull or publish anything. Every change Claude makes
(website, PMS, Supabase, docs, CI) goes all the way to production on its own:

1. Work on a branch, commit, push, open a PR (the PR is the record of what changed).
2. Wait for CI: retry `gh pr checks <n>` every 20 s until checks are listed (up to 5 min), then
   `gh pr checks <n> --watch`. Never merge while no checks are listed or any check fails; fix
   failures on the branch and wait again.
3. Merge it yourself: `gh pr merge <n> --squash --delete-branch`.
4. Bring the local checkout up to date: `git switch main && git pull --ff-only`.
5. Supabase changes: apply the new migration(s) and deploy changed Edge Functions to the
   `miraflores` project right after merging.
6. Cloudflare deploys `main` automatically (`miraflores` for the website, `miraflores-pms` for the
   PMS). Check the deploy went through and the live page works, then tell the owner in one or two
   lines what is now live. Don't ask "should I merge?" or "want me to publish?".

### Still ask first (only these)

- Anything that deletes or rewrites real data (dropping tables/columns with data, bulk deletes).
- Money or legal things going live: Stripe live mode, payments, VeriFactu, SES submissions.
- Domain, DNS, email or hosting changes (the Hostalia plan holds the domain and email).
- Sending anything to guests or third parties.
- A PR someone else opened, or one explicitly on hold (e.g. #29 Stripe, waiting for Christmas).

If CI can't be made green, or something looks wrong outside the change, leave the PR open, say
why at the top of its description, and tell the owner.

## Supabase: stay on the free plan

The owner must never have to pay Supabase. Every Supabase change (tables, functions, cron jobs,
Edge Functions, Storage, Realtime, and PMS code that queries it) has to fit the free plan with lots
of room to spare. Free-plan limits: 500 MB database, 1 GB file storage, 5 GB egress a month,
500k Edge Function calls a month, 200 Realtime connections at once, 2M Realtime messages a month.
The project is also paused after 7 days without use.

Before merging a Supabase change:

- **No unbounded growth.** Every log, history, queue or audit table gets a retention rule
  (a delete in an existing nightly job, or a new one). Keep only what's needed, for as long as
  the law or the feature needs it.
- **Cheap schedules.** Cron jobs run no more often than they need to, and do the cheap check in SQL
  before calling an Edge Function or the network. No polling from the browser; use Realtime or load on demand.
- **Small queries.** Select only the columns needed, filter and paginate on the server, index the
  columns used in filters and joins, and avoid N+1 query loops in the PMS.
- **Realtime:** one channel per screen, filtered to the rows that screen shows; unsubscribe on unmount.
- **Storage:** compress and resize images before uploading (photos ≤ ~1600 px, WebP/JPEG), delete
  files when their record is deleted, no large files in the database.
- **Clean up:** drop tables, columns, functions, buckets and cron jobs that are no longer used.
- After applying it, run the Supabase performance and security advisors and fix new warnings.
- Check usage now and then: `pg_database_size`, Storage size, and growth of the biggest tables.
  If anything passes ~50% of a free limit, tell the owner and propose a fix before going further.
