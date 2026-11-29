CREATE TABLE IF NOT EXISTS users (
  user_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(30),
  role ENUM('PUBLIC', 'ADMIN') NOT NULL DEFAULT 'PUBLIC',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email)
);

CREATE TABLE IF NOT EXISTS vehicles (
  vehicle_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  vehicle_number VARCHAR(30) NOT NULL,
  vehicle_type ENUM('BIKE', 'CAR', 'EV', 'PREMIUM') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (vehicle_id),
  UNIQUE KEY uq_vehicle_number (vehicle_number),
  KEY idx_vehicles_user (user_id),
  CONSTRAINT fk_vehicles_user FOREIGN KEY (user_id) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS locations (
  location_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  node_key ENUM('MALL', 'HOSPITAL', 'UNIVERSITY') NOT NULL,
  name VARCHAR(160) NOT NULL,
  type VARCHAR(50) NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  capacity INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (location_id),
  UNIQUE KEY uq_location_node_name (node_key, name)
);

CREATE TABLE IF NOT EXISTS parking_areas (
  area_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id BIGINT UNSIGNED NOT NULL,
  area_name VARCHAR(120) NOT NULL,
  floor SMALLINT NOT NULL,
  capacity INT UNSIGNED NOT NULL,
  PRIMARY KEY (area_id),
  UNIQUE KEY uq_area_location_name (location_id, area_name),
  CONSTRAINT fk_areas_location FOREIGN KEY (location_id) REFERENCES locations(location_id)
);

CREATE TABLE IF NOT EXISTS parking_slots (
  slot_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  area_id BIGINT UNSIGNED NOT NULL,
  slot_number VARCHAR(30) NOT NULL,
  vehicle_type ENUM('BIKE', 'CAR', 'EV', 'PREMIUM') NOT NULL,
  status ENUM('AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE') NOT NULL DEFAULT 'AVAILABLE',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (slot_id),
  UNIQUE KEY uq_slot_area_number (area_id, slot_number),
  KEY idx_slots_area_status (area_id, status),
  CONSTRAINT fk_slots_area FOREIGN KEY (area_id) REFERENCES parking_areas(area_id)
);

CREATE TABLE IF NOT EXISTS parking_rates (
  rate_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id BIGINT UNSIGNED NOT NULL,
  vehicle_type ENUM('BIKE', 'CAR', 'EV', 'PREMIUM') NOT NULL,
  parking_type VARCHAR(40) NOT NULL,
  price_per_hour DECIMAL(8, 2) NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  day_type ENUM('WEEKDAY', 'WEEKEND', 'ALL') NOT NULL DEFAULT 'ALL',
  PRIMARY KEY (rate_id),
  UNIQUE KEY uq_rate_window (location_id, vehicle_type, parking_type, start_time, end_time, day_type),
  CONSTRAINT fk_rates_location FOREIGN KEY (location_id) REFERENCES locations(location_id)
);

CREATE TABLE IF NOT EXISTS reservations (
  reservation_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reservation_code VARCHAR(40) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  slot_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED,
  start_time DATETIME NOT NULL,
  end_time DATETIME NOT NULL,
  duration_hours DECIMAL(8, 2) NOT NULL,
  total_cost DECIMAL(10, 2) NOT NULL,
  status ENUM('CONFIRMED', 'CANCELLED', 'COMPLETED') NOT NULL DEFAULT 'CONFIRMED',
  hidden_from_user BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (reservation_id),
  UNIQUE KEY uq_reservation_code (reservation_code),
  KEY idx_reservation_slot_time (slot_id, start_time, end_time, status),
  KEY idx_reservation_user_time (user_id, start_time),
  CONSTRAINT fk_reservations_slot FOREIGN KEY (slot_id) REFERENCES parking_slots(slot_id)
);

CREATE TABLE IF NOT EXISTS parking_history (
  history_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id BIGINT UNSIGNED NOT NULL,
  `timestamp` DATETIME NOT NULL,
  total_slots INT UNSIGNED NOT NULL,
  occupied_slots INT UNSIGNED NOT NULL,
  available_slots INT UNSIGNED NOT NULL,
  PRIMARY KEY (history_id),
  KEY idx_history_location_time (location_id, `timestamp`),
  CONSTRAINT fk_history_location FOREIGN KEY (location_id) REFERENCES locations(location_id)
);

CREATE TABLE IF NOT EXISTS predictions (
  prediction_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  location_id BIGINT UNSIGNED NOT NULL,
  prediction_time DATETIME NOT NULL,
  predicted_occupancy DECIMAL(5, 2) NOT NULL,
  predicted_available INT UNSIGNED NOT NULL,
  demand_level ENUM('LOW', 'MODERATE', 'HIGH') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (prediction_id),
  KEY idx_predictions_location_time (location_id, prediction_time),
  CONSTRAINT fk_predictions_location FOREIGN KEY (location_id) REFERENCES locations(location_id)
);
