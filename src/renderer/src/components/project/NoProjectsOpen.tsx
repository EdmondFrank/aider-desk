import { useTranslation } from 'react-i18next';
import { HiOutlineFolderOpen } from 'react-icons/hi2';

// @ts-expect-error TypeScript is not aware of asset import
import icon from '../../../../../resources/icon.png?asset';

import { Button } from '@/components/common/Button';

type Props = {
  onOpenProject: () => void;
};

export const NoProjectsOpen = ({ onOpenProject }: Props) => {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center text-text-muted-light">
      <div className="text-center max-w-md">
        <div className="flex justify-center mb-4">
          <img src={icon} alt="AiderDesk" className="h-16 w-16" />
        </div>
        <h2 className="text-xl font-medium mb-4 uppercase ">
          {/* eslint-disable-next-line i18next/no-literal-string -- brand name */}
          {t('noProjectsOpen.welcome')} <span className="text-text-primary font-bold">AiderDesk</span>
        </h2>
        <p className="text-text-muted-light mb-6 text-sm">{t('noProjectsOpen.description')}</p>
        <div className="flex justify-center">
          <Button size="md" className="gap-2" onClick={onOpenProject}>
            <HiOutlineFolderOpen className="size-5" />
            {t('common.openProject')}
          </Button>
        </div>
      </div>
    </div>
  );
};
