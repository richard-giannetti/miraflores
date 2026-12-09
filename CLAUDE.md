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
