import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuSparkles } from 'react-icons/lu';

import { useParsedContent } from '@/hooks/useParsedContent';
import { Accordion } from '@/components/common/Accordion';

type Props = {
  baseDir: string;
  taskId: string;
  content: string;
  allFiles: string[];
  renderMarkdown: boolean;
};

export const ZenReasoningBlock = ({ baseDir, taskId, content, allFiles, renderMarkdown }: Props) => {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);
  const parsedContent = useParsedContent(baseDir, content, allFiles, renderMarkdown, false, undefined, taskId);

  return (
    <div className="rounded-md border border-border-dark-light bg-bg-primary-light text-xs text-text-secondary">
      <Accordion
        title={
          <div className="flex items-center gap-1.5 text-2xs font-medium text-text-muted-light">
            <LuSparkles className="h-3 w-3 flex-shrink-0" />
            <span>{t('messages.zenActivityThinking')}</span>
          </div>
        }
        isOpen={isExpanded}
        onOpenChange={setIsExpanded}
        chevronPosition="right"
        showCollapseButton={true}
        noMaxHeight={true}
        buttonClassName="px-3 py-2 hover:bg-transparent"
      >
        <div className="overflow-hidden break-words px-3 pb-2">{parsedContent ?? content}</div>
      </Accordion>
    </div>
  );
};
