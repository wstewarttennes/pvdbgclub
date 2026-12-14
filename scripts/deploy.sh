#!/usr/bin/env bash
# Deploy pvdbackgammon.club to the dijondreams EC2 box. No GitHub Actions: run it
# from the laptop, or as goblin's post_merge_command (PVD Backgammon Club project).
#
#   scripts/deploy.sh                    # builds + ships what's committed at HEAD
#   DEPLOY_REF=abc123 scripts/deploy.sh
#
# 1. git archive $REF into a temp dir, npm ci + npm run build there (uncommitted
#    files never ship)
# 2. rsync dist/ to /srv/pvdbgclub/releases/<sha> via EC2 Instance Connect (keyless)
# 3. flip /srv/pvdbgclub/current to it atomically; keep the last 5 releases
# 4. make sure the cert cron is installed (pvdbg-tournament repo's deploy/cert.sh)
#
# The dijondreams nginx-proxy serves /srv/pvdbgclub/current (read-only mount; the
# server block is services/nginx-proxy/pvdbgclub.conf.template in that repo). It
# follows the symlink on every request, so no reload is needed for new files.
# Rollback: DEPLOY_REF=<older sha> scripts/deploy.sh
set -euo pipefail
REGION="${DEPLOY_REGION:-us-east-1}"
NAME_TAG="${DEPLOY_NAME_TAG:-dijondreams-ec2}"
REF="${DEPLOY_REF:-HEAD}"
cd "$(dirname "$0")/.."
SHA="$(git rev-parse --short=12 "$REF")"

T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
echo "### building $SHA"
mkdir "$T/src"
git archive "$REF" | tar -x -C "$T/src"
( cd "$T/src" && npm ci --no-audit --no-fund --loglevel=error && npm run build >/dev/null )
[ -s "$T/src/dist/index.html" ] || { echo "build produced no dist/index.html"; exit 1; }
grep -q "bracket.pvdbackgammon.club" "$T/src/dist/index.html" || { echo "dist/index.html has no bracket link, refusing to ship"; exit 1; }

read -r ID HOST AZ <<<"$(aws ec2 describe-instances --region "$REGION" \
  --filters "Name=tag:Name,Values=$NAME_TAG" "Name=instance-state-name,Values=running" \
  --query 'Reservations[].Instances[].[InstanceId,PublicIpAddress,Placement.AvailabilityZone]' --output text)"
[ -n "${HOST:-}" ] || { echo "can't find the box"; exit 1; }
ssh-keygen -q -t ed25519 -N '' -f "$T/id"
push_key() { aws ec2-instance-connect send-ssh-public-key --region "$REGION" --instance-id "$ID" \
  --availability-zone "$AZ" --instance-os-user ubuntu --ssh-public-key "file://$T/id.pub" >/dev/null; }
SSH_OPTS=(-i "$T/id" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new)

echo "### shipping $SHA to $HOST"
push_key
ssh "${SSH_OPTS[@]}" "ubuntu@$HOST" 'sudo install -d -o ubuntu -g ubuntu /srv/pvdbgclub && install -d /srv/pvdbgclub/releases'
push_key
rsync -az --delete --link-dest=/srv/pvdbgclub/current/ -e "ssh ${SSH_OPTS[*]}" \
  "$T/src/dist/" "ubuntu@$HOST:/srv/pvdbgclub/releases/$SHA/"

push_key
ssh "${SSH_OPTS[@]}" "ubuntu@$HOST" "SHA=$SHA bash -s" <<'REMOTE'
set -euo pipefail
cd /srv/pvdbgclub
[ -s "releases/$SHA/index.html" ] || { echo "release $SHA is incomplete, not switching"; exit 1; }
chmod -R a+rX "releases/$SHA"
ln -sfn "releases/$SHA" current.new && mv -T current.new current
echo "### current -> $(readlink current)"
# keep the 5 newest releases (never the live one)
ls -1t releases | tail -n +6 | while read -r old; do
  [ "releases/$old" = "$(readlink current)" ] || rm -rf -- "releases/$old"
done
# Let's Encrypt for both names (placeholder until DNS points here), every 5 min.
CERT=/srv/pvdbg-tournament/app/deploy/cert.sh
if [ -x "$CERT" ]; then
  line="*/5 * * * * $CERT pvdbgclub pvdbackgammon.club,www.pvdbackgammon.club >> /srv/pvdbgclub/cert.log 2>&1"
  { { crontab -l 2>/dev/null || true; } | { grep -v "cert.sh pvdbgclub " || true; }; echo "$line"; } | crontab -
  "$CERT" pvdbgclub pvdbackgammon.club,www.pvdbackgammon.club || echo "### cert.sh failed (see above); the site files are live anyway"
else
  echo "### WARNING: $CERT missing (deploy wstewarttennes/pvdbg-tournament first); no cert cron installed"
fi
REMOTE

# Through nginx on the box, whatever DNS says yet. Check the content: before the
# nginx-proxy block exists, the box answers this name with dijondreams.com.
title="$(curl -sk -m 15 --resolve "pvdbackgammon.club:443:$HOST" https://pvdbackgammon.club/ | grep -o '<title>[^<]*' | head -1 || true)"
echo "### https://pvdbackgammon.club/ on the box: ${title#<title>}"
case "$title" in
  *"Providence Backgammon Club"*) echo "### deployed $SHA" ;;
  *) echo "### the box is not serving the club site (is the dijondreams nginx-proxy block deployed?)"; exit 1 ;;
esac
