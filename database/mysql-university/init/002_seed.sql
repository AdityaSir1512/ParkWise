INSERT INTO locations (location_id, node_key, name, type, address, city, capacity)
VALUES (1, 'UNIVERSITY', 'ParkWise University Campus', 'UNIVERSITY', 'University Road', 'Bengaluru', 8)
ON DUPLICATE KEY UPDATE name = VALUES(name), capacity = VALUES(capacity);

INSERT INTO parking_areas (area_id, location_id, area_name, floor, capacity)
VALUES
  (1, 1, 'Academic Block Parking', 0, 4),
  (2, 1, 'Library Parking', 1, 4)
ON DUPLICATE KEY UPDATE capacity = VALUES(capacity);

INSERT INTO parking_slots (area_id, slot_number, vehicle_type, status)
VALUES
  (1, 'U-A-001', 'CAR', 'AVAILABLE'),
  (1, 'U-A-002', 'CAR', 'OCCUPIED'),
  (1, 'U-A-003', 'BIKE', 'AVAILABLE'),
  (1, 'U-A-004', 'EV', 'AVAILABLE'),
  (2, 'U-L1-001', 'PREMIUM', 'AVAILABLE'),
  (2, 'U-L1-002', 'CAR', 'AVAILABLE'),
  (2, 'U-L1-003', 'EV', 'MAINTENANCE'),
  (2, 'U-L1-004', 'BIKE', 'AVAILABLE')
ON DUPLICATE KEY UPDATE vehicle_type = VALUES(vehicle_type);

INSERT INTO parking_rates (location_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type)
VALUES
  (1, 'BIKE', 'STANDARD', 20.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'BIKE', 'STANDARD', 25.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'BIKE', 'STANDARD', 22.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'CAR', 'STANDARD', 30.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'CAR', 'STANDARD', 40.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'CAR', 'STANDARD', 35.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'EV', 'COVERED', 40.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'EV', 'COVERED', 55.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'EV', 'COVERED', 50.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'PREMIUM', 'COVERED', 60.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'PREMIUM', 'COVERED', 75.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'PREMIUM', 'COVERED', 70.00, '00:00:00', '23:59:59', 'WEEKEND')
ON DUPLICATE KEY UPDATE price_per_hour = VALUES(price_per_hour);

INSERT INTO locations (node_key, name, type, address, city, capacity)
VALUES
  ('UNIVERSITY', 'ParkWise Demo Greater Noida University', 'UNIVERSITY', 'Knowledge Park II', 'Greater Noida', 4),
  ('UNIVERSITY', 'ParkWise Demo Noida University', 'UNIVERSITY', 'Sector 125', 'Noida', 4),
  ('UNIVERSITY', 'ParkWise Demo Bulandshahr University', 'UNIVERSITY', 'Civil Lines', 'Bulandshahr', 4)
ON DUPLICATE KEY UPDATE
  type = VALUES(type),
  address = VALUES(address),
  city = VALUES(city),
  capacity = VALUES(capacity);

INSERT INTO parking_areas (location_id, area_name, floor, capacity)
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'UNIVERSITY' AND name = 'ParkWise Demo Greater Noida University'
UNION ALL
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'UNIVERSITY' AND name = 'ParkWise Demo Noida University'
UNION ALL
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'UNIVERSITY' AND name = 'ParkWise Demo Bulandshahr University'
ON DUPLICATE KEY UPDATE floor = VALUES(floor), capacity = VALUES(capacity);

INSERT INTO parking_slots (area_id, slot_number, vehicle_type, status)
SELECT a.area_id, slots.slot_number, slots.vehicle_type, slots.status
FROM (
  SELECT 'ParkWise Demo Greater Noida University' AS location_name, 'GNU-001' AS slot_number, 'CAR' AS vehicle_type, 'AVAILABLE' AS status
  UNION ALL SELECT 'ParkWise Demo Greater Noida University', 'GNU-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Greater Noida University', 'GNU-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Greater Noida University', 'GNU-004', 'EV', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida University', 'NU-001', 'CAR', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida University', 'NU-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Noida University', 'NU-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida University', 'NU-004', 'EV', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'BSU-001', 'CAR', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'BSU-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'BSU-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'BSU-004', 'EV', 'AVAILABLE'
) AS slots
JOIN locations l ON l.node_key = 'UNIVERSITY' AND l.name = slots.location_name
JOIN parking_areas a ON a.location_id = l.location_id AND a.area_name = 'Main Parking'
ON DUPLICATE KEY UPDATE vehicle_type = VALUES(vehicle_type);

INSERT INTO parking_rates (location_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type)
SELECT l.location_id, rates.vehicle_type, rates.parking_type, rates.price_per_hour,
       '00:00:00', '23:59:59', 'ALL'
FROM (
  SELECT 'ParkWise Demo Greater Noida University' AS location_name, 'BIKE' AS vehicle_type, 'STANDARD' AS parking_type, 10.00 AS price_per_hour
  UNION ALL SELECT 'ParkWise Demo Greater Noida University', 'CAR', 'STANDARD', 25.00
  UNION ALL SELECT 'ParkWise Demo Greater Noida University', 'EV', 'COVERED', 35.00
  UNION ALL SELECT 'ParkWise Demo Greater Noida University', 'PREMIUM', 'COVERED', 50.00
  UNION ALL SELECT 'ParkWise Demo Noida University', 'BIKE', 'STANDARD', 10.00
  UNION ALL SELECT 'ParkWise Demo Noida University', 'CAR', 'STANDARD', 25.00
  UNION ALL SELECT 'ParkWise Demo Noida University', 'EV', 'COVERED', 35.00
  UNION ALL SELECT 'ParkWise Demo Noida University', 'PREMIUM', 'COVERED', 50.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'BIKE', 'STANDARD', 10.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'CAR', 'STANDARD', 25.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'EV', 'COVERED', 35.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr University', 'PREMIUM', 'COVERED', 50.00
) AS rates
JOIN locations l ON l.node_key = 'UNIVERSITY' AND l.name = rates.location_name
ON DUPLICATE KEY UPDATE price_per_hour = VALUES(price_per_hour);
