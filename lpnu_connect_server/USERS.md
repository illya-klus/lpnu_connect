# Users, Roles and Demo Accounts

Reference doc for the LPNU Connect backend.

---

## Roles

There are three roles. They live as a `role` column on `users` and are enforced by the `require_role` / `require_admin` / `require_moderator_or_above` FastAPI dependencies in `app/core/security/permissions.py`.

| Role        | Default? | Can do                                                                  |
|-------------|----------|-------------------------------------------------------------------------|
| `student`   | yes      | Post, like, comment, join communities, send DMs, create lab requests.   |
| `moderator` | no       | Everything `student` can, plus hide posts/comments in their community.  |
| `admin`     | no       | Full admin module: ban/unban users, hide any post, manage reports, etc. |

Promote a user with the helper script:

```bash
docker exec -it lpnu_connect_api python scripts/create_admin.py <email>
```

…or directly in psql:

```sql
UPDATE users SET role = 'admin' WHERE email = 'someone@lpnu.network';
```

---

## Auth model

- **Password hashing**: pbkdf2_sha256 via `app/core/security/auth.py` (stdlib only, no bcrypt).
- **Tokens**: HS256 JWT signed with `JWT_SECRET_KEY`. Default lifetime 24 h (`ACCESS_TOKEN_EXPIRE_MINUTES`).
- **Banned users**: `is_banned=true` → login returns 401 with "User account is banned".
- **Password reset**: `POST /auth/password-reset/request` then `POST /auth/password-reset/confirm` with the token from email. Tokens expire after 1 hour.
- **Rate limits**: 5 logins / minute / IP, 3 password-reset requests / minute / IP.

---

## Demo accounts (after running `seed_pg.py`)

All accounts share the same password to make manual testing easy:

```
password: Password1!
```

| Email                                    | Name             | Role     | Notes                          |
|------------------------------------------|------------------|----------|--------------------------------|
| `ivan@lpnu.network`                      | Іван Петренко    | student  | Contact details public.        |
| `oksana@lpnu.network`                    | Оксана Коваль    | student  | Contact details private.       |
| `admin@lpnu.network`                     | Адмін Адміненко  | admin    | Use this to access `/admin/*`. |
| `<firstname-lastname>@student.lpnu.network` | generated names | student | ~120 random Ukrainian names    |

To re-seed (wipes existing rows):

```bash
docker compose -f docker-compose.prod.yml exec api \
  python scripts/seed_pg.py --wipe
```

For dev (host):

```bash
python scripts/seed_pg.py --wipe
```

Override sizes with `--users`, `--communities`, `--posts`, `--lab-requests`, `--calendar`. See `scripts/seed_pg.py --help`.

---

## Admin actions cheat-sheet

All admin endpoints live under `/api/v1/admin` and require an admin token. UI lives at `/admin` in the frontend (visible only to admins).

| Action            | Endpoint                                       |
|-------------------|------------------------------------------------|
| List reports      | `GET  /admin/reports`                          |
| Resolve a report  | `PATCH /admin/reports/{report_id}`             |
| Hide a post       | `POST /admin/posts/{post_id}/hide`             |
| Unhide a post     | `POST /admin/posts/{post_id}/show`             |
| Hide a comment    | `POST /admin/posts/{post_id}/comments/{cid}/hide` |
| Ban a user        | `POST /admin/users/{uid}/ban`                  |
| Unban a user      | `POST /admin/users/{uid}/unban`                |
| Run full seed     | `POST /admin/run-full-seed` (dev only)         |

Every admin action is also written to the `audit_logs` table:

```sql
SELECT created_at, actor_uid, action, target_type, target_id, request_id
FROM audit_logs
ORDER BY created_at DESC
LIMIT 50;
```

---

## Public profile vs own profile

`GET /users/me` and `GET /users/{uid}` return different shapes — the public version omits `email` and only shows `telegram` / `phone` when the user set `show_contacts=true`. The frontend's `/profile` and `/profile/:uid` routes share the same component but render the edit form only for the logged-in user.

---

## Where the data comes from

| Table                | Seeded by `seed_pg.py`? | Touched by app at runtime? |
|----------------------|-------------------------|----------------------------|
| `users`              | ✓                       | register/login/profile     |
| `posts`              | ✓                       | feed/posts module          |
| `post_comments`      | ✓                       | posts module               |
| `post_likes`         | ✓                       | posts module               |
| `communities`        | ✓                       | communities module         |
| `community_members`  | ✓                       | communities module         |
| `lab_requests`       | ✓                       | lab_requests module        |
| `calendar_items`     | ✓                       | calendar module            |
| `chats`              | ✗                       | created on first DM        |
| `chat_messages`      | ✗                       | runtime only               |
| `chat_participants`  | ✗                       | runtime only               |
| `notifications`      | ✗                       | runtime only               |
| `reports`            | ✗                       | runtime only               |
| `audit_logs`         | ✗                       | admin actions only         |
