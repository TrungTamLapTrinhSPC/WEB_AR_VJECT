-- QR site placement flags: placed_on_site + pier_id

ALTER TABLE `qr_markers`
  ADD COLUMN `placed_on_site` TINYINT(1) NOT NULL DEFAULT 0 AFTER `rotation_angle`,
  ADD COLUMN `pier_id` VARCHAR(100) DEFAULT NULL AFTER `placed_on_site`,
  ADD INDEX `idx_qr_markers_pier` (`project_id`, `pier_id`);
