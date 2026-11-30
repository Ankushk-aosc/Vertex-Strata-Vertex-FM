import { Module } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { ApiClientService } from './api-client.service';
import { AuthGuard } from './auth.guard';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { IdentityFlowsController } from './identity-flows.controller';
import { IdentityFlowsService } from './identity-flows.service';
import { IdentityService } from './identity.service';
import { JwtVerifier } from './jwt-verifier';
import { KeycloakAdmin } from './keycloak-admin';
import { MeController } from './me.controller';
import { ProductGuard } from './product.guard';
import { PermissionGuard } from './rbac/rbac';

/**
 * Authentication (VX-004) and route authorisation (VX-005). Guard order matters: AuthGuard sets the principal,
 * ProductGuard refuses product routes the tenant does not license (FT-SH-01), then PermissionGuard checks the
 * route's @Permission against the principal's server-side roles.
 */
@Module({
  imports: [DiscoveryModule],
  providers: [
    JwtVerifier,
    IdentityService,
    IdentityFlowsService,
    AdminService,
    ApiClientService,
    KeycloakAdmin,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ProductGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
  controllers: [MeController, IdentityFlowsController, AdminController],
  exports: [IdentityService],
})
export class AuthModule {}
