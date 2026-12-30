#!/bin/bash
# Monthly security / health audit. Prints a Markdown report (used by .github/workflows/audit.yml).
# usage: tools/audit.sh            (needs: git, curl, python3 with cryptography; gh for the Actions check)
set -uo pipefail
cd "$(dirname "$0")/.."

# without git (ZIP copy, refused directory) the checks below would find nothing and look green
git ls-files --error-unmatch tools/audit.sh >/dev/null || { echo "audit: git does not work here, run it in a git clone" >&2; exit 1; }

OK='✅'; WARN='⚠️'
row() { echo "| $1 | $2 | $3 |"; }

echo "## Automatic checks"
echo
echo "| | Check | Result |"
echo "|---|---|---|"

# 1. tests
if python3 -I -m unittest discover -s tools >/dev/null 2>&1 && node --test tools/test_app.js >/dev/null 2>&1; then row "$OK" "Unit tests" "pass"
else row "$WARN" "Unit tests" "**fail**: run \`python3 -I -m unittest discover -s tools -v\` and \`node --test tools/test_app.js\`"; fi

# 2. private files must stay git-ignored
tracked=$(git ls-files | grep -E '(^|/)(config\.js|tv\.env|NOTATKI\.md)$|^app/logos/|\.(p12|pem|pwd|key)$|password\.txt$' || true)
if [ -z "$tracked" ]; then row "$OK" "Private files (config.js, tv.env, keys, logos) not in git" "none tracked"
else row "$WARN" "Private files in git" "**tracked:** $(echo $tracked)"; fi

# 3. secrets in tracked files and in history
# access_token in any spelling (accessToken, ACCESS_TOKEN), value quoted or not: 8+ characters, so the made-up 'abc123' in test_make_cert.py is not reported
pat='BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|github_pat_|sk-ant-[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|[Aa][Cc][Cc][Ee][Ss][Ss][_-]?[Tt][Oo][Kk][Ee][Nn]["'\'']? *[:=] *["'\'']?[A-Za-z0-9._~+/=-]{8,}'
# file:line only: this report becomes a GitHub issue, so it must never contain the secret itself
now=$(git grep -nIE "$pat" -- . ':!tools/audit.sh' | cut -d: -f1,2 | awk 'NR<=5 {printf "%s%s", (NR>1 ? " " : ""), $0} END {if (NR>5) printf " and %d more", NR-5}')
part=""
hist=$(git log -p --all -- . ':!tools/audit.sh' | grep -cE "$pat"; exit "${PIPESTATUS[0]}") || part="git log failed"
# a shallow clone lacks old commits, so a removed secret would not be seen
[ "$(git rev-parse --is-shallow-repository)" = "false" ] || part="shallow clone, run \`git fetch --unshallow\`"
if [ -n "$part" ]; then row "$WARN" "Secrets" "**history not fully checked** ($part); files: ${now:-none}; history matches: $hist"
elif [ -z "$now" ] && [ "$hist" = "0" ]; then row "$OK" "Secrets (keys, tokens) in files and history" "none found"
else row "$WARN" "Secrets" "**possible secret:** files: ${now:-none}; history matches: $hist"; fi

# 4. plain-HTTP URLs (traffic that can be read or changed on the way)
# file:line only, like the secrets row: a URL can carry a token
http=$(git grep -noE "http://[^'\" )]+" -- app tools ':!tools/vendor' ':!tools/audit.sh' | grep -vE 'localhost|scripts\.sil\.org|www\.w3\.org|tizen\.org/(ns|privilege|feature)|developer\.samsung\.com/privilege' | cut -d: -f1,2 | sort -u)
if [ -z "$http" ]; then row "$OK" "Plain-HTTP URLs in app/tools" "none"
else row "$WARN" "Plain-HTTP URLs in app/tools" "$(echo $http)"; fi

# 5. radio streams in the example config still answer with audio
dead=""; n=0
for hit in $(grep -noE "https?://[^']+" app/config.example.js); do
  u=${hit#*:}   # hit = line:url; report the line only
  n=$((n+1))
  ct=$(curl -s -L -m 8 -r 0-2047 -o /dev/null -w '%{http_code} %{content_type}' "$u" 2>/dev/null)
  case "$ct" in 2??\ audio/*|2??\ application/ogg*) ;; *) dead="$dead config.example.js:${hit%%:*} ($ct)";; esac
done
if [ -z "$dead" ]; then row "$OK" "Example radio streams ($n)" "all answer with audio"
else row "$WARN" "Example radio streams" "not working:$dead"; fi

# 6. data APIs reachable
api=""
curl -sf -m 10 'https://api.open-meteo.com/v1/forecast?latitude=52.23&longitude=21.01&current=temperature_2m' >/dev/null || api="$api forecast"
curl -sf -m 10 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=52.23&longitude=21.01&current=pm10' >/dev/null || api="$api air-quality"
# GIOS: the app reads these Polish field names; a rename makes it fall back to the model without a word
curl -sf -m 10 'https://api.gios.gov.pl/pjp-api/v1/rest/aqindex/getIndex/400' | grep -q 'Wartość indeksu' || api="$api gios"
if [ -z "$api" ]; then row "$OK" "Open-Meteo and GIOŚ APIs" "reachable, GIOŚ format as expected"
else row "$WARN" "Data APIs" "**down or changed:**$api"; fi

# 7. GitHub Actions: latest major versions and token permissions
if command -v gh >/dev/null; then
  old=""
  for use in $(grep -hoE 'uses: [a-z0-9_.-]+/[a-z0-9_.-]+@v[0-9]+' .github/workflows/*.yml | sed 's/uses: //' | sort -u); do
    repo=${use%@*}; have=${use#*@v}
    latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name 2>/dev/null | grep -oE '^v[0-9]+' | tr -d v)
    [ -n "$latest" ] && [ "$latest" -gt "$have" ] && old="$old $repo@v$have→v$latest"
  done
  if [ -z "$old" ]; then row "$OK" "GitHub Actions versions" "up to date"; else row "$WARN" "GitHub Actions versions" "newer:$old"; fi
fi
noperm=$(for f in .github/workflows/*.yml; do grep -qE '^permissions:' "$f" || echo "$(basename "$f")"; done)
if [ -z "$noperm" ]; then row "$OK" "Workflows set token permissions at the top" "all"
else row "$WARN" "Workflows without top-level \`permissions:\`" "$(echo $noperm) (token may get write access)"; fi

# 8. vendored code changed upstream? (review before updating)
up=$(curl -sf -m 15 https://raw.githubusercontent.com/simbasjungles/free-my-tv/main/tizen/install.py | shasum -a 256 | cut -c1-12)
mine=$(shasum -a 256 tools/vendor/freemytv_install.py | cut -c1-12)
if [ -z "$up" ]; then row "$WARN" "Vendored free-my-tv install.py" "could not fetch upstream"
elif [ "$up" = "$mine" ]; then row "$OK" "Vendored free-my-tv install.py" "same as upstream"
else row "$WARN" "Vendored free-my-tv install.py" "upstream changed: read the diff, update only if it fixes something"; fi

# 9. innerHTML sinks (places where text becomes HTML) - informational
sinks=$(grep -c 'innerHTML' app/index.html)
row "ℹ️" "\`innerHTML\` uses in app/index.html" "$sinks (values from the network must be numbers or checked)"

cat <<'EOF'

## Manual checklist

- [ ] TV: Developer Mode is **off** when nothing is being deployed (Apps → `12345`)
- [ ] TV: firmware is up to date (Settings → Support → Software Update)
- [ ] Mac: Samsung certificate still valid (it lasts one year, renew a few weeks before)
- [ ] Mac: `~/tizen-studio-data/keystore/` is readable only by you (`ls -l`: `-rw-------`)
- [ ] GitHub: no open security alerts (Security tab) and no unknown collaborators or deploy keys
- [ ] Every ⚠️ above: fixed, or written down below why it is fine

## Findings

**OK:**
-

**To improve:**
-
EOF
