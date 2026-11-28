import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '../../auth/rbac/catalog.generated';
import { SEARCH_ENTITY_TYPES, SEARCH_PERMISSION, licensedEntityTypes } from './search.service';

describe('search scope & product filtering (VX-011)', () => {
  it('gives every entity type a read permission that exists in the RBAC catalogue (BRD SF-03)', () => {
    for (const t of SEARCH_ENTITY_TYPES) expect(PERMISSIONS).toContain(SEARCH_PERMISSION[t]);
  });

  it('filters entity types by licensed products', () => {
    expect(licensedEntityTypes(['strata'])).toEqual(['scheme', 'lot', 'contact', 'document']);
    expect(licensedEntityTypes(['fm'])).toEqual(['contact', 'property', 'asset', 'work_order', 'document']);
    expect(licensedEntityTypes(['strata'], ['scheme', 'work_order'])).toEqual(['scheme']);
  });
});
