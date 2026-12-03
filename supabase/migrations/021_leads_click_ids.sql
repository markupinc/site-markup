-- IDs de clique dos anúncios e página de entrada no lead (formulários do site → webhook do Make).
-- gclid/gbraid/wbraid: Google Ads · fbclid: Meta · landing_page: primeira página da visita da campanha.
-- O site funciona antes desta migration (esses campos vão só no webhook até ela rodar).
ALTER TABLE leads ADD COLUMN IF NOT EXISTS gclid TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS gbraid TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS wbraid TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS fbclid TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS landing_page TEXT;
