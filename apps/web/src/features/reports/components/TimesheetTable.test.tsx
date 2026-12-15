import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { act } from 'react';
import { JSDOM } from 'jsdom';
import { createRoot } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import TimesheetTable from './TimesheetTable';

const messages = {
  common: { resizeTitleColumn: 'Resize title column' },
  reports: { issue: 'Issue', total: 'Total', overall: 'Overall', partial: 'Partial' },
};
const data = {
  workspace: { slug: 'demo' },
  days: ['2026-06-01'],
  items: [
    {
      userId: 'alex',
      userName: 'Alex',
      issueId: 2,
      projectRef: 'eng.WEB',
      sequenceNumber: 3,
      title: 'Example',
      totalMinutes: 60,
      days: { '2026-06-01': 60 },
    },
    {
      userId: 'sam',
      userName: 'Sam',
      issueId: 4,
      projectRef: 'eng.WEB',
      sequenceNumber: 5,
      title: 'Second task',
      totalMinutes: 30,
      days: { '2026-06-01': 30 },
    },
  ],
  authors: [
    { userId: 'alex', userName: 'Alex', totalMinutes: 120, days: { '2026-06-01': 120 } },
    { userId: 'sam', userName: 'Sam', totalMinutes: 30, days: { '2026-06-01': 30 } },
  ],
  totals: { totalMinutes: 150, days: { '2026-06-01': 150 } },
};

describe('TimesheetTable', () => {
  it('keeps partial author data and overall totals aligned in one table', async () => {
    const replacedGlobals = [
      'window',
      'document',
      'getComputedStyle',
      'IS_REACT_ACT_ENVIRONMENT',
    ] as const;
    const descriptors = new Map(
      replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    const dom = new JSDOM('<!doctype html><div id="root"></div>');
    Object.defineProperties(globalThis, {
      window: { configurable: true, value: dom.window },
      document: { configurable: true, value: dom.window.document },
      getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
      IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    });
    const root = createRoot(document.querySelector('#root')!);
    try {
      await act(async () =>
        root.render(
          <NextIntlClientProvider locale="en" messages={messages}>
            <TimesheetTable {...data} />
          </NextIntlClientProvider>,
        ),
      );
      const table = document.querySelector('table')!;
      const bodies = [...table.querySelectorAll('tbody')];
      const footer = table.querySelector('tfoot')!;
      assert.equal(document.querySelectorAll('table').length, 1);
      assert.equal(bodies.length, 2);
      assert.match(bodies[0].querySelector('tr')!.textContent!, /Alex.*Partial/);
      assert.match(bodies[1].querySelector('tr')!.textContent!, /Sam/);
      assert.equal(table.querySelector('a')?.getAttribute('href'), '/demo/eng/issue/WEB-3');
      assert.match(footer.textContent!, /Overall/);
      for (const row of table.querySelectorAll('tr')) assert.equal(row.children.length, 3);
      assert.equal(bodies[0].querySelector('tr td')?.textContent, '2');
      assert.equal(footer.querySelector('td')?.textContent, '2.5');
      assert.equal(table.lastElementChild, footer);
      const separator = table.querySelector('[role="separator"]')!;
      assert.equal(separator.getAttribute('aria-valuenow'), '340');
      await act(async () =>
        separator.dispatchEvent(
          new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
        ),
      );
      assert.equal(separator.getAttribute('aria-valuenow'), '360');
      await act(async () =>
        separator.dispatchEvent(
          new dom.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
        ),
      );
      assert.equal(separator.getAttribute('aria-valuenow'), '200');
      await act(async () =>
        separator.dispatchEvent(
          new dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true }),
        ),
      );
      assert.equal(separator.getAttribute('aria-valuenow'), '800');
      assert.equal(table.style.width, '100%');
      assert.equal(table.style.minWidth, '952px');
      assert.equal(table.querySelector('col')?.style.width, '800px');

      const alex = [...table.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(
        (button) => button.textContent?.includes('Alex'),
      )!;
      await act(async () => alex.click());
      assert.equal(alex.getAttribute('aria-expanded'), 'false');
      assert.equal(
        [...table.querySelectorAll('a')].some((link) => link.textContent?.includes('Example')),
        false,
      );
      assert.equal(
        [...table.querySelectorAll('a')].some((link) => link.textContent?.includes('Second task')),
        true,
      );
      assert.equal([...table.querySelectorAll('tbody')][0].querySelectorAll('tr').length, 2);
      assert.equal(table.querySelector('tfoot td')?.textContent, '2.5');
      await act(async () => alex.click());
      assert.equal(alex.getAttribute('aria-expanded'), 'true');
      assert.equal(
        [...table.querySelectorAll('a')].some((link) => link.textContent?.includes('Example')),
        true,
      );
      for (const dayCount of [1, 20, 21, 31, 20]) {
        const days = Array.from(
          { length: dayCount },
          (_, i) => `2026-06-${String(i + 1).padStart(2, '0')}`,
        );
        await act(async () =>
          root.render(
            <NextIntlClientProvider locale="en" messages={messages}>
              <TimesheetTable {...data} days={days} />
            </NextIntlClientProvider>,
          ),
        );
        const minimumWidth = 800 + 88 + dayCount * 64;
        assert.equal(table.style.width, dayCount < 21 ? '100%' : `${minimumWidth}px`);
        assert.equal(table.style.minWidth, `${minimumWidth}px`);
        assert.equal(table.querySelector('col')?.style.width, '800px');
        const dateColumns = [...table.querySelectorAll('col')].slice(2);
        assert.equal(dateColumns.length, dayCount);
        for (const column of dateColumns)
          assert.equal(column.style.width, dayCount < 21 ? '' : '64px');
        for (const row of table.querySelectorAll('tr'))
          assert.equal(row.children.length, dayCount + 2);
      }
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      for (const [name, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    }
  });
});
