import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.settings import settings

log = logging.getLogger(__name__)


def _send_email_sync(to_email: str, subject: str, body: str):
    if not settings.smtp_server:
        log.info("email.mock", extra={"to": to_email, "subject": subject})
        return

    msg = EmailMessage()
    msg.set_content(body)
    msg["Subject"] = subject
    msg["From"] = settings.emails_from_email
    msg["To"] = to_email

    try:
        with smtplib.SMTP(settings.smtp_server, settings.smtp_port, timeout=10) as server:
            if settings.smtp_use_tls:
                server.starttls()
            if settings.smtp_username:
                server.login(settings.smtp_username, settings.smtp_password)
            server.send_message(msg)
        log.info("email.sent", extra={"to": to_email, "subject": subject})
    except Exception as e:
        # Best-effort: do not raise. The caller's request should still succeed.
        log.exception("email.failed", extra={"to": to_email, "error": str(e)})


async def send_verification_email(to_email: str, token: str):
    verify_url = f"{settings.frontend_url}/api/v1/auth/verify-email?token={token}"
    subject = "Підтвердження пошти - LPNU Connect"
    body = (
        "Привіт!\n\n"
        "Будь ласка, підтверди свою пошту, перейшовши за цим посиланням:\n"
        f"{verify_url}\n\n"
        "Якщо ти не реєструвався у нас, просто проігноруй цей лист."
    )
    await asyncio.to_thread(_send_email_sync, to_email, subject, body)


async def send_password_reset_email(to_email: str, token: str):
    reset_url = f"{settings.frontend_url}/reset-password?token={token}"
    subject = "Скидання пароля - LPNU Connect"
    body = (
        "Привіт!\n\n"
        "Ти (або хтось інший) запросив скидання пароля до акаунту LPNU Connect.\n"
        f"Якщо це був ти, перейди за посиланням протягом 1 години:\n{reset_url}\n\n"
        "Якщо ти не запитував скидання — просто проігноруй цей лист."
    )
    await asyncio.to_thread(_send_email_sync, to_email, subject, body)
