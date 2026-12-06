import { useTranslation } from 'react-i18next';
import { RiCheckDoubleLine, RiErrorWarningLine, RiProhibitedLine } from 'react-icons/ri';
import { clsx } from 'clsx';
import { ToolApprovalState } from '@common/types';

import type { IconType } from 'react-icons';

import { RichSelect, RichSelectOption } from '@/components/common/RichSelect';
import { Tooltip } from '@/components/ui/Tooltip';

type Props = {
  value: ToolApprovalState;
  onChange: (value: ToolApprovalState) => void;
  mixed?: boolean;
};

const STATE_CONFIG: Record<ToolApprovalState, { icon: IconType; color: string }> = {
  [ToolApprovalState.Always]: { icon: RiCheckDoubleLine, color: 'text-success' },
  [ToolApprovalState.Never]: { icon: RiProhibitedLine, color: 'text-text-muted' },
  [ToolApprovalState.Ask]: { icon: RiErrorWarningLine, color: 'text-warning' },
};

export const ApprovalSelect = ({ value, onChange, mixed = false }: Props) => {
  const { t } = useTranslation();

  const options: RichSelectOption[] = (Object.values(ToolApprovalState) as ToolApprovalState[]).map((state) => {
    const { icon: Icon, color } = STATE_CONFIG[state];
    return {
      value: state,
      label: t('tool.approval.' + state),
      description: t('tool.approval.descriptions.' + state),
      icon: <Icon className={clsx('h-3.5 w-3.5', color)} />,
    };
  });

  const handleChange = (next: string) => {
    onChange(next as ToolApprovalState);
  };

  const renderTrigger = (isOpen: boolean) => {
    if (mixed) {
      return (
        <span
          className={clsx(
            'flex h-8 w-8 items-center justify-center rounded border-2 text-xs text-text-primary transition-colors',
            isOpen ? 'border-border-light bg-bg-tertiary' : 'border-border-default bg-bg-secondary-light hover:bg-bg-tertiary',
          )}
        >
          -
        </span>
      );
    }
    const tooltip = (
      <div className="space-y-1 text-left">
        <div className="font-semibold text-text-primary">{t('tool.approval.label')}</div>
        <div className="text-text-secondary">{t('tool.approval.description')}</div>
        <div className="mt-1 border-t border-border-default pt-1">
          <span className="font-medium text-text-primary">{t('tool.approval.' + value)}</span>
          <span className="text-text-muted-light"> — {t('tool.approval.descriptions.' + value)}</span>
        </div>
      </div>
    );
    return (
      <Tooltip content={tooltip} maxWidth={320}>
        <span
          className={clsx(
            'flex h-8 w-8 items-center justify-center rounded border-2 transition-colors',
            isOpen ? 'border-border-light bg-bg-tertiary' : 'border-border-default bg-bg-secondary-light hover:bg-bg-tertiary',
          )}
        >
          <StateIcon value={value} />
        </span>
      </Tooltip>
    );
  };

  return (
    <RichSelect
      options={options}
      value={mixed ? undefined : value}
      onChange={handleChange}
      menuWidth={230}
      align="right"
      ariaLabel={mixed ? '-' : t('tool.approval.' + value)}
      renderTrigger={(_selected, isOpen) => renderTrigger(isOpen)}
    />
  );
};

const StateIcon = ({ value }: { value: ToolApprovalState }) => {
  const { icon: Icon, color } = STATE_CONFIG[value];
  return <Icon className={clsx('h-3.5 w-3.5', color)} />;
};
