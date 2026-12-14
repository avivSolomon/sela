import { describe, expect, it } from 'vitest';

import {
  detectLinkage,
  findPrime,
  parseApproval,
  parseLines,
  parseNumber,
  parsePdfRows,
  parseTable,
} from './bankFileParser';
import type { PdfItem, PdfRow } from './bankFileParser';

// Synthetic principle-approval pages in the uniform layout: [x, width, text]
// per item, right to left; amounts and rates are made up.
function page(lines: [number, number, string][][], pageNumber = 1): PdfRow[] {
  return lines.map(items => ({
    page: pageNumber,
    items: items.map(([x, w, str]): PdfItem => ({ x, w, str })),
  }));
}

describe('bank file parser', () => {
  it('detects linkage types from Hebrew labels', () => {
    expect(detectLinkage('פריים')).toBe('prime');
    expect(detectLinkage('קבועה צמודה')).toBe('cpi');
    expect(detectLinkage('ק"צ')).toBe('cpi');
    expect(detectLinkage('קבועה לא צמודה')).toBe('fixed');
    expect(detectLinkage('קל"צ')).toBe('fixed');
  });

  it('parses formatted numbers', () => {
    expect(parseNumber('₪ 1,234,567.50')).toBe(1234567.5);
    expect(parseNumber('3.25%')).toBe(3.25);
    expect(parseNumber('-0.5')).toBe(-0.5);
    expect(parseNumber('')).toBeNull();
  });

  it('reads a table with a Hebrew header row', () => {
    const rows = [
      ['דוח יתרות משכנתא', null, null, null, null, null],
      ['ריבית פריים: 4.75%', null, null, null, null, null],
      [
        'שם מסלול',
        'סוג הצמדה',
        'יתרת קרן',
        'ריבית',
        'חודשים נותרו',
        'תשלום חודשי',
      ],
      ['מסלול 1', 'פריים', '400,000', 'P-0.5', 300, '2,388'],
      ['מסלול 2', 'קבועה צמודה', 350000, 3.2, 300, 1697],
      ['מסלול 3', 'קבועה לא צמודה', 250000, '4.5%', 240, 1582],
      ['סה"כ', null, 1000000, null, null, 5667],
    ];
    const result = parseTable(rows);
    expect(result.prime).toBe(4.75);
    expect(result.tracks).toHaveLength(3);
    expect(result.tracks[0]).toMatchObject({
      linkage: 'prime',
      principal: 400000,
      annualRate: -0.5,
      years: 25,
    });
    expect(result.tracks[1]).toMatchObject({ linkage: 'cpi', annualRate: 3.2 });
    expect(result.tracks[2]).toMatchObject({
      linkage: 'fixed',
      annualRate: 4.5,
      years: 20,
    });
  });

  it('converts an absolute prime rate into a spread', () => {
    const rows = [
      ['מסלול', 'יתרה', 'ריבית', 'שנים'],
      ['פריים', 500000, 4.25, 25],
    ];
    expect(parseTable(rows, 4.75).tracks[0].annualRate).toBe(-0.5);
  });

  it('mines free text lines (PDF fallback)', () => {
    const result = parseLines([
      'בנק לדוגמה — דוח יתרות',
      'מסלול פריים יתרה 400,000 ריבית P-0.5 300 חודשים',
      'קבועה צמודה 350,000 3.2% 300',
      'שורה ללא נתונים',
    ]);
    expect(result.tracks).toHaveLength(2);
    expect(result.tracks[0]).toMatchObject({
      linkage: 'prime',
      principal: 400000,
      annualRate: -0.5,
      years: 25,
    });
    expect(result.tracks[1]).toMatchObject({
      linkage: 'cpi',
      principal: 350000,
      annualRate: 3.2,
    });
  });

  describe('principle approval (אישור עקרוני)', () => {
    // labels wrap over several lines; base rate and margin sit on the line
    // under their caption; the nominal rate is on its own line
    const splitLabels = page([
      [[260, 47, 'סל אחיד 2']],
      [
        [382, 37, 'מסלול 1'],
        [280, 37, 'מסלול 2'],
        [178, 37, 'מסלול 3'],
        [83, 24, 'סה"כ'],
      ],
      [
        [470, 49, 'שם הלוואה'],
        [365, 71, 'קבועה לא צמודה'],
        [254, 89, 'משתנה פריים )פריים'],
        [153, 87, 'משתנה צמודה, כל 5'],
      ],
      [
        [276, 44, 'דיור- דיור('],
        [154, 86, 'שנים, על בסיס אג"ח'],
      ],
      [
        [463, 56, 'סכום הלוואה'],
        [372, 55, '400,000.00'],
        [270, 55, '300,000.00'],
        [168, 55, '300,000.00'],
        [72, 43, '1000000'],
      ],
      [[500, 19, 'ב-₪']],
      [
        [488, 31, 'תקופת'],
        [390, 18, '300'],
        [288, 18, '300'],
        [186, 18, '240'],
      ],
      [[472, 47, ')בחודשים(']],
      [
        [465, 54, 'שיעור ריבית'],
        [387, 49, 'מתואמת %'],
        [364, 21, '5.11'],
        [285, 49, 'מתואמת %'],
        [262, 21, '5.43'],
        [183, 49, 'מתואמת %'],
        [160, 21, '2.28'],
      ],
      [
        [489, 30, 'שנתית'],
        [385, 47, 'נומינלית %'],
        [368, 15, '5.0'],
        [283, 47, 'נומינלית %'],
        [266, 15, '5.3'],
        [184, 47, 'נומינלית %'],
        [161, 21, '2.26'],
      ],
      [
        [487, 32, 'בריבית'],
        [374, 51, 'ריבית בסיס:'],
        [272, 51, 'ריבית בסיס:'],
        [170, 51, 'ריבית בסיס:'],
      ],
      [
        [482, 37, 'משתנה:'],
        [395, 10, '%'],
        [296, 10, '%'],
        [289, 6, '6'],
        [199, 10, '%'],
        [183, 15, '1.9'],
      ],
      [
        [461, 58, 'מנגנון קביעת'],
        [366, 68, 'תוספת/הפחתה:'],
        [264, 68, 'תוספת/הפחתה:'],
        [162, 68, 'תוספת/הפחתה:'],
      ],
      [
        [487, 32, 'הריבית'],
        [403, 10, '%'],
        [387, 15, '5.0'],
        [303, 10, '%'],
        [283, 19, '-0.7'],
        [202, 10, '%'],
        [180, 21, '0.36'],
      ],
      [
        [464, 55, 'סכום ההחזר'],
        [379, 43, '2,338.36'],
        [277, 43, '1,665.88'],
        [175, 43, '1,512.10'],
        [73, 43, '5,516.34'],
      ],
      [[486, 33, 'החודשי']],
      [
        [464, 55, 'סכום ההחזר'],
        [379, 43, '2,400.00'],
        [277, 43, '1,900.00'],
        [175, 43, '2,600.00'],
        [73, 43, '6,900.00'],
      ],
      [[486, 33, 'החודשי הגבוה']],
    ]);

    it('reads every track of a basket by its column', () => {
      const [basket] = parseApproval(splitLabels);
      expect(basket.name).toBe('סל אחיד 2');
      expect(basket.tracks).toEqual([
        expect.objectContaining({
          linkage: 'fixed',
          principal: 400000,
          annualRate: 5,
          years: 25,
          payment: 2338.36,
        }),
        // a prime track keeps its margin
        expect.objectContaining({
          linkage: 'prime',
          principal: 300000,
          annualRate: -0.7,
          years: 25,
          payment: 1665.88,
        }),
        expect.objectContaining({
          linkage: 'cpi',
          principal: 300000,
          annualRate: 2.26,
          years: 20,
          payment: 1512.1,
        }),
      ]);
    });

    // numbered rows, labels on one line, the margin written as "0.6-פ"
    const numberedRows = (title: string, pageNumber: number) =>
      page(
        [
          [
            [473, 67, "אישור עקרוני א'"],
            [466, 5, '-'],
            [428, 35, title.replace(/ \d$/, '')],
            [421, 5, title.slice(-1)],
          ],
          [
            [315, 30, 'מסלול 1'],
            [231, 30, 'מסלול 2'],
            [66, 22, 'סה"כ'],
          ],
          [
            [533, 4, '1'],
            [469, 48, 'שם ההלוואה'],
            [293, 76, 'קבועה לא צמודה'],
            [226, 59, 'משתנה פריים'],
          ],
          [
            [533, 4, '2'],
            [439, 78, 'סכום ההלוואה )ש"ח('],
            [315, 54, '600,000.00'],
            [230, 54, '400,000.00'],
            [52, 65, '1,000,000.00'],
          ],
          [
            [533, 4, '3'],
            [421, 96, 'תקופת ההלוואה )חודשים('],
            [352, 16, '180'],
            [268, 16, '360'],
          ],
          [
            [533, 4, '4'],
            [435, 82, 'שיעור הריבית השנתית'],
            [337, 32, '4.600%'],
            [253, 32, '5.400%'],
          ],
          [
            [533, 4, '5'],
            [380, 137, 'בריבית משתנה: מנגנון קביעת הריבית'],
            [253, 32, '0.60-פ'],
          ],
          [
            [533, 4, '6'],
            [381, 136, 'סכום ההחזר החודשי )לחודש הראשון'],
            [325, 43, '4,623.37'],
            [241, 43, '2,246.13'],
            [73, 43, '6,869.50'],
          ],
          [
            [533, 4, '9'],
            [379, 138, 'סך כל הסכום הצפוי החזוי שישולם עד לסוף תקופת'],
            [304, 65, '832,206.60'],
            [220, 65, '808,606.80'],
          ],
        ],
        pageNumber,
      );

    it('reads a margin written as "0.60-פ" and offers the proposed basket first', () => {
      const result = parsePdfRows([
        // the summary page lists every basket on one line
        ...page([
          [
            [357, 47, 'סל אחיד 1'],
            [261, 47, 'סל אחיד 2'],
            [98, 12, 'סל'],
            [73, 22, 'מוצע'],
          ],
        ]),
        ...numberedRows('סל אחיד 1', 2),
        ...numberedRows('סל מוצע 1', 3).map((row, index) =>
          index === 0
            ? { ...row, items: [{ x: 98, w: 40, str: 'סל מוצע' }] }
            : row,
        ),
      ]);
      expect(result.baskets?.map(b => b.name)).toEqual([
        'סל אחיד 1',
        'סל מוצע',
      ]);
      expect(result.basketIndex).toBe(1);
      expect(result.tracks).toEqual([
        expect.objectContaining({
          linkage: 'fixed',
          principal: 600000,
          annualRate: 4.6,
          years: 15,
        }),
        // the total-cost row mentions "תקופת" too: the term still comes from
        // the term row
        expect.objectContaining({
          linkage: 'prime',
          principal: 400000,
          annualRate: -0.6,
          years: 30,
        }),
      ]);
      // an approval's prime is from the day it was issued: not used
      expect(result.prime).toBeUndefined();
    });

    it('reads a one-track basket and a margin written in words', () => {
      const [single] = parseApproval(
        page([
          [
            [233, 30, 'מסלול 1'],
            [95, 22, 'סה"כ'],
          ],
          [
            [469, 48, 'שם ההלוואה'],
            [240, 76, 'משתנה פריים'],
          ],
          [
            [439, 78, 'סכום ההלוואה )ש"ח('],
            [251, 65, '500,000.00'],
            [109, 65, '500,000.00'],
          ],
          [
            [421, 96, 'תקופת ההלוואה )חודשים('],
            [300, 16, '240'],
            [158, 16, '240'],
          ],
          [
            [478, 52, 'בריבית משתנה:'],
            [250, 24, 'הריבית'],
          ],
          [
            [489, 42, 'מנגנון קביעת'],
            [250, 29, 'הבסיסית'],
          ],
          [
            [507, 24, 'הריבית'],
            [235, 44, ')פריים( בניכוי'],
          ],
          [[250, 29, '0.450%']],
        ]),
      );
      expect(single.tracks).toEqual([
        expect.objectContaining({
          linkage: 'prime',
          principal: 500000,
          annualRate: -0.45,
          years: 20,
        }),
      ]);
    });
  });

  it('tells long labels from values when the total column is far away', () => {
    const [single] = parseApproval(
      page([
        [
          [315, 25, 'מסלול 1'],
          [66, 16, 'סה"כ'],
        ],
        [
          [469, 39, 'שם ההלוואה'],
          [300, 52, 'קבועה לא צמודה'],
        ],
        [
          [439, 65, 'סכום ההלוואה )ש"ח('],
          [315, 40, '900,000.00'],
        ],
        [
          [421, 81, 'תקופת ההלוואה )חודשים('],
          [340, 13, '300'],
        ],
        [
          [435, 70, 'שיעור הריבית השנתית'],
          [330, 27, '5.100%'],
        ],
        [
          [381, 114, 'סכום ההחזר החודשי )לחודש הראשון'],
          [325, 31, '5,314.00'],
        ],
      ]),
    );
    expect(single.tracks).toEqual([
      expect.objectContaining({
        principal: 900000,
        annualRate: 5.1,
        years: 25,
        payment: 5314,
      }),
    ]);
  });

  it('does not take the margin over the Bank of Israel rate for the prime', () => {
    expect(
      findPrime(['ריבית הפריים )ריבית בנק ישראל + 1.5%(  ללא']),
    ).toBeUndefined();
    expect(findPrime(['ריבית הפריים: 6%'])).toBe(6);
  });
});
