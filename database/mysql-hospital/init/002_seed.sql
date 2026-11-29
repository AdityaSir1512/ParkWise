INSERT INTO locations (location_id, node_key, name, type, address, city, capacity)
VALUES (1, 'HOSPITAL', 'ParkWise City Hospital', 'HOSPITAL', 'Victoria Road', 'Bengaluru', 8)
ON DUPLICATE KEY UPDATE name = VALUES(name), capacity = VALUES(capacity);

INSERT INTO parking_areas (area_id, location_id, area_name, floor, capacity)
VALUES
  (1, 1, 'Emergency Parking', 0, 4),
  (2, 1, 'Visitor Parking', 1, 4)
ON DUPLICATE KEY UPDATE capacity = VALUES(capacity);

INSERT INTO parking_slots (area_id, slot_number, vehicle_type, status)
VALUES
  (1, 'H-E-001', 'CAR', 'AVAILABLE'),
  (1, 'H-E-002', 'CAR', 'OCCUPIED'),
  (1, 'H-E-003', 'BIKE', 'AVAILABLE'),
  (1, 'H-E-004', 'EV', 'AVAILABLE'),
  (2, 'H-V1-001', 'PREMIUM', 'AVAILABLE'),
  (2, 'H-V1-002', 'CAR', 'AVAILABLE'),
  (2, 'H-V1-003', 'EV', 'MAINTENANCE'),
  (2, 'H-V1-004', 'BIKE', 'AVAILABLE')
ON DUPLICATE KEY UPDATE vehicle_type = VALUES(vehicle_type);

INSERT INTO parking_rates (location_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type)
VALUES
  (1, 'BIKE', 'STANDARD', 20.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'BIKE', 'STANDARD', 25.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'BIKE', 'STANDARD', 22.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'CAR', 'STANDARD', 40.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'CAR', 'STANDARD', 50.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'CAR', 'STANDARD', 45.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'EV', 'COVERED', 50.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'EV', 'COVERED', 65.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'EV', 'COVERED', 60.00, '00:00:00', '23:59:59', 'WEEKEND'),
  (1, 'PREMIUM', 'COVERED', 70.00, '00:00:00', '17:00:00', 'WEEKDAY'),
  (1, 'PREMIUM', 'COVERED', 80.00, '17:00:00', '23:59:59', 'WEEKDAY'),
  (1, 'PREMIUM', 'COVERED', 75.00, '00:00:00', '23:59:59', 'WEEKEND')
ON DUPLICATE KEY UPDATE price_per_hour = VALUES(price_per_hour);

INSERT INTO locations (node_key, name, type, address, city, capacity)
VALUES
  ('HOSPITAL', 'ParkWise Demo Greater Noida Hospital', 'HOSPITAL', 'Knowledge Park II', 'Greater Noida', 4),
  ('HOSPITAL', 'ParkWise Demo Noida Hospital', 'HOSPITAL', 'Sector 62', 'Noida', 4),
  ('HOSPITAL', 'ParkWise Demo Bulandshahr Hospital', 'HOSPITAL', 'Civil Lines', 'Bulandshahr', 4)
ON DUPLICATE KEY UPDATE
  type = VALUES(type),
  address = VALUES(address),
  city = VALUES(city),
  capacity = VALUES(capacity);

INSERT INTO parking_areas (location_id, area_name, floor, capacity)
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'HOSPITAL' AND name = 'ParkWise Demo Greater Noida Hospital'
UNION ALL
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'HOSPITAL' AND name = 'ParkWise Demo Noida Hospital'
UNION ALL
SELECT location_id, 'Main Parking', 0, 4 FROM locations WHERE node_key = 'HOSPITAL' AND name = 'ParkWise Demo Bulandshahr Hospital'
ON DUPLICATE KEY UPDATE floor = VALUES(floor), capacity = VALUES(capacity);

INSERT INTO parking_slots (area_id, slot_number, vehicle_type, status)
SELECT a.area_id, slots.slot_number, slots.vehicle_type, slots.status
FROM (
  SELECT 'ParkWise Demo Greater Noida Hospital' AS location_name, 'GNH-001' AS slot_number, 'CAR' AS vehicle_type, 'AVAILABLE' AS status
  UNION ALL SELECT 'ParkWise Demo Greater Noida Hospital', 'GNH-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Greater Noida Hospital', 'GNH-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Greater Noida Hospital', 'GNH-004', 'EV', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'NH-001', 'CAR', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'NH-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'NH-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'NH-004', 'EV', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'BSH-001', 'CAR', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'BSH-002', 'CAR', 'OCCUPIED'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'BSH-003', 'BIKE', 'AVAILABLE'
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'BSH-004', 'EV', 'AVAILABLE'
) AS slots
JOIN locations l ON l.node_key = 'HOSPITAL' AND l.name = slots.location_name
JOIN parking_areas a ON a.location_id = l.location_id AND a.area_name = 'Main Parking'
ON DUPLICATE KEY UPDATE vehicle_type = VALUES(vehicle_type);

INSERT INTO parking_rates (location_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type)
SELECT l.location_id, rates.vehicle_type, rates.parking_type, rates.price_per_hour,
       '00:00:00', '23:59:59', 'ALL'
FROM (
  SELECT 'ParkWise Demo Greater Noida Hospital' AS location_name, 'BIKE' AS vehicle_type, 'STANDARD' AS parking_type, 15.00 AS price_per_hour
  UNION ALL SELECT 'ParkWise Demo Greater Noida Hospital', 'CAR', 'STANDARD', 30.00
  UNION ALL SELECT 'ParkWise Demo Greater Noida Hospital', 'EV', 'COVERED', 40.00
  UNION ALL SELECT 'ParkWise Demo Greater Noida Hospital', 'PREMIUM', 'COVERED', 60.00
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'BIKE', 'STANDARD', 15.00
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'CAR', 'STANDARD', 30.00
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'EV', 'COVERED', 40.00
  UNION ALL SELECT 'ParkWise Demo Noida Hospital', 'PREMIUM', 'COVERED', 60.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'BIKE', 'STANDARD', 15.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'CAR', 'STANDARD', 30.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'EV', 'COVERED', 40.00
  UNION ALL SELECT 'ParkWise Demo Bulandshahr Hospital', 'PREMIUM', 'COVERED', 60.00
) AS rates
JOIN locations l ON l.node_key = 'HOSPITAL' AND l.name = rates.location_name
ON DUPLICATE KEY UPDATE price_per_hour = VALUES(price_per_hour);
