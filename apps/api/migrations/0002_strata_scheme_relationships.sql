-- Up Migration
-- VX-021: a building belongs to its tenant's scheme, and a lot can only
-- reference a building in that same scheme.
ALTER TABLE strata.schemes
  ADD CONSTRAINT schemes_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE strata.buildings
  ADD CONSTRAINT buildings_tenant_scheme_id_key UNIQUE (tenant_id, scheme_id, id),
  ADD CONSTRAINT buildings_tenant_scheme_fk FOREIGN KEY (tenant_id, scheme_id)
    REFERENCES strata.schemes (tenant_id, id);

ALTER TABLE strata.lots
  ADD CONSTRAINT lots_tenant_scheme_fk FOREIGN KEY (tenant_id, scheme_id)
    REFERENCES strata.schemes (tenant_id, id),
  ADD CONSTRAINT lots_tenant_scheme_building_fk FOREIGN KEY (tenant_id, scheme_id, building_id)
    REFERENCES strata.buildings (tenant_id, scheme_id, id);
