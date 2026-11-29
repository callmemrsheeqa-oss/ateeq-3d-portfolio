import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { FALLBACK_BUNDLE } from '../data/publicPortfolioFallback';
import type { PublicPortfolioBundle } from '../types/portfolio';

interface PortfolioContextValue {
  portfolio: PublicPortfolioBundle;
  loading: boolean;
  refreshPortfolio: () => Promise<void>;
}

const PortfolioContext = createContext<PortfolioContextValue>({
  portfolio: FALLBACK_BUNDLE,
  loading: false,
  refreshPortfolio: async () => {},
});

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const [portfolio, setPortfolio] = useState<PublicPortfolioBundle>(FALLBACK_BUNDLE);
  const [loading, setLoading] = useState(true);

  const refreshPortfolio = useCallback(async () => {
    try {
      const res = await fetch('/api/portfolio', { credentials: 'include' });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.ok && json?.data) {
        const d = json.data as Partial<PublicPortfolioBundle>;
        setPortfolio((prev) => ({
          profile: d.profile || prev.profile,
          settings: d.settings
            ? {
                ...d.settings,
                muavinSuggestedQuestions:
                  Array.isArray(d.settings.muavinSuggestedQuestions) &&
                  d.settings.muavinSuggestedQuestions.length > 0
                    ? d.settings.muavinSuggestedQuestions
                    : prev.settings.muavinSuggestedQuestions,
              }
            : prev.settings,
          projects: Array.isArray(d.projects) ? d.projects : prev.projects,
          skills: Array.isArray(d.skills) ? d.skills : prev.skills,
          educations: Array.isArray(d.educations) ? d.educations : prev.educations,
          experiences: Array.isArray(d.experiences) ? d.experiences : prev.experiences,
          teachings: Array.isArray(d.teachings) ? d.teachings : prev.teachings,
          learningItems: Array.isArray(d.learningItems) ? d.learningItems : prev.learningItems,
          journeyMilestones: Array.isArray(d.journeyMilestones)
            ? d.journeyMilestones
            : prev.journeyMilestones,
          awards: Array.isArray(d.awards) ? d.awards : [],
          certificates: Array.isArray(d.certificates) ? d.certificates : [],
          gallery: Array.isArray(d.gallery) ? d.gallery : [],
          activeCv: d.activeCv ?? null,
          socialLinks: Array.isArray(d.socialLinks) ? d.socialLinks : prev.socialLinks,
        }));
      }
    } catch {
      // Keep verified baseline content available if API is temporarily unreachable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPortfolio();
  }, [refreshPortfolio]);

  return (
    <PortfolioContext.Provider value={{ portfolio, loading, refreshPortfolio }}>
      {children}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  return useContext(PortfolioContext);
}
