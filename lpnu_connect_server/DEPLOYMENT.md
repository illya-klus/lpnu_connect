# LPNU Connect Backend — Production Deployment (AWS EC2)

This guide walks through bringing a fresh EC2 instance from zero to a hardened production deployment with HTTPS, structured logging, transactional email, backups, and automatic restart.

Estimated time: **60–90 minutes** for someone comfortable with Linux.

---

## 0. Prerequisites (do these first — they're outside what code can do)

These items need a real human with credit cards and DNS access:

1. **AWS account** and an **EC2 instance**
   - Recommended: `t3.small` (2 vCPU, 2 GB RAM) for low traffic; `t3.medium` if you also run Postgres on the same box
   - OS: **Ubuntu Server 22.04 LTS**
   - Storage: ≥ 30 GB gp3
   - **Security group**: allow 22 (SSH from your IP), 80, 443. **Do NOT expose 5432 or 8000 publicly.**
   - Elastic IP attached so the address survives reboots
2. **Domain name** pointing at your EC2 Elastic IP (an A record like `api.lpnu.network`)
3. **AWS SES** set up for sending email (next section explains)
4. **GitHub Actions secrets** added to the repo: `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY`, `EC2_APP_DIR`

---

## 1. Provision AWS SES (for verification + password reset emails)

1. Open AWS console → **Simple Email Service** → confirm you're in a region close to your users (`eu-central-1` recommended)
2. **Verify a sender identity**:
   - "Verified identities" → "Create identity" → choose **Domain** (preferred) and follow the DKIM DNS setup, or use **Email address** for quick testing
3. **Move out of the sandbox**:
   - New SES accounts can only send to verified addresses. Submit a "Request production access" form. AWS usually approves within 24 h.
4. **Create SMTP credentials**:
   - SES → "SMTP settings" → "Create SMTP credentials"
   - Save the **SMTP username** and **SMTP password** somewhere safe — you cannot retrieve the password later
   - The SMTP endpoint will be shown, e.g. `email-smtp.eu-central-1.amazonaws.com`

You'll plug these into `.env` as `SMTP_SERVER`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAILS_FROM_EMAIL`.

---

## 2. Initial EC2 setup

SSH to the instance and run:

```bash
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y nginx certbot python3-certbot-nginx curl git ca-certificates gnupg unattended-upgrades

# Auto-apply security patches.
sudo dpkg-reconfigure -plow unattended-upgrades

# Docker engine + compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# Log out & back in so the group takes effect.
```

Clone the repo to its production location:

```bash
sudo mkdir -p /opt/lpnu-connect && sudo chown $USER:$USER /opt/lpnu-connect
git clone git@github.com:<your-org>/lpnu_connect_server.git /opt/lpnu-connect
cd /opt/lpnu-connect
```

---

## 3. Configure environment

```bash
cp .env.example .env
chmod 600 .env   # keep secrets readable only by your user
nano .env
```

Fill in:

| Variable | How to generate / where it comes from |
|---|---|
| `JWT_SECRET_KEY` | `openssl rand -hex 32` |
| `POSTGRES_PASSWORD` | `openssl rand -base64 24` (also paste into `DATABASE_URL`) |
| `ALLOWED_ORIGINS` | Your frontend URL(s), comma-separated |
| `FRONTEND_URL` | The URL the reset/verification emails should link to |
| `SMTP_*` | From AWS SES SMTP credentials (section 1) |
| `EMAILS_FROM_EMAIL` | Must be a verified sender in SES |

---

## 4. Start the stack

```bash
# First boot — builds the image and brings up postgres + api.
sudo docker compose -f docker-compose.prod.yml --env-file .env up -d --build

# Migrations run automatically via the entrypoint script. Confirm:
sudo docker logs lpnu_connect_api --tail 50

# Quick health check (still local, not yet via nginx).
curl http://127.0.0.1:8000/health/live
curl http://127.0.0.1:8000/health/ready
```

If `health/ready` returns `{"db": "ok"}`, the database connection is good.

---

## 5. nginx + HTTPS

Install the supplied reverse-proxy config:

```bash
sudo cp /opt/lpnu-connect/deploy/nginx.conf /etc/nginx/sites-available/lpnu-connect.conf
sudo ln -s /etc/nginx/sites-available/lpnu-connect.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# Issue a Let's Encrypt cert (handles auto-renewal too).
sudo certbot --nginx -d api.lpnu.network --redirect --agree-tos -m you@example.com
```

Verify from outside:

```bash
curl -i https://api.lpnu.network/health/live
```

---

## 6. Auto-restart on reboot

```bash
sudo cp /opt/lpnu-connect/deploy/systemd-lpnu-connect.service /etc/systemd/system/lpnu-connect.service
sudo systemctl daemon-reload
sudo systemctl enable --now lpnu-connect
sudo systemctl status lpnu-connect
```

Now reboots restore the stack automatically.

---

## 7. Nightly DB backups

```bash
sudo crontab -e
# Add:
0 3 * * * /opt/lpnu-connect/scripts/backup-db.sh >> /var/log/lpnu-backup.log 2>&1
```

Backups land in `/opt/lpnu-connect/backups`. To enable off-host S3 storage, set `BACKUP_S3_BUCKET` in `.env` and ensure the EC2 instance role has `s3:PutObject` permission on the target bucket.

To restore:

```bash
gunzip -c backups/lpnu-2026-XX-XXTXX-XX-XXZ.sql.gz | \
  docker exec -i lpnu_connect_postgres psql -U lpnu_connect -d lpnu_connect
```

---

## 8. Updates

The existing `.github/workflows/deploy.yml` does this for you on every push to `main`:

```yaml
ssh → cd /opt/lpnu-connect → git reset --hard origin/main → docker compose up -d --build
```

Required GitHub Action **secrets**:
- `EC2_HOST` — public hostname or IP of the EC2
- `EC2_USER` — usually `ubuntu`
- `EC2_SSH_KEY` — private key matching the one in `authorized_keys` on the box
- `EC2_APP_DIR` — `/opt/lpnu-connect`

Manual deploy from your laptop:

```bash
ssh ubuntu@api.lpnu.network 'cd /opt/lpnu-connect && git pull && docker compose -f docker-compose.prod.yml --env-file .env up -d --build'
```

---

## 9. Operational checklist

| Task | Where |
|---|---|
| Tail app logs | `docker logs -f lpnu_connect_api` |
| Tail DB logs | `docker logs -f lpnu_connect_postgres` |
| Tail nginx | `sudo tail -f /var/log/nginx/lpnu-connect.{access,error}.log` |
| systemd state | `sudo systemctl status lpnu-connect` |
| Run a single migration | `docker exec lpnu_connect_api python -m alembic upgrade head` |
| Open a DB shell | `docker exec -it lpnu_connect_postgres psql -U lpnu_connect -d lpnu_connect` |
| Audit log queries | `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50;` |

---

## 10. Things this does NOT cover (yet)

These are real production concerns that are out of scope for this round of hardening:

- **Multi-AZ database**: For real durability move Postgres to **RDS** in a separate AZ. Adjust `DATABASE_URL` and remove the `postgres` service from compose.
- **Horizontal scaling**: Today the api runs on one EC2 box. To scale: terminate TLS at an ALB, run the api container on Fargate / multiple EC2 instances, move DB to RDS.
- **WAF / DDoS protection**: Put CloudFront or AWS WAF in front of nginx.
- **CI security scanning**: Add Dependabot, Trivy or Grype for image scanning.
- **Secret rotation**: Rotate `JWT_SECRET_KEY` quarterly. Today rotation invalidates every existing session — implement a key-id / overlap period if you need zero-downtime rotation.
- **Centralized log shipping**: CloudWatch Logs agent or Vector → managed Loki/Elastic.
- **PII export & deletion (GDPR Article 17 etc.)**: A dedicated endpoint for users to download / delete their data.

---

## TL;DR runbook

```bash
# One-off setup
ssh ubuntu@HOST
sudo apt-get install -y nginx certbot python3-certbot-nginx
curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER
git clone <repo> /opt/lpnu-connect && cd /opt/lpnu-connect
cp .env.example .env && nano .env    # fill in secrets
sudo docker compose -f docker-compose.prod.yml --env-file .env up -d --build
sudo cp deploy/nginx.conf /etc/nginx/sites-available/lpnu-connect.conf
sudo ln -s /etc/nginx/sites-available/lpnu-connect.conf /etc/nginx/sites-enabled/
sudo certbot --nginx -d api.lpnu.network
sudo cp deploy/systemd-lpnu-connect.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now lpnu-connect
sudo crontab -e   # add the backup line from section 8
```
