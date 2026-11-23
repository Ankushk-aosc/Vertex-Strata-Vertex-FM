-- Up Migration
ALTER TABLE platform.contacts
  ADD CONSTRAINT contacts_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE strata.lots
  ADD CONSTRAINT lots_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE strata.occupancies
  ADD CONSTRAINT occupancies_tenant_lot_fk FOREIGN KEY (tenant_id, lot_id)
    REFERENCES strata.lots (tenant_id, id),
  ADD CONSTRAINT occupancies_tenant_contact_fk FOREIGN KEY (tenant_id, contact_id)
    REFERENCES platform.contacts (tenant_id, id),
  ADD CONSTRAINT occupancies_valid_dates_check CHECK (valid_to >= valid_from);

CREATE INDEX occupancies_tenant_lot_date_idx ON strata.occupancies (tenant_id, lot_id, valid_from DESC, id);
CREATE INDEX occupancies_tenant_contact_idx ON strata.occupancies (tenant_id, contact_id);
