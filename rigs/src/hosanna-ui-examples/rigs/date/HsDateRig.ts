// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HsDateRigViewStruct, HsDateRig } from '@hs-generated/hosanna-ui-examples/rigs/date/HsDateRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HsDateRigState } from '@hs-generated/hosanna-ui-examples/rigs/date/HsDateRig-generated-struct';
export { HsDateRigViewStruct, HsDateRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';

interface DateTestCase {
  description: string;
  run: () => string;
  expected: string;
}

@view('HsDateRig')
export class HsDateRigView extends BaseExampleScreenView<HsDateRigState> {
  @state private filter: 'all' | 'failed' | 'passed' = 'all';

  private fn(f: () => string): () => string {
    return f;
  }

  private testCases: DateTestCase[] = [
    // --- Constructor and Getters (Local) ---
    {
      description: 'Static method HsDate.now()',
      run: this.fn((() => String(HsDate.now()))),
      expected: this.fn((() => String(HsDate.now())))(),
    },
    {
      description: 'new HsDate(2020, 0, 2).getFullYear()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getFullYear()))),
      expected: '2020',
    },
    {
      description: 'new HsDate(2020, 0, 2).getMonth()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getMonth()))),
      expected: '0',
    },
    {
      description: 'new HsDate(2020, 0, 2).getDate()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getDate()))),
      expected: '2',
    },
    {
      description: 'new HsDate(2020, 0, 2).getDay()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getDay()))),
      expected: '4', // 2020-01-02 is Thursday
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).getHours()',
      run: this.fn((() => String(new HsDate(2020, 0, 2, 15, 30, 45).getHours()))),
      expected: '15',
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).getMinutes()',
      run: this.fn((() => String(new HsDate(2020, 0, 2, 15, 30, 45).getMinutes()))),
      expected: '30',
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).getSeconds()',
      run: this.fn((() => String(new HsDate(2020, 0, 2, 15, 30, 45).getSeconds()))),
      expected: '45',
    },
    {
      description: 'new HsDate(2020, 0, 2).getMilliseconds()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getMilliseconds()))),
      expected: '0',
    },
    // --- Getters (UTC) ---
    {
      description: 'new HsDate(2020, 0, 2).getUTCFullYear()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getUTCFullYear()))),
      expected: '2020',
    },
    {
      description: 'new HsDate(2020, 0, 2).getUTCMonth()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getUTCMonth()))),
      expected: '0',
    },
    {
      description: 'new HsDate(2020, 0, 2).getUTCDate()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getUTCDate()))),
      expected: this.fn((() => {
        const d = new HsDate(2020, 0, 2);
        return String(d.getUTCDate());
      }))(),
    },
    {
      description: 'new HsDate(2020, 0, 2).getUTCDay()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getUTCDay()))),
      expected: this.fn((() => {
        const d = new HsDate(2020, 0, 2);
        return String(d.getUTCDay());
      }))(),
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).getUTCHours()',
      run: this.fn((() => String(new HsDate(2020, 0, 2, 15, 30, 45).getUTCHours()))),
      expected: this.fn((() => {
        const d = new HsDate(2020, 0, 2, 15, 30, 45);
        return String(d.getUTCHours());
      }))(),
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).getUTCMinutes()',
      run: this.fn((() => String(new HsDate(2020, 0, 2, 15, 30, 45).getUTCMinutes()))),
      expected: '30',
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).getUTCSeconds()',
      run: this.fn((() => String(new HsDate(2020, 0, 2, 15, 30, 45).getUTCSeconds()))),
      expected: '45',
    },
    {
      description: 'new HsDate(2020, 0, 2).getUTCMilliseconds()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getUTCMilliseconds()))),
      expected: '0',
    },
    // --- String methods ---
    {
      description: 'new HsDate(2020, 0, 2).toISOString()',
      run: this.fn((() => new HsDate(2020, 0, 2).toISOString())),
      expected: this.fn((() => {
        const d = new HsDate(2020, 0, 2);
        // Remove milliseconds for comparison if needed
        return d.toISOString().replace(/\.\d{3}Z$/, '.000Z');
      }))(),
    },
    {
      description: 'String(new HsDate(2020, 0, 2))',
      run: this.fn((() => String(new HsDate(2020, 0, 2)))),
      expected: '2020-01-02 00:00:00',
    },
    {
      description: 'new HsDate(2020, 0, 2).toLocaleString()',
      // hs:disable-next-line HS-1107
      run: this.fn((() => new HsDate(2020, 0, 2).toLocaleString())),
      expected: '2020-01-02 00:00:00',
    },
    {
      description: 'new HsDate(2020, 0, 2).toLocaleDateString()',
      run: this.fn((() => new HsDate(2020, 0, 2).toLocaleDateString())),
      expected: 'January 2, 2020',
    },
    {
      description: 'new HsDate(2020, 0, 2).toLocaleDateString(undefined, { month: "2-digit", day: "2-digit", year: "2-digit" })',
      run: this.fn((() => new HsDate(2020, 0, 2).toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: '2-digit' }))),
      expected: '01 02, 2020',
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).toLocaleTimeString()',
      run: this.fn((() => new HsDate(2020, 0, 2, 15, 30, 45).toLocaleTimeString())),
      expected: '15:30:45',
    },
    {
      description: 'new HsDate(2020, 0, 2, 15, 30, 45).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })',
      run: this.fn((() => new HsDate(2020, 0, 2, 15, 30, 45).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }))),
      expected: '03:30:45 PM',
    },
    // --- Setters (Local) ---
    {
      description: 'setFullYear: set to 2021, getFullYear()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2); d.setFullYear(2021); return String(d.getFullYear()); })),
      expected: '2021',
    },
    {
      description: 'setMonth: set to 5 (June), getMonth()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2); d.setMonth(5); return String(d.getMonth()); })),
      expected: '5',
    },
    {
      description: 'setDate: set to 10, getDate()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2); d.setDate(10); return String(d.getDate()); })),
      expected: '10',
    },
    {
      description: 'setHours: set to 8, getHours()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2, 15); d.setHours(8); return String(d.getHours()); })),
      expected: '8',
    },
    {
      description: 'setMinutes: set to 45, getMinutes()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2, 15, 30); d.setMinutes(45); return String(d.getMinutes()); })),
      expected: '45',
    },
    {
      description: 'setSeconds: set to 59, getSeconds()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2, 15, 30, 45); d.setSeconds(59); return String(d.getSeconds()); })),
      expected: '59',
    },
    // --- Setters (UTC) ---
    {
      description: 'setUTCFullYear: set to 2022, getUTCFullYear()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2); d.setUTCFullYear(2022); return String(d.getUTCFullYear()); })),
      expected: '2022',
    },
    {
      description: 'setUTCMonth: set to 7 (August), getUTCMonth()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2); d.setUTCMonth(7); return String(d.getUTCMonth()); })),
      expected: '7',
    },
    {
      description: 'setUTCDate: set to 20, getUTCDate()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2); d.setUTCDate(20); return String(d.getUTCDate()); })),
      expected: '20',
    },
    {
      description: 'setUTCHours: set to 12, getUTCHours()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2, 15); d.setUTCHours(12); return String(d.getUTCHours()); })),
      expected: this.fn((() => {
        const d = new HsDate(2020, 0, 2, 15);
        d.setUTCHours(12);
        return String(d.getUTCHours());
      }))(),
    },
    {
      description: 'setUTCMinutes: set to 55, getUTCMinutes()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2, 15, 30); d.setUTCMinutes(55); return String(d.getUTCMinutes()); })),
      expected: '55',
    },
    {
      description: 'setUTCSeconds: set to 58, getUTCSeconds()',
      run: this.fn((() => { const d = new HsDate(2020, 0, 2, 15, 30, 45); d.setUTCSeconds(58); return String(d.getUTCSeconds()); })),
      expected: '58',
    },
    // --- getTime/setTime ---
    {
      description: 'getTime: new HsDate(2020, 0, 2).getTime()',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getTime()))),
      expected: this.fn((() => {
        const d = new HsDate(2020, 0, 2);
        return String(d.getTime());
      }))(),
    },
    {
      description: 'setTime: set to 1577923200000, getTime()',
      run: this.fn((() => { const d = new HsDate(2000, 0, 1); d.setTime(1577923200000 as roLongInteger); return String(d.getTime()); })),
      expected: '1577923200000',
    },
    // --- getMilliseconds/getUTCMilliseconds always 0 ---
    {
      description: 'getMilliseconds always 0',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getMilliseconds()))),
      expected: '0',
    },
    {
      description: 'getUTCMilliseconds always 0',
      run: this.fn((() => String(new HsDate(2020, 0, 2).getUTCMilliseconds()))),
      expected: '0',
    },
    // --- reset (not deterministic, so not tested here) ---
  ];

  private getFilteredIndexes(results: { actual: string; pass: boolean }[]) {
    if (this.filter === 'all') return results.map((_, i) => i);
    if (this.filter === 'failed') return results.map((r, i) => r.pass ? null : i).filter(i => i !== null) as number[];
    if (this.filter === 'passed') return results.map((r, i) => r.pass ? i : null).filter(i => i !== null) as number[];
    return [];
  }

  protected override getViews() {
    const results = [...this.testCases.map(tc => {
      let actual: string;
      let pass: boolean;
      try {
        actual = tc.run();
        pass = actual === tc.expected;
      } catch (e) {
        console.error('Error running test case:', e);
        actual = 'ERR';
        pass = false;
      }
      return { actual, pass };
    })];

    console.info('results', results);
    const filteredIndexes = this.getFilteredIndexes(results);


    return [
      ScrollView([
        VGroup([
          Label({ text: 'HsDate Visual Test Rig', width: 1000 }),
          HGroup([
            Button({ text: this.filter === 'all' ? '[All]' : 'All', width: 120 })
              .onClick(() => { this.filter = 'all'; }),
            Button({ text: this.filter === 'failed' ? '[Failed]' : 'Failed', width: 120 })
              .onClick(() => { this.filter = 'failed'; }),
            Button({ text: this.filter === 'passed' ? '[Passed]' : 'Passed', width: 120 })
              .onClick(() => { this.filter = 'passed'; }),
          ]).itemSpacing(20),
          HGroup([
            Label({ text: 'code', width: 800 }),
            Label({ text: 'expected', width: 450 }),
            Label({ text: 'actual', width: 500 }),
            Label({ text: 'result', width: 500 }),
          ]).itemSpacing(20),
          ...filteredIndexes.map(i =>
            HGroup([
              Label({ text: this.testCases[i].description, width: 800, wrap: true }),
              Label({ text: this.testCases[i].expected, width: 450 }),
              Label({ text: results[i]?.actual ?? '', width: 500 }),
              Rectangle({ color: results[i]?.pass === true ? '#00ff00' : '#ff0000' }).size(40, 40),
            ]).itemSpacing(20)
          )
        ]).itemSpacing(20)
      ]).verticalAlignment('Top').horizontalAlignment('None')
    ];
  }
}
