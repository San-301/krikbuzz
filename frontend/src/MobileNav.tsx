import { ChatIcon, LiveIcon, PredictIcon, SparkIcon } from './icons';

export type Tab = 'live' | 'predict' | 'chat' | 'ask';

interface MobileNavProps {
  active: Tab;
  onChange: (tab: Tab) => void;
}

const TABS: Array<{ id: Tab; label: string; icon: typeof LiveIcon }> = [
  { id: 'live', label: 'Live', icon: LiveIcon },
  { id: 'predict', label: 'Predict', icon: PredictIcon },
  { id: 'chat', label: 'Fan chat', icon: ChatIcon },
  { id: 'ask', label: 'Ask AI', icon: SparkIcon },
];

export function MobileNav({ active, onChange }: MobileNavProps) {
  const select = (tab: Tab) => {
    onChange(tab);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <nav className="mobile-nav" aria-label="Match sections">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            className={`mobile-nav-button ${isActive ? 'is-active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => select(tab.id)}
          >
            <Icon width={21} height={21} />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
