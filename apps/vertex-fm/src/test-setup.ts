/**
 * Vitest setup for the FM app (same as the Strata app). Testing Library's findBy / waitFor give up after 1 s by default; with several
 * jsdom files rendering in parallel the first screen can take longer than that on a loaded machine, so the
 * tests flaked. This only lets them wait longer: every assertion is unchanged.
 */
import { configure } from '@testing-library/react';

configure({ asyncUtilTimeout: 5000 });
