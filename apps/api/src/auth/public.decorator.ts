import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'vertex:public';

/** Marks a route (or controller) as reachable without a token. Every other route requires a valid JWT. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
