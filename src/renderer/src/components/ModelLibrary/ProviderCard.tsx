import { ReactNode } from 'react';
import { CgSpinner } from 'react-icons/cg';

type Props = {
  name: string;
  icon: ReactNode;
  onClick: () => void;
  badge?: string;
  loading?: boolean;
  loadingLabel?: string;
};

export const ProviderCard = ({ name, icon, onClick, badge, loading, loadingLabel }: Props) => {
  return (
    <div
      className="relative flex flex-col items-center justify-center p-2 pt-4 border-2 border-border-dark-light rounded-lg cursor-pointer hover:bg-bg-secondary transition-colors"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
    >
      {badge && (
        <span className="absolute top-1.5 right-1.5 border border-border-default bg-bg-tertiary text-text-secondary text-[10px] px-1.5 rounded-full">
          {badge}
        </span>
      )}
      <div className="w-8 h-8 mb-2 flex items-center justify-center">{loading ? <CgSpinner className="animate-spin w-8 h-8 text-text-secondary" /> : icon}</div>
      {loading && loadingLabel ? (
        <span className="text-xs text-text-secondary text-center">{loadingLabel}</span>
      ) : (
        <span className="text-sm font-medium text-center">{name}</span>
      )}
    </div>
  );
};
