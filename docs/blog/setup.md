# One-time setup for the blog agent (about 20 minutes, all free)

Two read-only keys let the agent see how people search. Neither needs a credit card.

## 1. Google Search Console (main data source)

1. Go to <https://console.cloud.google.com/> and sign in with the Google account that owns Search
   Console. Create a project (top bar → **New project**) named `miraflores-blog`. Don't add billing;
   this API is free.
2. In that project, open **APIs & Services → Library**, search for **Google Search Console API**,
   and click **Enable**.
3. Open **IAM & Admin → Service accounts → Create service account**. Name it `blog-agent`, click
   **Done**, and skip the optional roles.
4. Click the new service account → **Keys → Add key → Create new key → JSON**. A `.json` file
   downloads. Treat it like a password.
5. Copy the service account's email address (it looks like
   `blog-agent@miraflores-blog.iam.gserviceaccount.com`).
6. Go to <https://search.google.com/search-console> → your property → **Settings → Users and
   permissions → Add user**. Paste the email and choose **Restricted** (read-only).
7. Note which kind of property you have. The property picker shows either
   `miraflorescostatropical.com` (a *domain* property) or `https://miraflorescostatropical.com/`
   (a *URL-prefix* property).

## 2. Bing Webmaster Tools (search volumes)

1. Go to <https://www.bing.com/webmasters> and sign in with a Microsoft, Google or Facebook account.
2. Choose **Import from Google Search Console**. This adds and verifies the site in a couple of
   clicks.
3. Click the gear icon (**Settings**) → **API access** → **API Key** → **Generate**, and copy the
   key.

## 3. Where the keys go

Don't paste the keys into the chat. Put them in a file named `.env` at the root of the project.
Git ignores this file, so it's never committed or pushed:

```
GSC_CREDENTIALS=<the whole contents of the downloaded .json file, on one line>
GSC_SITE=sc-domain:miraflorescostatropical.com
BING_API_KEY=<the Bing key>
```

If your Search Console property is the URL-prefix kind, use
`GSC_SITE=https://miraflorescostatropical.com/` instead.

When the scheduled agent is set up (Phase 3), the same three values go into its cloud
environment's settings. Claude will point you to the exact screen.

To check it works: `node --env-file=.env tools/blog/keywords.mjs gsc`
