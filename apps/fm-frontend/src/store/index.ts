/**
 * Global State Store (Redux / Zustand / React State)
 */
export interface RootState {
  version: string;
}

export const initialRootState: RootState = {
  version: '1.0.0',
};
