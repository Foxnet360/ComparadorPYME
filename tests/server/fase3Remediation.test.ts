import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const mockRows = vi.hoisted(() => ({
  daasRows: [
    { insurer_name: 'SURA', price_annual: 10_000_000, currency: 'COP' },
    { insurer_name: 'CHUBB', price_annual: 5_000, currency: 'USD' },
  ],
}));

vi.mock('../../server/src/config/database', () => ({
  supabase: {
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          gte: vi.fn(async () => ({
            data: table === 'daas_market_snapshots' ? mockRows.daasRows : [],
            error: null,
          })),
        })),
      })),
      upsert: vi.fn(async () => ({ data: null, error: null })),
      insert: vi.fn(async () => ({ data: null, error: null })),
    })),
    rpc: vi.fn(async () => ({ data: null, error: { message: 'rpc disabled in unit test' } })),
  },
}));

import { getDomainIvaRate } from '../../server/src/shared/domainTaxRates';
import { extractPremiumBreakdown } from '../../server/src/services/premiumExtractor';
import { parseDeductible } from '../../server/src/services/unifiedComparison/flatTableParser';
import { mergeComparisonResults } from '../../server/src/services/unifiedComparison/incrementalMerge';
import { matrixRowsToComparisonReport } from '../../server/src/services/unifiedComparison/reportBuilderService';
import { analyticsAggregationService } from '../../server/src/services/analyticsAggregationService';
import type { MatrixRow } from '../../server/src/types';

describe('Fase 3 Remediation (F3-T1, F3-T2, F3-T3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('F3-T2: getDomainIvaRate returns 5% for salud, 0% for vida_grupo, and 19% default', () => {
    expect(getDomainIvaRate('salud')).toBe(0.05);
    expect(getDomainIvaRate('vida_grupo')).toBe(0);
    expect(getDomainIvaRate('pyme')).toBe(0.19);
    expect(extractPremiumBreakdown({ netPremium: 1_000_000 }, 'salud').totalPayable).toBe(
      1_050_000
    );
  });

  it('F3-T2: parseDeductible captures USD currency instead of dropping it', () => {
    const fixedUsd = parseDeductible('US$ 500 USD');
    expect(fixedUsd.currency).toBe('USD');
    expect(fixedUsd.minimum).toBe(500);

    const minUsd = parseDeductible('10% min 1.000 USD');
    expect(minUsd.currency).toBe('USD');
    expect(minUsd.minimum).toBe(1000);
  });

  it('F3-T1: mergeComparisonResults preserves leading baseline column without truncating last quote', () => {
    const existing = {
      quotes: [{ insurerName: 'SURA', priceAnnual: 1_000_000, coverages: [], score: 80 }],
      matrix: [
        {
          id: 'h1',
          type: 'header',
          sectionId: 1,
          label: 'Amparos',
          cells: [
            { value: 'Póliza Actual', isExcluded: false, isWinner: false, isBaseline: true },
            { value: 'SURA', isExcluded: false, isWinner: false },
          ],
        },
        {
          id: 'r1',
          type: 'data',
          sectionId: 1,
          label: 'Incendio',
          cells: [
            { value: '$100M', isExcluded: false, isWinner: false, isBaseline: true },
            { value: '$120M', isExcluded: false, isWinner: false },
          ],
        },
      ],
      recommendation: 'Initial',
      marketAnalysis: '',
      deductibleComparison: [],
      timestamp: '',
      analysisVersion: '3.0',
    };

    const incoming = {
      quotes: [{ insurerName: 'ALLIANZ', priceAnnual: 950_000, coverages: [], score: 85 }],
      matrix: [
        {
          id: 'h1',
          type: 'header',
          sectionId: 1,
          label: 'Amparos',
          cells: [{ value: 'ALLIANZ', isExcluded: false, isWinner: false }],
        },
        {
          id: 'r1',
          type: 'data',
          sectionId: 1,
          label: 'Incendio',
          cells: [{ value: '$150M', isExcluded: false, isWinner: false }],
        },
      ],
      recommendation: '',
      marketAnalysis: '',
      deductibleComparison: [],
      timestamp: '',
      analysisVersion: '3.0',
    };

    const merged = mergeComparisonResults(existing as never, incoming as never);
    const dataRow = (merged.matrix as MatrixRow[]).find((r) => r.id === 'r1');
    expect(dataRow?.cells).toHaveLength(3);
    expect(dataRow?.cells[0]?.isBaseline).toBe(true);
    expect(dataRow?.cells[1]?.value).toBe('$120M');
    expect(dataRow?.cells[2]?.value).toBe('$150M');
  });

  it('F3-T1 & F3-T3: matrixRowsToComparisonReport offsets baseline column and excludes failed $0 quote as winner', async () => {
    const matrix: MatrixRow[] = [
      {
        id: 'header_1',
        type: 'header',
        sectionId: 1,
        label: 'Coberturas',
        cells: [
          { value: 'SURA (Póliza Actual)', isExcluded: false, isWinner: false, isBaseline: true },
          { value: 'ALLIANZ', isExcluded: false, isWinner: false },
          { value: 'SBS', isExcluded: false, isWinner: false },
        ],
      },
      {
        id: 'cov_1',
        type: 'data',
        sectionId: 1,
        label: 'Incendio',
        cells: [
          { value: '$100.000.000', isExcluded: false, isWinner: false, isBaseline: true },
          { value: '$120.000.000', isExcluded: false, isWinner: false },
          { value: 'No incluido', isExcluded: true, isWinner: false },
        ],
      },
      {
        id: 'premium_total',
        type: 'data',
        sectionId: 100,
        label: 'Total a Pagar',
        cells: [
          { value: '$2.000.000', isExcluded: false, isWinner: false, isBaseline: true },
          { value: '$1.800.000', isExcluded: false, isWinner: false },
          { value: '$0', isExcluded: true, isWinner: false },
        ],
      },
    ];

    const files = [
      { originalname: 'ALLIANZ.pdf' },
      { originalname: 'SBS.pdf' },
    ] as Express.Multer.File[];

    const report = await matrixRowsToComparisonReport(matrix, files, { domain: 'salud' });
    const allianz = report.quotes.find((q) => q.insurerName === 'ALLIANZ');
    const sbs = report.quotes.find((q) => q.insurerName === 'SBS') as
      | ((typeof report.quotes)[number] & { isFailed?: boolean })
      | undefined;

    expect(allianz?.priceAnnual).toBe(1_800_000);
    // Salud 5% IVA: 1.800.000 / 1.05 = 1.714.286 -> IVA = 85.714
    expect(allianz?.financialBreakdown?.iva).toBe(85_714);
    expect(sbs?.isFailed).toBe(true);
    expect(sbs?.score).toBe(0);
    expect(report.recommendation).toContain('ALLIANZ');
  });

  it('F3-T3: getDaasMarketIndex fallback filters to COP rows and migration 040 removes total_score >= 85', async () => {
    const index = await analyticsAggregationService.getDaasMarketIndex('pyme', 6);
    expect(index.sampleSize).toBe(1);
    expect(index.avgPremiumAnnual).toBe(10_000_000);

    const mig040 = fs.readFileSync(
      path.join(
        __dirname,
        '../../server/supabase/migrations/040_fix_daas_currency_and_conversion.sql'
      ),
      'utf-8'
    );
    const mig040Code = mig040
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(mig040Code).toContain("COALESCE(UPPER(currency), 'COP') = 'COP'");
    expect(mig040Code).not.toContain('total_score >= 85');
  });
});
