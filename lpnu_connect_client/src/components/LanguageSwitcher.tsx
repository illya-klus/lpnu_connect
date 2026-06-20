import React from 'react';
import { useTranslation } from 'react-i18next';

import { SUPPORTED_LANGUAGES, type Language } from '../i18n';

const LABELS: Record<Language, string> = {
  uk: 'УКР',
  en: 'EN',
};

const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { i18n, t } = useTranslation();
  const current = (SUPPORTED_LANGUAGES.includes(i18n.resolvedLanguage as Language)
    ? i18n.resolvedLanguage
    : 'uk') as Language;

  return (
    <div className={`inline-flex items-center gap-1 rounded-full border border-black/10 bg-white p-0.5 ${className}`} aria-label={t('landing.language')}>
      {SUPPORTED_LANGUAGES.map((lng) => {
        const active = lng === current;
        return (
          <button
            key={lng}
            type="button"
            onClick={() => void i18n.changeLanguage(lng)}
            className={
              active
                ? 'rounded-full bg-[#0a66c2] px-2.5 py-0.5 text-xs font-semibold text-white'
                : 'rounded-full px-2.5 py-0.5 text-xs font-semibold text-[#404040] hover:text-[#191919]'
            }
            aria-pressed={active}
          >
            {LABELS[lng]}
          </button>
        );
      })}
    </div>
  );
};

export default LanguageSwitcher;
