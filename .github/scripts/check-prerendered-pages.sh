#!/usr/bin/env bash
#
# The public pages must reach a client that runs no JavaScript with their content in the HTML.
#
# A payment provider's automated domain review (Paddle's) read slapstat.com that way and found only the page title, three
# times, and called the site "under construction". The pages are prerendered at build time for
# exactly that reader (src/app/app.routes.server.ts). A prerender that quietly produces an empty
# page, or a route that falls back to client rendering, breaks nothing a browser would notice, so
# this reads the built files the way that reader does.
#
# Run after `npm run build`. /premium's content (React's, prerendered) is not checked here: CI builds
# without PREMIUM_BASE_PRICE_USD, so the page has no price to quote, and as a noindex page it carries
# no canonical and the home page's title; the Dockerfile checks it, price and all, in every image
# build. The form check below reads it with every other page.
#
# Each page is read from the build of the app that serves it (route-owners.json): Angular's
# prerender (src/app/app.routes.server.ts), or React's (react-router.config.ts).
set -euo pipefail

angular=dist/fantasy-web/browser
react=dist/react/client

# build|path|text that only that page's own content contains
checks=(
  "${angular}|index.html|Prepare for the upcoming"
  "${react}|terms/index.html|Charges we always refund"
  "${react}|privacy/index.html|Privacy policy"
  "${react}|register/index.html|Already have an account?"
)

home_title=$(sed -n 's:.*<title>\([^<]*\)</title>.*:\1:p' src/index.html | head -n 1)

failed=0
for check in "${checks[@]}"; do
  out="${check%%|*}"
  check="${check#*|}"
  file="${out}/${check%%|*}"
  text="${check#*|}"
  if [ ! -f "$file" ]; then
    echo "::error::${file} was not prerendered."
    failed=1
    continue
  fi
  # What a reader that runs no scripts sees: tags, scripts, styles and noscript fallbacks removed.
  visible=$(sed -e 's/<script[^>]*>[^<]*<\/script>//g' -e 's/<[^>]*>/ /g' "$file" | tr -s ' \n' ' ')
  if ! grep -qF -- "$text" <<< "$visible"; then
    echo "::error::${file} does not contain \"${text}\" outside its markup; the prerender rendered no content."
    failed=1
  fi
  # Each page credits itself, not the home page: Google folded /login into the home page when its
  # HTML carried only the home page's head. crawl-tags.ts (Angular) and crawlMeta (React) write these.
  page="/${check%%|*}"
  page="${page%index.html}"
  page="${page%/}"
  # Angular writes the tag as <link ...>, React as <link .../>: the same tag to any HTML parser.
  canonical="<link rel=\"canonical\" href=\"https://slapstat.com${page:-/}\""
  if ! grep -qF -e "${canonical}>" -e "${canonical}/>" "$file"; then
    echo "::error::${file} has no canonical link to https://slapstat.com${page:-/}."
    failed=1
  fi
  if [ -n "$page" ] && grep -qF -- "<title>${home_title}</title>" "$file"; then
    echo "::error::${file} carries the home page's title; give its route a title of its own."
    failed=1
  fi
done

# A form in a served page can be sent before the page's scripts run, and the browser's own send is
# a GET with every named field in the address: the prerendered /register put the password there.
# A form here is sent by its script alone, so it carries method="dialog", which outside a <dialog>
# sends nothing (auth-form.tsx).
while IFS= read -r file; do
  while IFS= read -r form; do
    if ! grep -qiE '[[:space:]]method="dialog"' <<< "$form"; then
      echo "::error::${file} has a form the browser would send itself before the scripts run: ${form} Give it method=\"dialog\"."
      failed=1
    fi
  done < <(grep -oiE '<form([[:space:]][^>]*)?>' "$file" || true)
done < <(find "$angular" "$react" -name '*.html')

if [ ! -f "${angular}/index.csr.html" ]; then
  echo "::error::${angular}/index.csr.html is missing; nginx serves it for every client-rendered route."
  failed=1
fi

if [ ! -f "${react}/index.html" ]; then
  echo "::error::${react}/index.html is missing; nginx serves it for every React route not prerendered."
  failed=1
fi

if [ "$failed" -ne 0 ]; then
  exit 1
fi
echo "The public pages are prerendered with their content, no form in them sends itself, and both client-rendered shells exist."
