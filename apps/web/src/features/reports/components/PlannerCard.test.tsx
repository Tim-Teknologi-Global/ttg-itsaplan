import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import reports from '../../../../messages/en/reports.json';
import PlannerCard from './PlannerCard';

it('opens Planner tasks in a new tab and keeps priority visible on compact cards', () => {
  const item = {
    id: 1,
    projectId: 2,
    projectRef: 'eng.WEB',
    projectName: 'Web',
    identifier: 'WEB-3',
    sequenceNumber: 3,
    title: 'Fix export',
    assigneeId: null,
    assigneeName: null,
    status: 'Open',
    stateType: 'started',
    stateColor: '#333',
    typeColor: null,
    typeName: 'Task',
    priority: 'urgent',
    typeIcon: null,
    completed: false,
    startDate: null,
    dueDate: null,
  };
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ reports }}>
      <PlannerCard workspaceSlug="demo" compact item={item} onColor={() => {}} />
    </NextIntlClientProvider>,
  );
  const card = JSDOM.fragment(html);
  const link = card.querySelector('a')!;
  assert.equal(link.getAttribute('href'), '/demo/eng/issue/WEB-3');
  assert.equal(link.target, '_blank');
  assert.equal(link.querySelector('[title="urgent"]')!.classList.contains('hidden'), false);
});
