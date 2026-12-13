import { describe, expect, it } from 'vitest';

import {
  detectLinkage,
  parseLines,
  parseNumber,
  parseTable,
} from './bankFileParser';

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
});
