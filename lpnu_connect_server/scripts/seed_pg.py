#!/usr/bin/env python3
"""Seed Postgres with realistic-looking demo data for LPNU Connect.

Usage:
  python scripts/seed_pg.py --wipe \\
    --users 120 --communities 24 --posts 500 --comments-max 6 --likes-max 25 \\
    --lab-requests 40 --calendar 80

Notes:
  - Requires DATABASE_URL in env/.env.
  - All seeded accounts share the password `Password1!` so you can sign in quickly.
  - Three named users (Іван, Оксана, Admin) are stable across runs.
"""

from __future__ import annotations

import argparse
import os
import random
import re
import sys
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import asyncpg
from dotenv import load_dotenv

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.security.auth import hash_password


FACULTIES = ["ІКТА", "ІЕ", "ІКНІ", "АТФ", "ФВ"]
DEPTS = {
    "ІКТА": ["Кафедра КН", "Кафедра ПЗ", "Кафедра АСУ"],
    "ІЕ": ["Кафедра Економіки", "Кафедра Менеджменту"],
    "ІКНІ": ["Кафедра САПР", "Кафедра СІ"],
    "АТФ": ["Кафедра ЕАПУ", "Кафедра РЕПС"],
    "ФВ": ["Кафедра Фізвиховання"],
}
GROUPS_BY_FACULTY = {
    "ІКТА": ["КН-11", "КН-12", "КН-21", "КН-22", "КН-31", "КН-32", "ПЗ-21", "ПЗ-32"],
    "ІЕ": ["ЕП-21", "ЕП-31", "МЕ-22", "МЕ-32"],
    "ІКНІ": ["САПР-21", "САПР-31", "СІ-22", "СІ-32"],
    "АТФ": ["ЕАПУ-21", "ЕАПУ-31", "РЕП-22"],
    "ФВ": ["ФВ-21", "ФВ-31"],
}
TOPICS = [
    "алгоритми", "дискретна", "матаналіз", "ООП", "мережі", "бази-даних",
    "ОС", "практика", "стипендія", "гуртожиток", "ICPC", "React", "Python",
    "англійська", "хакатон", "стажування", "перездача", "лабораторні",
]
FIRST_NAMES_M = [
    "Андрій", "Богдан", "Володимир", "Дмитро", "Іван", "Максим", "Назар",
    "Олег", "Ростислав", "Тарас", "Юрій", "Ярослав", "Святослав", "Михайло",
]
FIRST_NAMES_F = [
    "Анна", "Вікторія", "Дарина", "Іванна", "Катерина", "Марія", "Наталія",
    "Олена", "Оксана", "Софія", "Юлія", "Ярина", "Христина", "Ірина",
]
LAST_NAMES_M = [
    "Шевченко", "Коваль", "Мельник", "Бондар", "Ткаченко", "Іваненко",
    "Гончар", "Кравченко", "Поліщук", "Лисенко", "Гриценко", "Савчук",
]
LAST_NAMES_F = [n + "а" if not n.endswith("ук") and not n.endswith("ко") else n for n in LAST_NAMES_M]


def post_text(rng: random.Random) -> str:
    templates = [
        "Хто йде на лекцію з {topic} о 11:30? Аудиторія 422 чи 423?",
        "Здав/-ла лабу з {topic}! 🎉",
        "Шукаю конспект з {topic} за останню пару — можете поділитись?",
        "Хто планує здавати перездачу з {topic}? Збираємось разом готуватись.",
        "Питання по {topic}: хтось вже зробив завдання 3? Не доходить з прикладом.",
        "Пара з {topic} перенесена на завтра, передайте всім.",
        "Чи будуть консультації перед іспитом з {topic}? Хто чув?",
        "Куплю/обміняю книгу з {topic}. Можна старе видання.",
        "Хто хоче в команду на ICPC? Базово знаємо C++, шукаємо ще одного.",
        "Студентська рада оголошує: вакансії на стажування у партнерських компаніях.",
        "Хто бере участь у хакатоні LPNU.dev? Реєстрація до п'ятниці.",
        "Стипендія прийшла 🙏",
    ]
    return rng.choice(templates).format(topic=rng.choice(TOPICS))


def comment_text(rng: random.Random) -> str:
    return rng.choice([
        "Дякую!", "+1", "Я теж шукаю", "Можеш скинути в особисті?",
        "У 423-ій аудиторії", "Згода!", "Гарне питання",
        "Я ходив минулого тижня — все ок", "Будемо разом 👍",
        "Дай знати як буде", "Поясни детальніше будь ласка",
    ])


COMMUNITY_TEMPLATES = [
    ("ІКТА · Студрада", "faculty", "Студентська рада ІКТА — оголошення, події, ініціативи."),
    ("ІКНІ · Студрада", "faculty", "Студентська рада ІКНІ."),
    ("Гуртожиток №5", "dorm", "Чат для мешканців гуртожитку №5."),
    ("Гуртожиток №7", "dorm", "Новини та оголошення гуртожитку №7."),
    ("LPNU.dev клуб", "club", "Клуб програмування — мітапи, хакатони, доповіді."),
    ("Шахи LPNU", "club", "Шаховий клуб університету."),
    ("Англійська разом", "club", "Розмовний клуб для практики англійської."),
    ("ICPC LPNU", "club", "Підготовка до олімпіад зі спортивного програмування."),
    ("Робототехніка", "club", "Робототехнічна спільнота."),
    ("LPNU Open Source", "club", "Контриб'ютимо у open source проєкти разом."),
    ("Дизайн та UX", "club", "Спільнота для дизайнерів і UX-ентузіастів."),
    ("Київстар Career", "custom", "Стажування і вакансії в Київстар для студентів."),
    ("EPAM Career", "custom", "Програми для студентів LPNU від EPAM."),
    ("Курс 2025: вступники", "custom", "Спільнота абітурієнтів і першокурсників."),
    ("КН-21 (потік)", "course", "Чат потоку КН-21."),
    ("КН-31 (потік)", "course", "Чат потоку КН-31."),
    ("ПЗ-22 (потік)", "course", "Чат потоку ПЗ-22."),
    ("Біг та активний відпочинок", "club", "Раз на тиждень бігаємо у Стрийському парку."),
    ("Музика і концерти", "club", "Афіша, спільні походи."),
    ("Психологічна підтримка", "club", "Безпечний простір. Адмінять волонтери."),
]


LAB_SUBJECTS = ["ОС", "БД", "Мережі", "Матаналіз", "ООП", "Дискретна", "Алгоритми"]
LAB_TITLES_BY_SUBJECT = {
    "ОС": [
        "Шукаю напарника на ЛР3 з ОС (планувальник процесів)",
        "ОС: лаба по сигналах — є хтось хто вже здав?",
        "Партнер на курсову з ОС (тема — файлова система)",
    ],
    "БД": [
        "БД: нормалізація — потрібен напарник",
        "PostgreSQL практика — шукаю партнера у пару",
        "ЛР5 з БД — тригери та функції",
    ],
    "Мережі": [
        "Cisco Packet Tracer — шукаю напарника на курсову",
        "Лаба по TCP/IP — є хто здав?",
        "Wireshark практика разом",
    ],
    "Матаналіз": [
        "Готуюсь до перездачі з матаналізу — об'єднаємось?",
        "Розв'язування задач з матану — шукаю пару",
    ],
    "ООП": [
        "Java OOP курсова — потрібен напарник",
        "C++ STL практика — є хто хоче разом?",
    ],
    "Дискретна": [
        "Графи: ЛР з дискретної — потрібен партнер",
    ],
    "Алгоритми": [
        "Динамічне програмування — підготовка до ICPC, шукаю пару",
        "Алгоритми: курсова на тему сортувань",
    ],
}
LAB_BODIES = [
    "Доступний пн/ср/пт після 14:00. Можемо зустрітись в бібліотеці або онлайн.",
    "Базово знаю Python, можу взяти на себе кодову частину. Звертайся в Telegram.",
    "Бажано до кінця тижня — встигнути здати викладачу. Маю напрацювання.",
    "Можу пояснити теорію — потрібен партнер для реалізації.",
    "Шукаю того, хто може приділити 4-5 годин на тиждень.",
]
TECH_BY_SUBJECT = {
    "ОС": ["linux", "c", "bash"],
    "БД": ["postgres", "sql", "python"],
    "Мережі": ["cisco", "wireshark"],
    "Матаналіз": ["theory"],
    "ООП": ["java", "c++", "python"],
    "Дискретна": ["python"],
    "Алгоритми": ["c++", "python"],
}


CALENDAR_TEMPLATES_EVENT = [
    ("Лекція — {topic}", "Аудиторія {room}, корпус {bldg}."),
    ("Семінар: {topic}", "Підготувати задачі 1-5."),
    ("Захист курсової з {topic}", "Підготуйте презентацію."),
    ("Студрада: збори", "Обговорення подій місяця."),
    ("ICPC тренування", "Стандартний раунд на 5 годин."),
    ("Хакатон LPNU.dev", "Реєстрація триває."),
]
CALENDAR_TEMPLATES_DEADLINE = [
    ("Здати ЛР з {topic}", "Не забути коментарі в коді."),
    ("Дедлайн курсової: {topic}", "Перевірити форматування."),
    ("Контрольна з {topic}", "Повторити теми 4-7."),
    ("Реєстрація на іспити", "Через електронний кабінет."),
]
ROOMS = ["205", "318", "422", "423", "509", "612"]
BLDGS = ["I", "II", "IV", "V"]


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _db_url_for_asyncpg(sqlalchemy_url: str) -> str:
    return re.sub(r"^postgresql\+asyncpg://", "postgresql://", sqlalchemy_url)


def pick_name(rng: random.Random) -> tuple[str, str]:
    """Return (full_name, slug) where slug is used for a deterministic-ish email."""
    if rng.random() < 0.5:
        first = rng.choice(FIRST_NAMES_M)
        last = rng.choice(LAST_NAMES_M)
    else:
        first = rng.choice(FIRST_NAMES_F)
        last = rng.choice(LAST_NAMES_F)
    full = f"{first} {last}"
    # transliterate a basic slug for the email
    translit = {
        "А": "a", "Б": "b", "В": "v", "Г": "h", "Ґ": "g", "Д": "d", "Е": "e",
        "Є": "ye", "Ж": "zh", "З": "z", "И": "y", "І": "i", "Ї": "yi", "Й": "y",
        "К": "k", "Л": "l", "М": "m", "Н": "n", "О": "o", "П": "p", "Р": "r",
        "С": "s", "Т": "t", "У": "u", "Ф": "f", "Х": "kh", "Ц": "ts", "Ч": "ch",
        "Ш": "sh", "Щ": "shch", "Ь": "", "Ю": "yu", "Я": "ya",
    }
    slug_chars = []
    for ch in (first + last):
        slug_chars.append(translit.get(ch, translit.get(ch.upper(), ch)))
    slug = "".join(slug_chars).lower()
    return full, slug


async def wipe(conn: asyncpg.Connection) -> None:
    # FK order matters.
    await conn.execute("TRUNCATE TABLE post_likes RESTART IDENTITY CASCADE;")
    await conn.execute("TRUNCATE TABLE post_comments RESTART IDENTITY CASCADE;")
    await conn.execute("TRUNCATE TABLE posts RESTART IDENTITY CASCADE;")
    await conn.execute("TRUNCATE TABLE community_members RESTART IDENTITY CASCADE;")
    await conn.execute("TRUNCATE TABLE communities RESTART IDENTITY CASCADE;")
    await conn.execute("TRUNCATE TABLE lab_requests RESTART IDENTITY CASCADE;")
    await conn.execute("TRUNCATE TABLE calendar_items RESTART IDENTITY CASCADE;")
    # chat tables may not exist on older DBs; ignore failures
    for tbl in ("chat_messages", "chat_participants", "chats", "notifications", "reports", "audit_logs"):
        try:
            await conn.execute(f"TRUNCATE TABLE {tbl} RESTART IDENTITY CASCADE;")
        except Exception:
            pass
    await conn.execute("TRUNCATE TABLE users RESTART IDENTITY CASCADE;")


async def main() -> int:
    load_dotenv()

    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--wipe", action="store_true")
    p.add_argument("--users", type=int, default=120)
    p.add_argument("--communities", type=int, default=24)
    p.add_argument("--members-max", type=int, default=40)
    p.add_argument("--posts", type=int, default=500)
    p.add_argument("--comments-max", type=int, default=6)
    p.add_argument("--likes-max", type=int, default=25)
    p.add_argument("--lab-requests", type=int, default=40)
    p.add_argument("--calendar", type=int, default=80)
    args = p.parse_args()

    sqlalchemy_url = os.environ.get("DATABASE_URL")
    if not sqlalchemy_url:
        raise SystemExit("DATABASE_URL is required (see .env.example)")
    db_url = _db_url_for_asyncpg(sqlalchemy_url)

    rng = random.Random(args.seed)
    now = _utc_now()
    default_password_hash = hash_password("Password1!")

    conn = await asyncpg.connect(db_url)
    try:
        if args.wipe:
            await wipe(conn)

        # ── Three named anchors so we can always log in by hand ────────────
        base_users = [
            (
                "seed_user_1", "ivan@lpnu.network", default_password_hash,
                "Іван Петренко", "ІКТА", "Кафедра КН", 2, "КН-21",
                "Люблю Python і каву ☕", ["python", "ai", "gaming"],
                None, "student", False, True, "@ivan_lpnu", None, now, now,
            ),
            (
                "seed_user_2", "oksana@lpnu.network", default_password_hash,
                "Оксана Коваль", "ІКТА", "Кафедра КН", 3, "КН-31",
                "Frontend dev in progress 🚀", ["react", "design", "coffee"],
                None, "student", False, False, None, None, now, now,
            ),
            (
                "seed_admin_1", "admin@lpnu.network", default_password_hash,
                "Адмін Адміненко", "ІКТА", None, 6, "ADMIN",
                "System admin", [], None, "admin", False, False, None, None, now, now,
            ),
        ]

        users: list[tuple] = list(base_users)
        # taken_emails keeps us from inserting two users with the same email,
        # which would 409 on the unique constraint.
        taken_emails = {u[1] for u in users}
        for i in range(max(0, args.users - len(users))):
            uid = f"seed_user_{i + 3}"
            name, slug = pick_name(rng)
            faculty = rng.choice(FACULTIES)
            dept = rng.choice(DEPTS[faculty])
            course = rng.randint(1, 6)
            group = rng.choice(GROUPS_BY_FACULTY[faculty])
            interests = rng.sample(TOPICS, k=rng.randint(0, 5))
            bio = None if rng.random() < 0.35 else f"Студент {faculty}, {group}. Цікавлюсь {', '.join(interests[:2]) if interests else 'усім потроху'}."

            email_base = slug or uid
            email = f"{email_base}@student.lpnu.network"
            n = 1
            while email in taken_emails:
                email = f"{email_base}{n}@student.lpnu.network"
                n += 1
            taken_emails.add(email)

            users.append((
                uid, email, default_password_hash,
                name, faculty, dept, course, group, bio, interests,
                None, "student", False, rng.random() < 0.25,
                f"@{slug}" if rng.random() < 0.4 else None, None, now, now,
            ))

        await conn.executemany(
            """
            INSERT INTO users
              (uid, email, password_hash, name, faculty, dept, course, "group",
               bio, interests, avatar_url, role, is_banned, show_contacts,
               telegram, phone, created_at, updated_at)
            VALUES
              ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
            ON CONFLICT (uid) DO NOTHING
            """,
            users,
        )

        user_ids = [u[0] for u in users]

        # ── Communities ────────────────────────────────────────────────────
        communities: list[tuple] = []
        community_ids: list[str] = []
        # Always seed the curated set first.
        templates = list(COMMUNITY_TEMPLATES)
        rng.shuffle(templates)
        for i in range(min(args.communities, len(templates))):
            name, ctype, desc = templates[i]
            cid = str(uuid4())
            community_ids.append(cid)
            owner = rng.choice(user_ids)
            communities.append((
                cid, name, desc, ctype, owner, 1,
                now - timedelta(days=rng.randint(0, 300)),
            ))
        # If user asked for more communities than templates we have, fall back to
        # generic-but-still-readable names.
        for i in range(len(templates), args.communities):
            cid = str(uuid4())
            community_ids.append(cid)
            owner = rng.choice(user_ids)
            ctype = rng.choice(["club", "custom"])
            communities.append((
                cid, f"Клуб «{rng.choice(TOPICS).title()}»", f"Спільнота навколо теми {rng.choice(TOPICS)}.",
                ctype, owner, 1, now - timedelta(days=rng.randint(0, 300)),
            ))

        await conn.executemany(
            """
            INSERT INTO communities (id, name, description, type, owner_id, member_count, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            """,
            communities,
        )

        members: list[tuple] = []
        for (cid, _name, _desc, _type, owner_id, _mc, _created_at) in communities:
            members.append((str(uuid4()), cid, owner_id, "owner", now))
            extra = rng.randint(3, args.members_max)
            for uid in rng.sample(user_ids, k=min(extra, len(user_ids))):
                if uid == owner_id:
                    continue
                members.append((str(uuid4()), cid, uid, "member", now))

        await conn.executemany(
            """
            INSERT INTO community_members (id, community_id, user_id, role, joined_at)
            VALUES ($1,$2,$3,$4,$5)
            ON CONFLICT (community_id, user_id) DO NOTHING
            """,
            members,
        )

        await conn.execute(
            """
            UPDATE communities c SET member_count = sub.cnt
            FROM (
              SELECT community_id, COUNT(*)::int AS cnt
              FROM community_members
              GROUP BY community_id
            ) sub
            WHERE sub.community_id = c.id
            """
        )

        # ── Posts ──────────────────────────────────────────────────────────
        posts: list[tuple] = []
        post_ids: list[str] = []
        for _ in range(args.posts):
            pid = str(uuid4())
            post_ids.append(pid)
            author = rng.choice(user_ids)
            faculty = rng.choice(FACULTIES)
            scope_roll = rng.random()
            if scope_roll < 0.65:
                scope, community_id = "global", None
            elif scope_roll < 0.85:
                scope, community_id = "faculty", None
            else:
                scope, community_id = "global", rng.choice(community_ids) if community_ids else None

            created_at = now - timedelta(days=rng.randint(0, 90), minutes=rng.randint(0, 1440))
            tags = rng.sample(TOPICS, k=rng.randint(0, min(4, len(TOPICS))))
            posts.append((
                pid, author, post_text(rng), tags, scope,
                faculty if scope == "faculty" else (faculty if rng.random() < 0.25 else None),
                rng.choice(GROUPS_BY_FACULTY[faculty]) if rng.random() < 0.15 else None,
                community_id, None, 0, 0, False, created_at, created_at,
            ))

        await conn.executemany(
            """
            INSERT INTO posts
              (id, author_id, text, tags, scope, faculty, "group", community_id,
               image_url, like_count, comment_count, is_hidden, created_at, updated_at)
            VALUES
              ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
            """,
            posts,
        )

        # ── Comments + likes ───────────────────────────────────────────────
        comments: list[tuple] = []
        likes: list[tuple] = []
        for pid in post_ids:
            for _ in range(rng.randint(0, args.comments_max)):
                comments.append((
                    str(uuid4()), pid, rng.choice(user_ids),
                    comment_text(rng), False,
                    now - timedelta(days=rng.randint(0, 30), minutes=rng.randint(0, 600)),
                ))
            l_count = rng.randint(0, args.likes_max)
            if l_count:
                for uid in rng.sample(user_ids, k=min(l_count, len(user_ids))):
                    likes.append((str(uuid4()), pid, uid, now))

        if comments:
            await conn.executemany(
                "INSERT INTO post_comments (id, post_id, author_id, text, is_hidden, created_at) VALUES ($1,$2,$3,$4,$5,$6)",
                comments,
            )
        if likes:
            await conn.executemany(
                "INSERT INTO post_likes (id, post_id, user_id, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (post_id, user_id) DO NOTHING",
                likes,
            )

        await conn.execute(
            """
            UPDATE posts p SET
              like_count = COALESCE(l.cnt, 0),
              comment_count = COALESCE(c.cnt, 0)
            FROM
              (SELECT post_id, COUNT(*)::int AS cnt FROM post_comments GROUP BY post_id) c
              FULL OUTER JOIN
              (SELECT post_id, COUNT(*)::int AS cnt FROM post_likes GROUP BY post_id) l
              ON c.post_id = l.post_id
            WHERE p.id = COALESCE(c.post_id, l.post_id)
            """
        )

        # ── Lab requests ───────────────────────────────────────────────────
        lab: list[tuple] = []
        for _ in range(args.lab_requests):
            rid = str(uuid4())
            subject = rng.choice(LAB_SUBJECTS)
            title = rng.choice(LAB_TITLES_BY_SUBJECT[subject])
            body = rng.choice(LAB_BODIES)
            stack = TECH_BY_SUBJECT.get(subject, [])
            stack = rng.sample(stack, k=min(len(stack), rng.randint(1, max(1, len(stack))))) if stack else []
            status = "open" if rng.random() < 0.75 else "closed"
            created_at = now - timedelta(days=rng.randint(0, 30), hours=rng.randint(0, 23))
            lab.append((
                rid, rng.choice(user_ids), title, body, subject, stack, status, created_at, created_at,
            ))

        await conn.executemany(
            """
            INSERT INTO lab_requests (id, author_id, title, body, subject, tech_stack, status, created_at, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            """,
            lab,
        )

        # ── Calendar items ─────────────────────────────────────────────────
        cal: list[tuple] = []
        for _ in range(args.calendar):
            cid = str(uuid4())
            kind = "deadline" if rng.random() < 0.5 else "event"
            start = now + timedelta(days=rng.randint(-7, 45), hours=rng.randint(8, 19))
            if kind == "event":
                template_title, template_body = rng.choice(CALENDAR_TEMPLATES_EVENT)
                location = rng.choice([f"ауд. {rng.choice(ROOMS)}, корп. {rng.choice(BLDGS)}", None])
                end = start + timedelta(hours=rng.randint(1, 3))
            else:
                template_title, template_body = rng.choice(CALENDAR_TEMPLATES_DEADLINE)
                location = None
                end = None
            cal.append((
                cid, rng.choice(user_ids), kind,
                template_title.format(topic=rng.choice(TOPICS),
                                      room=rng.choice(ROOMS), bldg=rng.choice(BLDGS)),
                template_body.format(topic=rng.choice(TOPICS),
                                     room=rng.choice(ROOMS), bldg=rng.choice(BLDGS)),
                start, end, location, rng.random() < 0.07, now, now,
            ))

        await conn.executemany(
            """
            INSERT INTO calendar_items
              (id, author_id, kind, title, description, starts_at, ends_at, location, pinned, created_at, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            """,
            cal,
        )

        print(
            f"Seeded: users={len(user_ids)} communities={len(community_ids)} posts={len(post_ids)} "
            f"comments={len(comments)} likes={len(likes)} lab_requests={len(lab)} calendar={len(cal)}"
        )
        print("All seeded users share password: Password1!")
        print("Demo accounts:")
        print("  ivan@lpnu.network    — student (Іван Петренко)")
        print("  oksana@lpnu.network  — student (Оксана Коваль)")
        print("  admin@lpnu.network   — admin (Адмін Адміненко)")
    finally:
        await conn.close()

    return 0


if __name__ == "__main__":
    import asyncio
    raise SystemExit(asyncio.run(main()))
