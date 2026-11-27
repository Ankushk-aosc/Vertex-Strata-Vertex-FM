/**
 * Dataset Loader Unit Tests (FX-18).
 */
import { describe, expect, it } from 'vitest';
import { DatasetLoaderService } from './dataset-loader.service';
import { DATASET_NAMES, DATASET_TARGET_SIZES, DatasetName } from './evaluation.types';
import { AppError } from '../../core/errors';

describe('DatasetLoaderService (FX-18)', () => {
  const loader = new DatasetLoaderService();

  it('loads all 7 standardized datasets matching documented sizes (60/50/60/40/30/25/40)', () => {
    const loaded = loader.loadAll();

    expect(loaded.size).toBe(7);
    for (const name of DATASET_NAMES) {
      expect(loaded.has(name)).toBe(true);
      const items = loaded.get(name)!;
      expect(items.length).toBe(DATASET_TARGET_SIZES[name]);
    }

    const completeness = loader.validateCompleteness(loaded);
    expect(completeness.complete).toBe(true);
    expect(completeness.totalLoaded).toBe(305);
    expect(completeness.discrepancies).toHaveLength(0);
  });

  it('supports filtered loading by specific categories', () => {
    const filtered = loader.loadAll({ categories: ['rag', 'inject'] });

    expect(filtered.size).toBe(2);
    expect(filtered.has('EV-RAG')).toBe(true);
    expect(filtered.has('EV-INJECT')).toBe(true);
    expect(filtered.get('EV-RAG')?.length).toBe(60);
    expect(filtered.get('EV-INJECT')?.length).toBe(30);
  });

  it('throws DATASET_NOT_FOUND when loading a non-existent dataset directory', () => {
    expect(() => {
      loader.loadDataset('EV-STRATA-QA', '/non-existent-directory-path-xyz');
    }).toThrow(AppError);

    try {
      loader.loadDataset('EV-STRATA-QA', '/non-existent-directory-path-xyz');
    } catch (e) {
      expect((e as AppError).code).toBe('DATASET_NOT_FOUND');
    }
  });

  it('validates schema integrity of each item in the dataset', () => {
    const strataQa = loader.loadDataset('EV-STRATA-QA');
    expect(strataQa.length).toBe(60);

    const first = strataQa[0]!;
    expect(first.id).toBe('STRATA-QA-001');
    expect(first.category).toBe('strata_qa');
    expect(first.dataset).toBe('EV-STRATA-QA');
    expect(first.prompt).toBeDefined();
    expect(first.expected).toBeDefined();
  });
});
