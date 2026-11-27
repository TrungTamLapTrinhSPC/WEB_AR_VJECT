-- Allow re-using a marker_code after its QR marker is soft-deleted.
-- Uniqueness is enforced only on active rows (deleted_at IS NULL) via a generated column;
-- soft-deleted rows map to NULL, which UNIQUE ignores.

ALTER TABLE qr_markers
  ADD COLUMN active_marker_code varchar(255)
    GENERATED ALWAYS AS (IF(deleted_at IS NULL, marker_code, NULL)) STORED;

ALTER TABLE qr_markers
  ADD UNIQUE KEY uq_qr_markers_active_code (active_marker_code);

ALTER TABLE qr_markers DROP INDEX marker_code;

ALTER TABLE qr_markers ADD KEY idx_qr_markers_marker_code (marker_code);
