-- Persist ride schedules and rider requests.
-- Apply after 0001_identity_and_listings.sql and 0002_community.sql.

ALTER TABLE rides
  ADD COLUMN departure_date DATE NULL AFTER to_location,
  ADD COLUMN total_seats TINYINT UNSIGNED NULL AFTER available_seats,
  ADD KEY idx_rides_departure_route (departure_date, departure_time, from_location, to_location);

UPDATE rides
SET departure_date = DATE(created_at),
    total_seats = available_seats
WHERE departure_date IS NULL OR total_seats IS NULL;

ALTER TABLE rides
  MODIFY COLUMN departure_date DATE NOT NULL,
  MODIFY COLUMN total_seats TINYINT UNSIGNED NOT NULL,
  ADD CONSTRAINT chk_rides_total_seats CHECK (total_seats BETWEEN 1 AND 6),
  ADD CONSTRAINT chk_rides_available_seats CHECK (available_seats <= total_seats);

CREATE TABLE IF NOT EXISTS ride_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ride_id BIGINT UNSIGNED NOT NULL,
  rider_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ride_requests_ride_rider (ride_id, rider_id),
  KEY idx_ride_requests_rider (rider_id, status, created_at),
  KEY idx_ride_requests_ride_status (ride_id, status, created_at),
  CONSTRAINT fk_ride_requests_ride FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
  CONSTRAINT fk_ride_requests_rider FOREIGN KEY (rider_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_ride_requests_status CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
