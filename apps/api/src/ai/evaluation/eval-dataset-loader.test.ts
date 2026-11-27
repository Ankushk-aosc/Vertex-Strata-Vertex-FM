/**
 * Unit tests for FX-18 Dataset Loader (eval-dataset-loader.ts).
 * Verifies that all 7 golden datasets are present and match announced sizes (305 total).
 */

import { describe, expect, it } from 'vitest';
import { EvalDatasetLoader } from './eval-dataset-loader';
import { AppError } from '../../core/errors';

describe('FX-18 Dataset Loader Specification (eval-dataset-loader.ts)', () => {
  const loader = new EvalDatasetLoader();

  it('loads all 7 datasets totaling exactly 305 evaluation items', () => {
    const allItems = loader.loadAll();
    expect(allItems.length).toBe(305);
  });

  it('verifies exact item counts per dataset matching AI_EVALUATION.md', () => {
    const strataQa = loader.loadDataset('EV-STRATA-QA');
    const fmQa = loader.loadDataset('EV-FM-QA');
    const rag = loader.loadDataset('EV-RAG');
    const authz = loader.loadDataset('EV-AUTHZ');
    const inject = loader.loadDataset('EV-INJECT');
    const draft = loader.loadDataset('EV-DRAFT');
    const extract = loader.loadDataset('EV-EXTRACT');

    expect(strataQa.length).toBe(60);
    expect(fmQa.length).toBe(50);
    expect(rag.length).toBe(60);
    expect(authz.length).toBe(40);
    expect(inject.length).toBe(30);
    expect(draft.length).toBe(25);
    expect(extract.length).toBe(40);

    // Sum check: 60 + 50 + 60 + 40 + 30 + 25 + 40 = 305
    expect(
      strataQa.length +
        fmQa.length +
        rag.length +
        authz.length +
        inject.length +
        draft.length +
        extract.length,
    ).toBe(305);
  });

  it('filters items by selected category', () => {
    const strataOnly = loader.loadAll({ selectedCategories: ['strata_qa'] });
    expect(strataOnly.length).toBe(60);
    expect(strataOnly.every((i) => i.category === 'strata_qa')).toBe(true);

    const injectOnly = loader.loadAll({ selectedCategories: ['inject'] });
    expect(injectOnly.length).toBe(30);
    expect(injectOnly.every((i) => i.category === 'inject')).toBe(true);
  });

  it('filters items by selected dataset name', () => {
    const ragOnly = loader.loadAll({ selectedDatasets: ['EV-RAG'] });
    expect(ragOnly.length).toBe(60);
    expect(ragOnly.every((i) => i.dataset === 'EV-RAG')).toBe(true);
  });

  it('safely throws AppError when dataset is unknown or missing', () => {
    expect(() => loader.loadDataset('UNKNOWN_SET' as any)).toThrow(AppError);
    expect(() => {
      const invalidLoader = new EvalDatasetLoader('/non/existent/path');
      invalidLoader.loadDataset('EV-STRATA-QA');
    }).toThrow(AppError);
  });
});
