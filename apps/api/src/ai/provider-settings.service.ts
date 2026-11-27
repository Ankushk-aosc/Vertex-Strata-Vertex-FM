import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { TenantTransaction } from '../core/database';
import { FieldCrypto } from '../core/field-crypto';
import { AppError, Errors } from '../core/errors';
import { type Tx } from '../core/request-context';
import { ChangeRecorder } from '../events/outbox.service';
import { AI_CAPABILITIES, type AiCapability, type AiProvider, type ResolvedCredential, providerFor, supportedProviders } from './provider-registry';
import type { ChatMessage } from './ai.gateway';

type CredentialRow = { id: string; provider: string; name: string; api_key_enc: Buffer | null; status: string; key_fingerprint: string | null; last_verified_at: Date | null; last_verification_error: string | null; rotated_at: Date | null; created_at: Date };
type ModelRow = { id: string; credential_id: string | null; provider: string; model: string; capabilities: string[]; embedding_dimension: number | null; enabled: boolean; approved: boolean; reindex_required: boolean };

const externalProvider = (provider: string) => provider !== 'mock';
const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex').slice(-12);

@Injectable()
export class ProviderSettingsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly crypto: FieldCrypto,
    private readonly changes: ChangeRecorder,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get tx(): Tx { return this.tenantTx.current(); }
  private get tenantId() { return this.tenantTx.currentTenantId(); }
  private context(id: string) { return `ai.provider_credentials:${this.tenantId}:${id}`; }

  providers() { return { providers: supportedProviders(), externalProvidersEnabled: this.config.AI_EXTERNAL_PROVIDERS_ENABLED }; }

  async listCredentials() {
    const rows = await this.tx.selectFrom('ai.provider_credentials').select(['id', 'provider', 'name', 'status', 'key_fingerprint', 'last_verified_at', 'last_verification_error', 'rotated_at', 'created_at']).orderBy('created_at').execute();
    return { items: rows.map((row) => this.credentialDto(row)) };
  }

  async createCredential(input: { provider: string; name: string; apiKey?: string }) {
    const adapter = providerFor(input.provider);
    if (!adapter) throw Errors.validation([{ path: '/provider', code: 'unsupported', message: 'Unsupported AI provider' }]);
    if (adapter.provider !== 'mock' && !input.apiKey) throw Errors.validation([{ path: '/apiKey', code: 'required', message: 'An API key is required for this provider' }]);
    if (adapter.provider === 'mock' && input.apiKey) throw Errors.validation([{ path: '/apiKey', code: 'not_allowed', message: 'The mock provider does not use an API key' }]);
    const id = randomUUID();
    const key = input.apiKey?.trim();
    const encrypted = key ? this.crypto.encrypt(key, this.context(id)) : null;
    await this.tx.insertInto('ai.provider_credentials').values({ id, tenant_id: this.tenantId, provider: adapter.provider, name: input.name, api_key_enc: encrypted, status: 'active', key_fingerprint: key ? fingerprint(key) : null }).execute();
    await this.changes.record(this.tx, { action: 'ai.credential.create', entityType: 'ai_provider_credential', entityId: id, after: { provider: adapter.provider, name: input.name, status: 'active' } }, { type: 'ai.credential.created', subject: { type: 'ai_provider_credential', id }, data: { credentialId: id, provider: adapter.provider } });
    return this.credentialDto({ id, provider: adapter.provider, name: input.name, status: 'active', key_fingerprint: key ? fingerprint(key) : null, last_verified_at: null, last_verification_error: null, rotated_at: null, created_at: new Date() });
  }

  async rotateCredential(id: string, apiKey: string) {
    const row = await this.credential(id);
    if (row.provider === 'mock') throw Errors.validation([{ path: '/apiKey', code: 'not_allowed', message: 'The mock provider does not use an API key' }]);
    const key = apiKey.trim();
    if (!key) throw Errors.validation([{ path: '/apiKey', code: 'required', message: 'An API key is required' }]);
    const status = row.status === 'disabled' ? 'disabled' : 'active';
    await this.tx.updateTable('ai.provider_credentials').set({ api_key_enc: this.crypto.encrypt(key, this.context(id)), key_fingerprint: fingerprint(key), status, last_verified_at: null, last_verification_error: null, rotated_at: new Date(), updated_at: new Date() }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'ai.credential.rotate', entityType: 'ai_provider_credential', entityId: id, before: { fingerprint: row.key_fingerprint }, after: { fingerprint: fingerprint(key) } }, { type: 'ai.credential.rotated', subject: { type: 'ai_provider_credential', id }, data: { credentialId: id } });
    return { id, status, keyFingerprint: fingerprint(key) };
  }

  async disableCredential(id: string) {
    const row = await this.credential(id);
    await this.tx.updateTable('ai.provider_credentials').set({ status: 'disabled', updated_at: new Date() }).where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'ai.credential.disable', entityType: 'ai_provider_credential', entityId: id, before: { status: row.status }, after: { status: 'disabled' } }, { type: 'ai.credential.disabled', subject: { type: 'ai_provider_credential', id }, data: { credentialId: id } });
    return { id, status: 'disabled' };
  }

  async verifyCredential(id: string, modelId?: string) {
    const row = await this.credential(id);
    if (externalProvider(row.provider) && !this.config.AI_EXTERNAL_PROVIDERS_ENABLED) throw new AppError(409, 'INVALID_STATE', { detail: 'External AI providers are pending D-15 approval' });
    if (row.status === 'disabled') throw new AppError(409, 'INVALID_STATE', { detail: 'The provider credential is disabled' });
    const adapter = providerFor(row.provider);
    if (!adapter) throw new AppError(409, 'INVALID_STATE', { detail: 'Credential provider is unavailable' });
    const model = modelId ? await this.model(modelId) : undefined;
    if (externalProvider(row.provider) && (!model || model.credential_id !== id || model.provider !== row.provider)) {
      throw Errors.validation([{ path: '/modelId', code: 'invalid', message: 'Select a model configured for this credential' }]);
    }
    const embeddingOnly = model?.capabilities.includes('embedding') && !model.capabilities.includes('text_generation');
    if (embeddingOnly ? !adapter.embed : model && !adapter.complete) {
      throw new AppError(409, 'INVALID_STATE', { detail: 'Selected model has no supported verification operation' });
    }
    try {
      const resolved = { ...(await this.resolvedCredential(row)), model: model?.model ?? '' };
      if (embeddingOnly && adapter.embed) {
        const [vector] = await adapter.embed(resolved, ['Connection verification'], model?.embedding_dimension ?? undefined);
        if (vector?.length !== model?.embedding_dimension || !vector?.every(Number.isFinite)) throw new Error('Invalid embedding probe response');
      } else {
        await adapter.verify(resolved);
      }
      await this.tx.updateTable('ai.provider_credentials').set({ status: 'active', last_verified_at: new Date(), last_verification_error: null, updated_at: new Date() }).where('id', '=', id).execute();
      await this.changes.record(this.tx, { action: 'ai.credential.verify', entityType: 'ai_provider_credential', entityId: id, after: { status: 'active' } }, { type: 'ai.credential.verified', subject: { type: 'ai_provider_credential', id }, data: { credentialId: id } });
      return { id, status: 'active', verified: true };
    } catch {
      await this.tx.updateTable('ai.provider_credentials').set({ status: 'verification_failed', last_verification_error: 'Connection verification failed', updated_at: new Date() }).where('id', '=', id).execute();
      return { id, status: 'verification_failed', verified: false };
    }
  }

  async removeCredential(id: string) {
    const row = await this.credential(id);
    const used = await this.tx.selectFrom('ai.model_configs').select('id').where('credential_id', '=', id).limit(1).executeTakeFirst();
    if (used) throw new AppError(409, 'INVALID_STATE', { detail: 'Credential is still referenced by a model configuration' });
    await this.tx.deleteFrom('ai.provider_credentials').where('id', '=', id).execute();
    await this.changes.record(this.tx, { action: 'ai.credential.remove', entityType: 'ai_provider_credential', entityId: id, before: { provider: row.provider, name: row.name, fingerprint: row.key_fingerprint } }, { type: 'ai.credential.removed', subject: { type: 'ai_provider_credential', id }, data: { credentialId: id } });
    return { id, removed: true };
  }

  async listModels() {
    const rows = await this.tx.selectFrom('ai.model_configs').selectAll().orderBy('created_at').execute();
    return { items: rows.map((row) => this.modelDto(row as ModelRow)) };
  }

  async createModel(input: { credentialId?: string; provider: string; model: string; capabilities: string[]; embeddingDimension?: number; enabled?: boolean }) {
    const adapter = providerFor(input.provider);
    if (!adapter) throw Errors.validation([{ path: '/provider', code: 'unsupported', message: 'Unsupported AI provider' }]);
    const capabilities = this.capabilities(input.capabilities, adapter.capabilities);
    if (capabilities.includes('embedding') && adapter.provider !== 'openai' && adapter.provider !== 'gemini' && adapter.provider !== 'mock') {
      throw Errors.validation([{ path: '/provider', code: 'unsupported', message: 'This provider has no configured embedding API adapter' }]);
    }
    if (capabilities.includes('embedding') && input.embeddingDimension !== 1024) throw Errors.validation([{ path: '/embeddingDimension', code: 'invalid', message: 'Embeddings must have dimension 1024' }]);
    if (!capabilities.includes('embedding') && input.embeddingDimension !== undefined) throw Errors.validation([{ path: '/embeddingDimension', code: 'invalid', message: 'Only embedding models have an embedding dimension' }]);
    if (adapter.provider === 'mock' ? input.credentialId : !input.credentialId) throw Errors.validation([{ path: '/credentialId', code: 'invalid', message: adapter.provider === 'mock' ? 'Mock models do not use credentials' : 'A provider credential is required' }]);
    if (input.credentialId) {
      const credential = await this.credential(input.credentialId);
      if (credential.provider !== adapter.provider) throw Errors.validation([{ path: '/credentialId', code: 'invalid', message: 'Credential provider must match model provider' }]);
    }
    const id = randomUUID();
    await this.tx.insertInto('ai.model_configs').values({ id, tenant_id: this.tenantId, credential_id: input.credentialId ?? null, provider: adapter.provider, model: input.model, capabilities, embedding_dimension: input.embeddingDimension ?? null, enabled: input.enabled ?? false, approved: adapter.provider === 'mock', reindex_required: false }).execute();
    await this.changes.record(this.tx, { action: 'ai.model.create', entityType: 'ai_model_config', entityId: id, after: { provider: adapter.provider, model: input.model, capabilities, enabled: input.enabled ?? false, approved: adapter.provider === 'mock' } }, { type: 'ai.model.created', subject: { type: 'ai_model_config', id }, data: { modelConfigId: id } });
    return this.modelDto({ id, credential_id: input.credentialId ?? null, provider: adapter.provider, model: input.model, capabilities, embedding_dimension: input.embeddingDimension ?? null, enabled: input.enabled ?? false, approved: adapter.provider === 'mock', reindex_required: false });
  }

  async updateModel(id: string, input: { enabled?: boolean; approved?: boolean; reindexRequired?: boolean }) {
    const before = await this.model(id);
    if (input.approved === true && externalProvider(before.provider) && !this.config.AI_EXTERNAL_PROVIDERS_ENABLED) throw new AppError(409, 'INVALID_STATE', { detail: 'External AI providers are pending D-15 approval' });
    const patch: Record<string, unknown> = { updated_at: new Date() };
    if (input.enabled !== undefined) patch.enabled = input.enabled;
    if (input.approved !== undefined) patch.approved = input.approved;
    if (input.reindexRequired !== undefined) patch.reindex_required = input.reindexRequired;
    await this.tx.updateTable('ai.model_configs').set(patch).where('id', '=', id).execute();
    const current = { ...before, enabled: input.enabled ?? before.enabled, approved: input.approved ?? before.approved, reindex_required: input.reindexRequired ?? before.reindex_required };
    await this.changes.record(this.tx, { action: 'ai.model.update', entityType: 'ai_model_config', entityId: id, before: this.modelDto(before), after: this.modelDto(current) }, { type: 'ai.model.updated', subject: { type: 'ai_model_config', id }, data: { modelConfigId: id } });
    return this.modelDto(current);
  }

  async settings() {
    const settings = await this.tx.selectFrom('ai.tenant_settings').selectAll().where('tenant_id', '=', this.tenantId).executeTakeFirst();
    return { aiEnabled: settings?.ai_enabled ?? false, defaultLlmModelId: settings?.default_llm_model_id ?? null, defaultEmbeddingModelId: settings?.default_embedding_model_id ?? null };
  }

  async hasTenantSettings() {
    return !!(await this.tx.selectFrom('ai.tenant_settings').select('tenant_id').where('tenant_id', '=', this.tenantId).executeTakeFirst());
  }

  async updateSettings(input: { aiEnabled?: boolean; defaultLlmModelId?: string | null; defaultEmbeddingModelId?: string | null }) {
    if (input.defaultLlmModelId) await this.assertModel(input.defaultLlmModelId, 'text_generation');
    if (input.defaultEmbeddingModelId) await this.assertModel(input.defaultEmbeddingModelId, 'embedding');
    const existing = await this.tx.selectFrom('ai.tenant_settings').selectAll().where('tenant_id', '=', this.tenantId).executeTakeFirst();
    const values = {
      tenant_id: this.tenantId,
      ai_enabled: input.aiEnabled ?? existing?.ai_enabled ?? false,
      default_llm_model_id: input.defaultLlmModelId !== undefined ? input.defaultLlmModelId : existing?.default_llm_model_id ?? null,
      default_embedding_model_id: input.defaultEmbeddingModelId !== undefined ? input.defaultEmbeddingModelId : existing?.default_embedding_model_id ?? null,
      updated_at: new Date(),
    };
    await this.tx.insertInto('ai.tenant_settings').values(values).onConflict((oc) => oc.column('tenant_id').doUpdateSet(values)).execute();
    await this.changes.record(this.tx, { action: 'ai.settings.update', entityType: 'ai_tenant_settings', entityId: this.tenantId, after: { aiEnabled: values.ai_enabled, defaultLlmModelId: values.default_llm_model_id, defaultEmbeddingModelId: values.default_embedding_model_id } }, { type: 'ai.settings.updated', subject: { type: 'ai_tenant_settings', id: this.tenantId }, data: {} });
    return this.settings();
  }

  async select(capability: AiCapability, modelId?: string) {
    const settings = await this.settings();
    if (!settings.aiEnabled) throw new AppError(403, 'FORBIDDEN', { detail: 'AI is disabled for this tenant' });
    const selected = modelId ?? (capability === 'embedding' ? settings.defaultEmbeddingModelId : settings.defaultLlmModelId);
    if (!selected) throw new AppError(409, 'INVALID_STATE', { detail: `No default ${capability === 'embedding' ? 'embedding' : 'LLM'} model is configured` });
    const model = await this.assertModel(selected, capability);
    if (model.reindex_required && capability === 'embedding') throw new AppError(409, 'INVALID_STATE', { detail: 'Document vectors must be reindexed before this embedding model can be activated' });
    if (externalProvider(model.provider) && !this.config.AI_EXTERNAL_PROVIDERS_ENABLED) throw new AppError(409, 'INVALID_STATE', { detail: 'External AI providers are pending D-15 approval' });
    return { id: model.id, provider: model.provider, model: model.model };
  }

  async complete(system: string, messages: ChatMessage[], modelId?: string) {
    const resolved = await this.resolve('text_generation', modelId);
    const adapter = providerFor(resolved.provider);
    if (!adapter?.complete) throw new AppError(409, 'INVALID_STATE', { detail: 'Selected provider does not support text generation' });
    return adapter.complete(resolved, system, messages);
  }

  async embeddings(input: string[], modelId?: string) {
    const resolved = await this.resolve('embedding', modelId);
    const adapter = providerFor(resolved.provider);
    if (!adapter?.embed) throw new AppError(409, 'INVALID_STATE', { detail: 'Selected provider does not support embeddings' });
    return adapter.embed(resolved, input, 1024);
  }

  private async resolve(capability: AiCapability, modelId?: string): Promise<ResolvedCredential> {
    const selected = await this.select(capability, modelId);
    const model = await this.model(selected.id);
    if (!model.credential_id) return { provider: model.provider as AiProvider, model: model.model };
    const credential = await this.credential(model.credential_id);
    if (credential.status !== 'active') throw new AppError(409, 'INVALID_STATE', { detail: 'The selected provider credential is not active' });
    return { ...(await this.resolvedCredential(credential)), model: model.model };
  }

  private async credential(id: string): Promise<CredentialRow> {
    const row = await this.tx.selectFrom('ai.provider_credentials').selectAll().where('id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound('Provider credential not found');
    return row as CredentialRow;
  }

  private async model(id: string): Promise<ModelRow> {
    const row = await this.tx.selectFrom('ai.model_configs').selectAll().where('id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound('Model configuration not found');
    return row as ModelRow;
  }

  private async assertModel(id: string, capability: AiCapability) {
    const model = await this.model(id);
    if (!model.enabled || !model.approved || !model.capabilities.includes(capability)) throw new AppError(409, 'INVALID_STATE', { detail: 'Selected model is not enabled, approved, or compatible with this operation' });
    if (capability === 'embedding' && model.embedding_dimension !== 1024) throw new AppError(409, 'INVALID_STATE', { detail: 'Selected embedding model is incompatible with vector(1024)' });
    return model;
  }

  private async resolvedCredential(row: CredentialRow): Promise<ResolvedCredential> {
    return { provider: row.provider as AiProvider, model: '', apiKey: row.api_key_enc ? this.crypto.decrypt(Buffer.from(row.api_key_enc), this.context(row.id)) : undefined };
  }

  private capabilities(value: string[], supported: readonly AiCapability[]) {
    const invalid = value.filter((capability) => !AI_CAPABILITIES.includes(capability as AiCapability) || !supported.includes(capability as AiCapability));
    if (!value.length || invalid.length) throw Errors.validation([{ path: '/capabilities', code: 'invalid', message: 'Capabilities must be supported by the selected provider' }]);
    return [...new Set(value)] as AiCapability[];
  }

  private credentialDto(row: Omit<CredentialRow, 'api_key_enc'>) {
    return { id: row.id, provider: row.provider, name: row.name, status: row.status, keyFingerprint: row.key_fingerprint, lastVerifiedAt: row.last_verified_at, lastVerificationError: row.last_verification_error, rotatedAt: row.rotated_at, createdAt: row.created_at };
  }
  private modelDto(row: ModelRow) {
    return { id: row.id, credentialId: row.credential_id, provider: row.provider, model: row.model, capabilities: row.capabilities, embeddingDimension: row.embedding_dimension, enabled: row.enabled, approved: row.approved, reindexRequired: row.reindex_required };
  }
}
