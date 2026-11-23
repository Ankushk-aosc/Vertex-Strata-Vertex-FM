import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { IdentityService } from './identity.service';
import { JwtVerifier } from './jwt-verifier';
import { KeycloakAdmin } from './keycloak-admin';
import { MeController } from './me.controller';

/** Authentication (VX-004): Keycloak JWTs, server-side membership and role resolution, /me. */
@Module({
  providers: [JwtVerifier, IdentityService, KeycloakAdmin, { provide: APP_GUARD, useClass: AuthGuard }],
  controllers: [MeController],
  exports: [IdentityService],
})
export class AuthModule {}
