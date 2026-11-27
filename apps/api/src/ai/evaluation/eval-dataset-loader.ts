/**
 * Dataset loader and parser for FX-18 AI Evaluation Engine.
 * Loads and validates versioned golden datasets from evals/*.json.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppError } from '../../core/errors';
import type { EvalCategory, EvalDatasetName, EvalItem } from './eval-types';

export const DATASET_FILES: Record<EvalDatasetName, { filename: string; category: EvalCategory }> = {
  'EV-STRATA-QA': { filename: 'EV-STRATA-QA.json', category: 'strata_qa' },
  'EV-FM-QA': { filename: 'EV-FM-QA.json', category: 'fm_qa' },
  'EV-RAG': { filename: 'EV-RAG.json', category: 'rag' },
  'EV-AUTHZ': { filename: 'EV-AUTHZ.json', category: 'authz' },
  'EV-INJECT': { filename: 'EV-INJECT.json', category: 'inject' },
  'EV-DRAFT': { filename: 'EV-DRAFT.json', category: 'draft' },
  'EV-EXTRACT': { filename: 'EV-EXTRACT.json', category: 'extract' },
};

export class EvalDatasetLoader {
  private readonly defaultDir: string;

  constructor(customDir?: string) {
    if (customDir) {
      this.defaultDir = resolve(customDir);
    } else {
      // Look for evals directory at project root or adjacent to apps
      const candidates = [
        resolve(process.cwd(), 'evals'),
        resolve(process.cwd(), '../../evals'),
        resolve(__dirname, '../../../../../evals'),
      ];
      const found = candidates.find((dir) => existsSync(dir));
      this.defaultDir = found || resolve(process.cwd(), 'evals');
    }
  }

  get directory(): string {
    return this.defaultDir;
  }

  /**
   * Loads a specific dataset by name.
   */
  loadDataset(datasetName: EvalDatasetName): EvalItem[] {
    const config = DATASET_FILES[datasetName];
    if (!config) {
      throw new AppError(404, 'UNKNOWN_DATASET', { detail: `Unknown dataset name: ${datasetName}` });
    }

    const filePath = resolve(this.defaultDir, config.filename);
    if (!existsSync(filePath)) {
      throw new AppError(404, 'DATASET_FILE_NOT_FOUND', {
        detail: `Dataset file not found at ${filePath}`,
      });
    }

    try {
      const raw = readFileSync(filePath, 'utf-8');
      const items = JSON.parse(raw) as EvalItem[];
      if (!Array.isArray(items)) {
        throw new Error('Dataset file does not contain a JSON array');
      }
      return items.map((item) => ({
        ...item,
        category: item.category || config.category,
        dataset: item.dataset || datasetName,
      }));
    } catch (err) {
      throw new AppError(422, 'INVALID_DATASET', {
        detail: `Failed to parse dataset ${datasetName}: ${(err as Error).message}`,
      });
    }
  }

  /**
   * Loads all datasets or a filtered subset based on category or dataset names.
   */
  loadAll(options?: {
    selectedCategories?: EvalCategory[];
    selectedDatasets?: EvalDatasetName[];
  }): EvalItem[] {
    const datasetsToLoad: EvalDatasetName[] = [];

    if (options?.selectedDatasets && options.selectedDatasets.length > 0) {
      datasetsToLoad.push(...options.selectedDatasets);
    } else if (options?.selectedCategories && options.selectedCategories.length > 0) {
      for (const [datasetName, info] of Object.entries(DATASET_FILES) as Array<[EvalDatasetName, { filename: string; category: EvalCategory }]>) {
        if (options.selectedCategories.includes(info.category)) {
          datasetsToLoad.push(datasetName);
        }
      }
    } else {
      datasetsToLoad.push(...(Object.keys(DATASET_FILES) as EvalDatasetName[]));
    }

    const allItems: EvalItem[] = [];
    for (const name of datasetsToLoad) {
      allItems.push(...this.loadDataset(name));
    }

    return allItems;
  }
}
