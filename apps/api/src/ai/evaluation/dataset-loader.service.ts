/**
 * Dataset Loader Service (FX-18; docs/09-ai/AI_EVALUATION.md).
 * Loads, validates and filters the 7 standardized evaluation datasets.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import {
  DATASET_NAMES,
  DATASET_TARGET_SIZES,
  DATASET_TO_CATEGORY,
  CATEGORY_TO_DATASET,
  DatasetName,
  EvalCategory,
  EvalItem,
  evalItemSchema,
} from './evaluation.types';
import { AppError } from '../../core/errors';

@Injectable()
export class DatasetLoaderService {
  private readonly log = new Logger(DatasetLoaderService.name);

  /**
   * Resolves the evals/ directory relative to repo root or provided path.
   */
  resolveEvalsDir(customDir?: string): string {
    if (customDir) {
      return customDir;
    }
    // Attempt standard locations: repo root /evals or current working dir /evals
    const candidates = [
      resolve(process.cwd(), 'evals'),
      resolve(process.cwd(), '../../evals'),
      resolve(__dirname, '../../../../../evals'),
      resolve(__dirname, '../../../../evals'),
    ];

    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }

    return resolve(process.cwd(), 'evals');
  }

  /**
   * Loads a specific dataset by name.
   */
  loadDataset(name: DatasetName, customDir?: string): EvalItem[] {
    const dir = this.resolveEvalsDir(customDir);
    const filePath = resolve(dir, `${name}.json`);

    if (!existsSync(filePath)) {
      throw new AppError(404, 'DATASET_NOT_FOUND', {
        detail: `Evaluation dataset ${name} not found at ${filePath}`,
      });
    }

    let parsed: unknown;
    try {
      const raw = readFileSync(filePath, 'utf8');
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new AppError(422, 'MALFORMED_DATASET', {
        detail: `Failed to parse evaluation dataset ${name}: ${(err as Error).message}`,
      });
    }

    if (!Array.isArray(parsed)) {
      throw new AppError(422, 'INVALID_DATASET_STRUCTURE', {
        detail: `Dataset ${name} root must be an array of evaluation items`,
      });
    }

    const items: EvalItem[] = [];
    for (const [index, item] of parsed.entries()) {
      const validation = evalItemSchema.safeParse(item);
      if (!validation.success) {
        this.log.warn(`Dataset ${name} item [${index}] schema invalid: ${validation.error.message}`);
        throw new AppError(422, 'INVALID_DATASET_ITEM', {
          detail: `Dataset ${name} item [${index}] failed schema validation: ${validation.error.message}`,
        });
      }
      items.push(validation.data);
    }

    return items;
  }

  /**
   * Loads all datasets, optionally filtered by category or dataset name.
   */
  loadAll(options?: {
    categories?: EvalCategory[];
    datasets?: DatasetName[];
    customDir?: string;
  }): Map<DatasetName, EvalItem[]> {
    const results = new Map<DatasetName, EvalItem[]>();

    const targetDatasets: DatasetName[] = options?.datasets && options.datasets.length > 0
      ? options.datasets
      : options?.categories && options.categories.length > 0
      ? options.categories.map((c) => CATEGORY_TO_DATASET[c])
      : [...DATASET_NAMES];

    for (const name of targetDatasets) {
      try {
        const items = this.loadDataset(name, options?.customDir);
        results.set(name, items);
      } catch (err) {
        this.log.error(`Could not load dataset ${name}: ${(err as Error).message}`);
        throw err;
      }
    }

    return results;
  }

  /**
   * Validates dataset completeness against documented target sizes (60/50/60/40/30/25/40).
   */
  validateCompleteness(loaded: Map<DatasetName, EvalItem[]>): {
    complete: boolean;
    totalLoaded: number;
    discrepancies: Array<{ dataset: DatasetName; expected: number; actual: number }>;
  } {
    let complete = true;
    let totalLoaded = 0;
    const discrepancies: Array<{ dataset: DatasetName; expected: number; actual: number }> = [];

    for (const [dataset, expected] of Object.entries(DATASET_TARGET_SIZES) as Array<[DatasetName, number]>) {
      const actual = loaded.get(dataset)?.length ?? 0;
      totalLoaded += actual;
      if (actual !== expected) {
        complete = false;
        discrepancies.push({ dataset, expected, actual });
      }
    }

    return { complete, totalLoaded, discrepancies };
  }
}
