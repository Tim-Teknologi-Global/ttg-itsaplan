import { useTranslations } from 'next-intl';
import { FileText } from 'lucide-react';
import type { IssueTemplate } from '@/lib/api/endpoints/issueTemplates';
import { Pill } from '@/components/common/fields/Pill';
import PopoverPick from '@/components/common/fields/PopoverPick';

// Picks the template the new issue starts from. Applying one fills the dialog in;
// everything it filled stays editable, so there is nothing to un-apply.
export default function NewIssueTemplatePill({
  templates,
  applied,
  onApply,
}: {
  templates: IssueTemplate[];
  // The template that was applied last, named on the pill.
  applied: IssueTemplate | null;
  onApply: (template: IssueTemplate) => void;
}) {
  const t = useTranslations('issue.create');
  return (
    <PopoverPick
      trigger={
        <Pill active={applied != null}>
          <FileText />
          <span className="truncate">{applied?.name ?? t('template')}</span>
        </Pill>
      }
      inputPlaceholder={t('applyTemplate')}
      emptyText={t('noTemplates')}
      contentClassName="w-[26.25rem] max-w-[calc(100dvw-1rem)]"
      items={templates.map((template) => ({
        key: String(template.id),
        search: `${template.name} ${template.description}`,
        icon: <FileText />,
        label: template.name,
        description: template.description,
        selected: template.id === applied?.id,
        onSelect: () => onApply(template),
      }))}
    />
  );
}
