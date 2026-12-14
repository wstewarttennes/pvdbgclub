# Deploying pvdbackgammon.club

The site is static (Vite, `npm run build` -> `dist/`) and is served by the
dijondreams EC2 box's nginx-proxy, next to the tournament app at
bracket.pvdbackgammon.club. No GitHub Pages, no GitHub Actions.

## Deploy

```sh
scripts/deploy.sh                    # builds what's committed at HEAD and ships it
DEPLOY_REF=<older sha> scripts/deploy.sh   # rollback
```

Goblin runs the same script after a merge to `main` (PVD Backgammon Club project,
merge config `post_merge_command`).

It builds in a clean temp checkout, rsyncs `dist/` to
`/srv/pvdbgclub/releases/<sha>` over EC2 Instance Connect (needs the aws CLI and
`ec2-instance-connect:SendSSHPublicKey` on the dijondreams instance), then flips
`/srv/pvdbgclub/current` to it. nginx follows the symlink, so nothing restarts.
The last 5 releases stay on the box.

## Where things live

- nginx server block: dijondreams repo, `services/nginx-proxy/pvdbgclub.conf.template`
  (www redirects to the apex)
- TLS: Let's Encrypt for both names, issued and renewed by
  `/srv/pvdbg-tournament/app/deploy/cert.sh pvdbgclub ...` from cron (every 5 min,
  exits at once while the cert has 30+ days left). Self-signed placeholder until
  DNS points at the box.
- DNS: Namecheap, Advanced DNS for pvdbackgammon.club. `@` A 18.209.3.162,
  `www` CNAME pvdbackgammon.club., `bracket` A 18.209.3.162.
