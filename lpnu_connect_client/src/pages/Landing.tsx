import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import LanguageSwitcher from '../components/LanguageSwitcher';
import { useAuth } from '../context/AuthContext';

// Concrete tags to show the network isn't fake / blurred-out. These stay in
// Ukrainian because they're proper nouns (faculty/group codes).
const pills = [
  'ІКТА',
  'ІКНІ',
  'KI-21',
  'KI-22',
  'OS labs',
  'Гуртожиток №5',
  'Студрада',
  'Хакатон',
  'Англійська',
  'Кафедра КН',
];

const Landing: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { t } = useTranslation();

  const featureKeys = ['feed', 'profile', 'communities', 'chat', 'calendar'] as const;
  const features = featureKeys.map((k) => ({
    title: t(`landing.features.${k}.title`),
    body: t(`landing.features.${k}.body`),
    badge: t(`landing.features.${k}.badge`),
  }));

  const compareBefore = t('landing.compare.before', { returnObjects: true }) as string[];
  const compareAfter = t('landing.compare.after', { returnObjects: true }) as string[];
  const faqItems = t('landing.faq.items', { returnObjects: true }) as { q: string; a: string }[];

  return (
    <div className="min-h-screen bg-[#f3f2ef] text-[#191919]">
      <header className="sticky top-0 z-50 border-b border-black/10 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="text-xl font-semibold tracking-tight text-[#0a66c2]">
            LPNU Connect
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitcher />
            {isAuthenticated ? (
              <Link
                to="/feed"
                className="rounded-full border border-[#0a66c2] bg-transparent px-4 py-1.5 text-sm font-semibold text-[#0a66c2] transition-colors hover:bg-[#0a66c2]/5"
              >
                {t('header.openApp')}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-[#404040] transition-colors hover:bg-black/[0.04] sm:px-4"
                >
                  {t('header.signIn')}
                </Link>
                <Link
                  to="/login"
                  state={{ register: true }}
                  className="rounded-full bg-[#0a66c2] px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#004182] sm:px-4"
                >
                  {t('header.joinNow')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* ── Hero ─────────────────────────────────────────────────── */}
        <section className="border-b border-black/10 bg-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-20">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#0a66c2]/20 bg-[#0a66c2]/5 px-3 py-1 text-xs font-semibold text-[#0a66c2]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#0a66c2]" />
                {t('landing.badge')}
              </span>
              <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight text-[#191919] sm:text-5xl lg:text-[3.25rem]">
                {t('landing.heroTitleLine1')}
                <br />
                <span className="text-[#0a66c2]">{t('landing.heroTitleLine2')}</span>
              </h1>
              <p className="mt-4 max-w-xl text-lg text-[#404040]">{t('landing.heroSub')}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                {isAuthenticated ? (
                  <Link
                    to="/feed"
                    className="inline-flex items-center justify-center rounded-full bg-[#0a66c2] px-6 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#004182] hover:-translate-y-0.5"
                  >
                    {t('landing.ctaGoFeed')}
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/login"
                      state={{ register: true }}
                      className="inline-flex items-center justify-center rounded-full bg-[#0a66c2] px-6 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#004182] hover:-translate-y-0.5"
                    >
                      {t('landing.ctaJoin')}
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center justify-center rounded-full border border-[#191919]/20 bg-white px-6 py-3 text-base font-semibold text-[#191919] transition hover:bg-black/[0.03]"
                    >
                      {t('landing.ctaSignIn')}
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Hero card stack — sample posts kept in Ukrainian (the audience's language). */}
            <div className="relative hidden overflow-hidden rounded-2xl border border-black/10 bg-[#f3f2ef] shadow-inner lg:block">
              <div className="absolute inset-0 bg-gradient-to-br from-[#0a66c2]/10 via-transparent to-[#70b5f9]/20" />
              <div className="relative space-y-3 p-6">
                <PostCard
                  name="Оксана Коваль"
                  meta="ІКТА · KI-31 · 5 хв"
                  body="Хто йде на лекцію з ОС о 11:30? Аудиторія 422 чи 423?"
                  badge="question"
                  badgeTone="text-[#0a66c2] bg-[#0a66c2]/10"
                />
                <PostCard
                  name="Студрада ІКТА"
                  meta="Community · 1 год"
                  body="Хакатон LPNU.dev — реєстрація до п'ятниці. Призи 30 000₴."
                  badge="event"
                  badgeTone="text-[#915907] bg-[#fff4d9]"
                />
                <PostCard
                  name="Іван Петренко"
                  meta="Lab request · 2 год"
                  body="Шукаю партнера на ЛР з БД (PostgreSQL). Доступний пн/ср/пт."
                  badge="lab"
                  badgeTone="text-[#0d6b35] bg-[#deefe1]"
                />
              </div>
            </div>
          </div>

          {/* Pill marquee — concrete groups/communities scrolling across. */}
          <div
            className="relative -mt-2 mb-12 overflow-hidden border-t border-black/[0.06] bg-[#fafaf9] py-3"
            style={{
              maskImage: 'linear-gradient(90deg, transparent, black 8%, black 92%, transparent)',
            }}
          >
            <div className="flex w-max animate-[lpnu-marquee_32s_linear_infinite] gap-2 px-4">
              {[...pills, ...pills].map((p, i) => (
                <span
                  key={`${p}-${i}`}
                  className="shrink-0 rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-medium text-[#404040]"
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ── Features ─────────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <h2 className="text-center text-2xl font-semibold text-[#191919] sm:text-3xl">
            {t('landing.whatsInside')}
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-[#404040]">
            {t('landing.whatsInsideSub')}
          </p>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
            {features.map((f) => (
              <div
                key={f.title}
                className="rounded-xl border border-black/10 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="inline-flex items-center rounded-full bg-[#0a66c2]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0a66c2]">
                  {f.badge}
                </span>
                <h3 className="mt-3 text-lg font-semibold text-[#191919]">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#404040]">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── How it works ─────────────────────────────────────────── */}
        <section className="border-y border-black/10 bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="text-center">
              <h2 className="text-2xl font-semibold text-[#191919] sm:text-3xl">
                {t('landing.howItWorks.title')}
              </h2>
              <p className="mx-auto mt-2 max-w-2xl text-[#404040]">
                {t('landing.howItWorks.sub')}
              </p>
            </div>

            <ol className="mt-10 grid gap-6 sm:grid-cols-3">
              {(['step1', 'step2', 'step3'] as const).map((s, i) => (
                <li
                  key={s}
                  className="relative rounded-xl border border-black/10 bg-[#f3f2ef] p-6"
                >
                  <span className="absolute -top-3 left-6 inline-flex items-center rounded-full bg-[#0a66c2] px-2.5 py-0.5 text-xs font-semibold text-white">
                    {t(`landing.howItWorks.${s}Tag`)}
                  </span>
                  <p className="text-3xl font-semibold text-[#0a66c2]">{i + 1}</p>
                  <h3 className="mt-2 text-lg font-semibold text-[#191919]">
                    {t(`landing.howItWorks.${s}Title`)}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#404040]">
                    {t(`landing.howItWorks.${s}Body`)}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Compare: today vs LPNU Connect ──────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="text-center">
            <h2 className="text-2xl font-semibold text-[#191919] sm:text-3xl">
              {t('landing.compare.title')}
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-[#404040]">{t('landing.compare.sub')}</p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-black/10 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#666666]">
                {t('landing.compare.beforeTitle')}
              </p>
              <ul className="mt-4 space-y-3">
                {compareBefore.map((item) => (
                  <li key={item} className="flex gap-3 text-sm text-[#404040]">
                    <span aria-hidden className="mt-0.5 text-base text-[#b3261e]">✕</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[#0a66c2]/30 bg-white p-6 shadow-md ring-1 ring-[#0a66c2]/10">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#0a66c2]">
                {t('landing.compare.afterTitle')}
              </p>
              <ul className="mt-4 space-y-3">
                {compareAfter.map((item) => (
                  <li key={item} className="flex gap-3 text-sm text-[#191919]">
                    <span aria-hidden className="mt-0.5 text-base text-[#0d6b35]">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────────────── */}
        <section className="border-y border-black/10 bg-white py-16">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-center text-2xl font-semibold text-[#191919] sm:text-3xl">
              {t('landing.faq.title')}
            </h2>
            <div className="mt-8 divide-y divide-black/10 rounded-xl border border-black/10 bg-[#f3f2ef]">
              {faqItems.map((item, i) => (
                <details
                  key={i}
                  className="group p-5 [&_summary::-webkit-details-marker]:hidden"
                >
                  <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-semibold text-[#191919]">
                    <span>{item.q}</span>
                    <span className="text-[#0a66c2] transition group-open:rotate-45 text-lg leading-none">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-[#404040]">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── Stats strip ──────────────────────────────────────────── */}
        <section className="border-y border-black/10 bg-white py-10">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 text-center sm:grid-cols-3 sm:px-6">
            <Stat n="4" label={t('landing.stats.faculties')} />
            <Stat n="40+" label={t('landing.stats.groups')} />
            <Stat n="0₴" label={t('landing.stats.free')} />
          </div>
        </section>

        {/* ── Final CTA ────────────────────────────────────────────── */}
        <section className="bg-[#f3f2ef] py-14">
          <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
            <h2 className="text-2xl font-semibold text-[#191919] sm:text-3xl">
              {isAuthenticated ? t('landing.finalCta.titleAuth') : t('landing.finalCta.titleAnon')}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-[#404040]">
              {isAuthenticated ? t('landing.finalCta.subAuth') : t('landing.finalCta.subAnon')}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {isAuthenticated ? (
                <Link
                  to="/feed"
                  className="inline-flex rounded-full bg-[#0a66c2] px-8 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#004182] hover:-translate-y-0.5"
                >
                  {t('landing.ctaContinueFeed')}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    state={{ register: true }}
                    className="inline-flex rounded-full bg-[#0a66c2] px-8 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#004182] hover:-translate-y-0.5"
                  >
                    {t('landing.ctaGetStarted')}
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex rounded-full border border-[#191919]/20 bg-white px-8 py-3 text-base font-semibold text-[#191919] transition hover:bg-black/[0.03]"
                  >
                    {t('landing.ctaSignIn')}
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        <footer className="border-t border-black/10 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <div className="grid gap-10 md:grid-cols-4">
              <div className="md:col-span-2">
                <Link to="/" className="text-xl font-semibold tracking-tight text-[#0a66c2]">
                  LPNU Connect
                </Link>
                <p className="mt-3 max-w-sm text-sm text-[#404040]">
                  {t('landing.footer.tagline')}
                </p>
                <div className="mt-4">
                  <LanguageSwitcher />
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#191919]">
                  {t('landing.footer.product')}
                </p>
                <ul className="mt-4 space-y-2 text-sm text-[#404040]">
                  <li>
                    <Link to="/feed" className="hover:text-[#0a66c2]">
                      {t('landing.footer.feed')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/community" className="hover:text-[#0a66c2]">
                      {t('landing.footer.communities')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/schedule" className="hover:text-[#0a66c2]">
                      {t('landing.footer.schedule')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/labs" className="hover:text-[#0a66c2]">
                      {t('landing.footer.labs')}
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#191919]">
                  {t('landing.footer.account')}
                </p>
                <ul className="mt-4 space-y-2 text-sm text-[#404040]">
                  <li>
                    <Link to="/login" className="hover:text-[#0a66c2]">
                      {t('landing.footer.signIn')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/login" state={{ register: true }} className="hover:text-[#0a66c2]">
                      {t('landing.footer.createAccount')}
                    </Link>
                  </li>
                  <li>
                    <a href="mailto:hello@lpnu.network" className="hover:text-[#0a66c2]">
                      {t('landing.footer.contact')}
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://github.com/illya-klus/lpnu_connect_server"
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#0a66c2]"
                    >
                      {t('landing.footer.github')}
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-black/10 pt-6 text-xs text-[#666666] sm:flex-row">
              <p>© {new Date().getFullYear()} LPNU Connect</p>
              <p>{t('landing.footer.location')}</p>
            </div>
          </div>
        </footer>
      </main>

      <style>{`
        @keyframes lpnu-marquee {
          from { transform: translateX(0); }
          to   { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  );
};

const PostCard: React.FC<{
  name: string;
  meta: string;
  body: string;
  badge: string;
  badgeTone: string;
}> = ({ name, meta, body, badge, badgeTone }) => (
  <div className="rounded-xl border border-black/10 bg-white p-4 shadow-sm">
    <div className="flex gap-3">
      <div className="h-10 w-10 shrink-0 rounded-full bg-[#e9e5df]" />
      <div className="flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#191919]">{name}</p>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeTone}`}>
            {badge}
          </span>
        </div>
        <p className="text-xs text-[#666666]">{meta}</p>
        <p className="mt-2 text-sm leading-snug text-[#404040]">{body}</p>
      </div>
    </div>
  </div>
);

const Stat: React.FC<{ n: string; label: string }> = ({ n, label }) => (
  <div>
    <p className="text-4xl font-semibold tracking-tight text-[#0a66c2] sm:text-5xl">{n}</p>
    <p className="mt-2 text-sm text-[#404040]">{label}</p>
  </div>
);

export default Landing;
