import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../auth/rbac/rbac';
import { TenantTransaction } from '../core/database';
import { ZodPipe } from '../core/validation';
import { AI_CAPABILITIES } from './provider-registry';
import { ProviderSettingsService } from './provider-settings.service';

const credentialSchema = z.object({ provider: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(100), apiKey: z.string().trim().min(1).max(4096).optional() }).strict();
const rotateSchema = z.object({ apiKey: z.string().trim().min(1).max(4096) }).strict();
const modelSchema = z.object({ credentialId: z.string().uuid().optional(), provider: z.string().trim().min(1).max(80), model: z.string().trim().min(1).max(200), capabilities: z.array(z.enum(AI_CAPABILITIES)).min(1), embeddingDimension: z.literal(1024).optional(), enabled: z.boolean().optional() }).strict();
const modelPatchSchema = z.object({ enabled: z.boolean().optional(), approved: z.boolean().optional(), reindexRequired: z.boolean().optional() }).strict();
const settingsSchema = z.object({ aiEnabled: z.boolean().optional(), defaultLlmModelId: z.string().uuid().nullable().optional(), defaultEmbeddingModelId: z.string().uuid().nullable().optional() }).strict();

@Controller('ai')
export class ProviderSettingsController {
  constructor(private readonly tenantTx: TenantTransaction, private readonly configService: ProviderSettingsService) {}
  @Get('providers') @Permission('ai.settings.manage') providers() { return this.tenantTx.run(() => Promise.resolve(this.configService.providers())); }
  @Get('credentials') @Permission('ai.settings.manage') credentials() { return this.tenantTx.run(() => this.configService.listCredentials()); }
  @Post('credentials') @Permission('ai.settings.manage') createCredential(@Body(new ZodPipe(credentialSchema)) body: z.infer<typeof credentialSchema>) { return this.tenantTx.run(() => this.configService.createCredential(body)); }
  @Post('credentials/:id/verify') @Permission('ai.settings.manage') verify(@Param('id', ParseUUIDPipe) id: string, @Query('modelId', new ParseUUIDPipe({ optional: true })) modelId?: string) { return this.tenantTx.run(() => this.configService.verifyCredential(id, modelId)); }
  @Post('credentials/:id/rotate') @Permission('ai.settings.manage') rotate(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(rotateSchema)) body: z.infer<typeof rotateSchema>) { return this.tenantTx.run(() => this.configService.rotateCredential(id, body.apiKey)); }
  @Post('credentials/:id/disable') @Permission('ai.settings.manage') disable(@Param('id', ParseUUIDPipe) id: string) { return this.tenantTx.run(() => this.configService.disableCredential(id)); }
  @Delete('credentials/:id') @Permission('ai.settings.manage') remove(@Param('id', ParseUUIDPipe) id: string) { return this.tenantTx.run(() => this.configService.removeCredential(id)); }
  @Get('models') @Permission('ai.settings.manage') models() { return this.tenantTx.run(() => this.configService.listModels()); }
  @Post('models') @Permission('ai.settings.manage') createModel(@Body(new ZodPipe(modelSchema)) body: z.infer<typeof modelSchema>) { return this.tenantTx.run(() => this.configService.createModel(body)); }
  @Patch('models/:id') @Permission('ai.settings.manage') updateModel(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(modelPatchSchema)) body: z.infer<typeof modelPatchSchema>) { return this.tenantTx.run(() => this.configService.updateModel(id, body)); }
  @Get('settings') @Permission('ai.settings.manage') settings() { return this.tenantTx.run(() => this.configService.settings()); }
  @Patch('settings') @Permission('ai.settings.manage') updateSettings(@Body(new ZodPipe(settingsSchema)) body: z.infer<typeof settingsSchema>) { return this.tenantTx.run(() => this.configService.updateSettings(body)); }
}

@Module({ controllers: [ProviderSettingsController], providers: [ProviderSettingsService], exports: [ProviderSettingsService] })
export class ProviderSettingsModule {}
