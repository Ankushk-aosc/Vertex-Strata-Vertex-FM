-- Up Migration
ALTER TABLE strata.ownerships
  ADD CONSTRAINT ownerships_tenant_lot_fk FOREIGN KEY (tenant_id, lot_id)
    REFERENCES strata.lots (tenant_id, id),
  ADD CONSTRAINT ownerships_tenant_contact_fk FOREIGN KEY (tenant_id, contact_id)
    REFERENCES platform.contacts (tenant_id, id),
  ADD CONSTRAINT ownerships_valid_dates_check CHECK (valid_to >= valid_from),
  ADD CONSTRAINT ownerships_share_check CHECK (share_pct > 0 AND share_pct <= 100);

CREATE INDEX ownerships_tenant_lot_date_idx ON strata.ownerships (tenant_id, lot_id, valid_from DESC, id);
CREATE INDEX ownerships_tenant_contact_idx ON strata.ownerships (tenant_id, contact_id);
