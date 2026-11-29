INSERT INTO locations (location_id, node_key, name, type, address, city, capacity)
VALUES (1, 'MALL', 'ParkWise Central Mall', 'MALL', 'MG Road', 'Bengaluru', 8)
ON DUPLICATE KEY UPDATE name = VALUES(name), capacity = VALUES(capacity);

INSERT INTO parking_areas (area_id, location_id, area_name, floor, capacity)
VALUES
  (1, 1, 'Ground Floor', 0, 4),
  (2, 1, 'First Floor', 1, 4)
ON DUPLICATE KEY UPDATE capacity = VALUES(capacity);

INSERT INTO parking_slots (area_id, slot_number, vehicle_type, status)
VALUES
  (1, 'M-G-001', 'CAR', 'AVAILABLE'),
  (1, 'M-G-002', 'CAR', 'OCCUPIED'),
  (1, 'M-G-003', 'BIKE', 'AVAILABLE'),
  (1, 'M-G-004', 'EV', 'MAINTENANCE'),
  (2, 'M-F1-001', 'PREMIUM', 'AVAILABLE'),
  (2, 'M-F1-002', 'CAR', 'AVAILABLE'),
  (2, 'M-F1-003', 'EV', 'OCCUPIED'),
  (2, 'M-F1-004', 'BIKE', 'AVAILABLE')
ON DUPLICATE KEY UPDATE vehicle_type = VALUES(vehicle_type);

INSERT INTO parking_rates (location_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type)
VALUES
  (1, 'BIKE', 'STANDARD', 20.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'BIKE', 'STANDARD', 25.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'BIKE', 'STANDARD', 22.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'CAR', 'STANDARD', 35.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'CAR', 'STANDARD', 45.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'CAR', 'STANDARD', 40.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'EV', 'COVERED', 45.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'EV', 'COVERED', 60.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'EV', 'COVERED', 55.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'PREMIUM', 'COVERED', 65.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'PREMIUM', 'COVERED', 80.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'PREMIUM', 'COVERED', 75.00, '00:00:00', '23:59:59', 'WEEKEND')
ON DUPLICATE KEY UPDATE price_per_hour = VALUES(price_per_hour);

INSERT INTO locations (node_key, name, type, address, city, capacity)
VALUES
  ('MALL', 'ParkWise Demo Greater Noida Mall', 'MALL', 'Knowledge Park II', 'Greater Noida', 4),
  ('MALL', 'ParkWise Demo Noida Mall', 'MALL', 'Sector 18', 'Noida', 4),
  ('MALL', 'ParkWise Demo Bulandshahr Mall', 'MALL', 'Civil Lines', 'Bulandshahr', 4)
ON DUPLICATE KEY UPDATE
  type = VALUES(type),
  address = VALUES(address),
  city = VALUES(city),
  capacity = VALUES(capacity);

INSERT INTO parking_areas (location_id, area_name, floor, capacity)
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'MALL' AND name = 'ParkWise Demo Greater Noida Mall'
UNION ALL
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'MALL' AND name = 'ParkWise Demo Noida Mall'
UNION ALL
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'MALL' AND name = 'ParkWise Demo Bulandshahr Mall'
ON DUPLICATE KEY UPDATE floor = VALUES(floor), capacity = VALUES(capacity);

INSERT INTO parking_slots (area_id, slot_number, vehicle_type, status)
SELECT a.area_id, slots.slot_number, slots.vehicle_type, slots.status
FROM (
  SELECT 'ParkWise Demo Greater Noida Mall' AS location_name, 'GNM-001' AS slot_number, 'CAR' AS vehicle_type, 'AVAILABLE' AS status
  UNION ALL SELECT 'ParkWise Demo Greater Noida Mall', 'GNM-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Greater Noida Mall', 'GNM-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Greater Noida Mall', 'GNM-004', 'EV', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'NM-001', 'CAR', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'NM-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'NM-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'NM-004', 'EV', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'BSM-001', 'CAR', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'BSM-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'BSM-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'BSM-004', 'EV', 'AVAILABLE'
) AS slots
JOIN locations l ON l.node_key = 'MALL' AND l.name = slots.location_name
JOIN parking_areas a ON a.location_id = l.location_id AND a.area_name = 'Main Parking'
ON DUPLICATE KEY UPDATE vehicle_type = VALUES(vehicle_type);

INSERT INTO parking_rates (location_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type)
SELECT l.location_id, rates.vehicle_type, rates.parking_type, rates.price_per_hour,
       '00:00:00', '23:59:59', 'ALL'
FROM (
  SELECT 'ParkWise Demo Greater Noida Mall' AS location_name, 'BIKE' AS vehicle_type, 'STANDARD' AS parking_type, 20.00 AS price_per_hour
  UNION ALL SELECT 'ParkWise Demo Greater Noida Mall', 'CAR', 'STANDARD', 35.00
  UNION ALL SELECT 'ParkWise Demo Greater Noida Mall', 'EV', 'COVERED', 45.00
  UNION ALL SELECT 'ParkWise Demo Greater Noida Mall', 'PREMIUM', 'COVERED', 65.00
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'BIKE', 'STANDARD', 20.00
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'CAR', 'STANDARD', 35.00
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'EV', 'COVERED', 45.00
  UNION ALL SELECT 'ParkWise Demo Noida Mall', 'PREMIUM', 'COVERED', 65.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'BIKE', 'STANDARD', 20.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'CAR', 'STANDARD', 35.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'EV', 'COVERED', 45.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Mall', 'PREMIUM', 'COVERED', 65.00
) AS rates
JOIN locations l ON l.node_key = 'MALL' AND l.name = rates.location_name
ON DUPLICATE KEY UPDATE price_per_hour = VALUES(price_per_hour);
