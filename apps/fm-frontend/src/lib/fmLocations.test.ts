import { describe, expect, it } from 'vitest';
import { filterTree } from '../features/fm/LocationTree';
import { type LocationTreeNode } from './fmPropertiesApi';

const node = (id: string, name: string, children: LocationTreeNode[] = []): LocationTreeNode => ({ id, name, type: 'room', assetCount: 0, children });

describe('location tree filter', () => {
  const tree = [node('b', 'Main building', [node('f1', 'Level 1', [node('r1', 'Laundry'), node('r2', 'Plant Room')]), node('f2', 'Level 2')])];

  it('keeps matching spaces and the path that leads to them', () => {
    const out = filterTree(tree, 'plant');
    expect(out.map((n) => n.id)).toEqual(['b']);
    expect(out[0]!.children.map((n) => n.id)).toEqual(['f1']);
    expect(out[0]!.children[0]!.children.map((n) => n.id)).toEqual(['r2']);
  });

  it('returns the whole tree for an empty filter and nothing when nothing matches', () => {
    expect(filterTree(tree, '  ')).toBe(tree);
    expect(filterTree(tree, 'roof')).toEqual([]);
  });
});
