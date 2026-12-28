# Deployment plan (AWS)

One small EC2 server runs everything in Docker: Caddy (HTTPS) → app (API, WebSockets
and web client) → PostgreSQL. The database has no public port. You start the server
before a game and stop it afterwards.

`compose.prod.yaml` has been tried on a local machine with `DOMAIN=localhost`
(card import, admin insert, login, backup, restore). It has **not** been run on AWS,
with a real domain, or on real phones.

---

## Part A — one-time setup

### 1. Put the code on GitHub

Commit and push everything, including `Dockerfile`, `compose.prod.yaml`, `Caddyfile`,
`.env.example`, `scripts/` and `pnpm-lock.yaml`. If the repository is private, the
server needs a read-only *deploy key* (GitHub → repo → Settings → Deploy keys).

### 2. AWS account

1. Create the account, turn on MFA for the root user, and do daily work as an IAM user.
2. Billing → Budgets: create a small monthly budget with an e-mail alert.
3. Pick one region and stay in it, e.g. `eu-central-1` (Frankfurt).

### 3. S3 bucket (cards and backups)

1. Create a bucket, e.g. `podaj-karte-<something-unique>`.
2. Keep **Block all public access** on and enable **Versioning** (undo for card files).

### 4. IAM role for the server

IAM → Roles → Create role → *AWS service: EC2*. Add this inline policy and name the
role `podaj-karte-server`. No access keys are ever stored on the server.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::BUCKET" },
    { "Effect": "Allow", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::BUCKET/*" },
    { "Effect": "Allow", "Action": "s3:PutObject", "Resource": "arn:aws:s3:::BUCKET/backups/*" }
  ]
}
```

### 5. Launch the server

EC2 → Launch instance:

| Setting | Value |
| --- | --- |
| Image | Ubuntu Server 24.04 LTS (x86) |
| Type | `t3.small` (2 GB RAM; needed to build the app) |
| Disk | 20 GB gp3 |
| Key pair | create one and keep the `.pem` safe |
| IAM instance profile | `podaj-karte-server` |

Security group, inbound:

| Port | Source |
| --- | --- |
| 22 (SSH) | **My IP** only |
| 80 (HTTP) | anywhere (certificate issue and redirect) |
| 443 (HTTPS) | anywhere |

Do **not** open 5432 or 3000.

Then EC2 → Elastic IPs → Allocate → Associate with the instance, so the address
survives stop/start.

Rough cost: the instance about $0.02 per hour while running; disk and public IP
together about $5 per month even when stopped. Check current AWS pricing.

### 6. Domain name

HTTPS needs a name. Either buy one (Route 53 or any registrar) or use a free
subdomain (e.g. DuckDNS). Create an **A record** pointing to the Elastic IP and
check it with `nslookup gra.example.com`.

### 7. Install the software

```sh
ssh -i key.pem ubuntu@ELASTIC_IP

sudo apt-get update && sudo apt-get upgrade -y
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
sudo snap install aws-cli --classic
exit          # log in again so the docker group applies
```

### 8. Configure and start

```sh
ssh -i key.pem ubuntu@ELASTIC_IP
git clone https://github.com/makogra/przekaz_karte.git podaj-karte
cd podaj-karte

cp .env.example .env
openssl rand -hex 24        # use the output as POSTGRES_PASSWORD
nano .env                   # set DOMAIN and POSTGRES_PASSWORD
chmod 600 .env

docker compose -f compose.prod.yaml up -d --build
docker compose -f compose.prod.yaml exec app node apps/server/dist/cli/cards-import.js
curl https://YOUR_DOMAIN/api/health
```

Database tables are created automatically when the app starts. The first HTTPS
certificate can take a minute; see `docker compose -f compose.prod.yaml logs caddy`.

Set `POSTGRES_PASSWORD` before the first start: changing it in `.env` later does not
change it inside an existing database.

---

## Part B — admin passwords (directly in the database)

There is no registration screen. An admin exists only if you insert one, which
requires SSH access to the server.

**1. Make a password hash** (argon2id; the plain password is never stored). `read -rs`
keeps it off the screen and out of shell history. Use a long password, at least 12
characters.

```sh
cd ~/podaj-karte
read -rs PW && export PW
docker compose -f compose.prod.yaml run --rm --no-deps -T -e PW -w /repo/apps/server app \
  node -e "require('argon2').hash(process.env.PW,{type:require('argon2').argon2id}).then(console.log)"
unset PW
```

**2. Open the database**

```sh
docker compose -f compose.prod.yaml exec db psql -U cardgame -d cardgame
```

**3. Insert the admin.** Paste the whole hash (it starts with `$argon2id$`) between
single quotes:

```sql
INSERT INTO admins (username, password_hash) VALUES ('maciek', '$argon2id$...');
```

Other tasks:

```sql
SELECT username, created_at FROM admins;                                  -- list
UPDATE admins SET password_hash = '$argon2id$...' WHERE username = 'maciek';  -- change password
DELETE FROM admin_sessions;                                               -- log every admin out
\q
```

After changing a password, also delete the sessions. An admin who has created games
cannot be deleted; change the password to a random one instead.

**Who can reach the admin panel?** The page `https://YOUR_DOMAIN/#admin` is not
linked from the game, but anyone who knows the address can see the login form. The
password is what protects it (login attempts are rate-limited).

---

## Part C — every game evening

**Before**

1. EC2 → select the instance → **Start**. Wait about a minute; containers start by
   themselves.
2. Open `https://YOUR_DOMAIN/#admin`, log in, create the game. All categories are
   selected by default.
3. Press **Zaproś** and let friends scan the QR code. A link is valid for 10 minutes;
   anyone in the room can make a new one.
4. Press **Zacznij grę**.

**Good to know**

- A refresh or locked phone keeps the player's seat.
- If the server restarts mid-game, the game comes back paused: press **Wznów**.
- If the admin's phone loses its browser data or you switch devices: log in at
  `/#admin` on the new one, then open a fresh invite link from another player and join
  with the **same name and avatar**. Without the admin login that seat cannot be taken.

**After**

```sh
cd ~/podaj-karte
BACKUP_S3=s3://BUCKET/backups sh scripts/backup.sh
```

Then EC2 → **Stop** (not *Terminate*, which deletes the disk and the database).

---

## Part D — managing many cards (S3 → database)

### The rules

- One JSON file per category. The file name is the category name shown in the game
  (`Znajomi.json` → „Znajomi”). A new file needs no code change.
- Format:

  ```json
  [
    { "id": "znajomi-001", "text": "Kto z nas ...?" },
    { "id": "znajomi-002", "text": "Kto z nas ...?" }
  ]
  ```

- `id` is the card's permanent identity and must be unique across **all** files. It
  carries the "who has seen this card" history. Never reuse or renumber ids.
- S3 (or your folder) always holds the **complete set**. Anything missing from it is
  switched off on import.

| You want to | Do this | Result after import |
| --- | --- | --- |
| Add a card | new object with a new `id` | added |
| Fix a text | change `text`, keep `id` | updated, history kept |
| Delete a card | remove the object | switched off (history kept) |
| Restore it | put it back with the same `id` | active again |
| Move to another category | move the object to the other file | moved, history kept |
| Add a category | add a `.json` file | new category |
| Remove a category | delete the file | switched off |
| Rename a category | rename the file | new name; cards move, history kept |

The import checks every file first. Invalid JSON, empty text, an extra field, a
duplicate id or an empty folder stops it with **nothing changed**.

### One-time switch to S3

Keep your master copy on your computer (for example the files now in `apps/cards/`),
then upload it:

```sh
aws s3 sync ./apps/cards s3://BUCKET/cards --delete --exclude '*' --include '*.json'
```

(This needs the AWS CLI configured on your computer. The S3 web console upload works too.)

On the server:

```sh
cd ~/podaj-karte
mkdir cards-live
sed -i 's|^CARDS_DIR=.*|CARDS_DIR=./cards-live|' .env
```

From now on S3 is the only source; editing `apps/cards` in git no longer affects the
server.

### Every time you change cards

1. Edit the files and check the syntax: `python3 -m json.tool Znajomi.json > /dev/null`
2. Upload with the `aws s3 sync` command above (run from your master folder).
3. On the server, between games:

```sh
cd ~/podaj-karte
sh scripts/backup.sh
aws s3 sync s3://BUCKET/cards ./cards-live --delete --exclude '*' --include '*.json'
docker compose -f compose.prod.yaml up -d
docker compose -f compose.prod.yaml exec app node apps/server/dist/cli/cards-import.js
```

Read the summary line (saved and deactivated counts, in Polish). If far more cards
were deactivated than you expected, a file is missing: fix S3 and run it again.

Do not edit cards with SQL; the next import would overwrite it.

---

## Part E — updates, restore, problems

**Deploy a new version**

```sh
cd ~/podaj-karte
sh scripts/backup.sh
git pull
docker compose -f compose.prod.yaml up -d --build
docker image prune -f
```

**Restore a backup** (replaces current data)

```sh
aws s3 cp s3://BUCKET/backups/FILE.dump backups/     # if it is not on the server
sh scripts/restore.sh backups/FILE.dump
```

**Problems**

| Symptom | Check |
| --- | --- |
| Site does not load | instance running? DNS points to the Elastic IP? ports 80/443 open? |
| Certificate error | `docker compose -f compose.prod.yaml logs caddy` |
| App error | `docker compose -f compose.prod.yaml logs --tail 100 app` |
| Container state | `docker compose -f compose.prod.yaml ps` |

Never run `docker compose ... down -v`: `-v` deletes the database.

---

## Part F — before the first real evening

- [ ] Real iPhone and Android phone on mobile data: join by QR, pass, skip vote,
      lock the screen, switch apps, lose signal.
- [ ] Make one backup, download it from S3 and restore it once.
- [ ] Write enough cards: there are only 9 now, so a game runs out almost at once.
