-- Read-only campus housing and repair shop directories.
-- Apply after 0001_identity_and_listings.sql through 0003_carpool_schedule_and_requests.sql.

CREATE TABLE IF NOT EXISTS room_listings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  map_id VARCHAR(32) NOT NULL,
  title VARCHAR(160) NOT NULL,
  image_url VARCHAR(2048) NOT NULL,
  rating DECIMAL(2, 1) NOT NULL,
  price_rupees INT UNSIGNED NOT NULL,
  distance_label VARCHAR(180) NOT NULL,
  gender VARCHAR(24) NOT NULL,
  sharing_tag VARCHAR(48) NOT NULL,
  amenities JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_room_listings_map_id (map_id),
  KEY idx_room_listings_price_rating (price_rupees, rating),
  KEY idx_room_listings_gender (gender),
  CONSTRAINT chk_room_listings_rating CHECK (rating BETWEEN 0 AND 5),
  CONSTRAINT chk_room_listings_gender CHECK (gender IN ('Boys Only', 'Girls Only', 'Co-ed'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS repair_shops (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  map_id VARCHAR(32) NOT NULL,
  name VARCHAR(160) NOT NULL,
  rating DECIMAL(2, 1) NOT NULL,
  open_now BOOLEAN NOT NULL DEFAULT FALSE,
  location_label VARCHAR(180) NOT NULL,
  categories JSON NOT NULL,
  tags JSON NOT NULL,
  image_url VARCHAR(2048) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_repair_shops_map_id (map_id),
  KEY idx_repair_shops_rating (rating),
  CONSTRAINT chk_repair_shops_rating CHECK (rating BETWEEN 0 AND 5)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

INSERT IGNORE INTO room_listings
  (map_id, title, image_url, rating, price_rupees, distance_label, gender, sharing_tag, amenities)
VALUES
  ('r1', 'Student Haven PG', 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80', 4.8, 8500, '1.2 km from North Campus', 'Boys Only', 'Double Sharing', JSON_ARRAY('Wi-Fi', 'Meals', 'AC')),
  ('r2', 'Elite Scholars Residence', 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=600&q=80', 4.5, 14000, '0.5 km from Main Gate', 'Co-ed', 'Private Room', JSON_ARRAY('Wi-Fi', 'Gym', 'Laundry')),
  ('r3', 'Campus View Hostel', 'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=600&q=80', 4.2, 6000, '2.5 km from South Campus', 'Girls Only', 'Triple Sharing', JSON_ARRAY('Wi-Fi', 'Meals'));

INSERT IGNORE INTO repair_shops
  (map_id, name, rating, open_now, location_label, categories, tags, image_url)
VALUES
  ('f1', 'The Digital Doctor', 4.9, TRUE, '0.2 miles from North Campus', JSON_ARRAY('Laptop Repair', 'Software & Recovery'), JSON_ARRAY('Laptops', 'Data Recovery', 'Apple Certified'), 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=600&q=80'),
  ('f2', 'FixIt Fast', 4.7, FALSE, '0.5 miles from West Gate', JSON_ARRAY('Phone Repair'), JSON_ARRAY('Phones', 'Screen Repair', 'Batteries'), 'https://images.unsplash.com/photo-1588508065123-287b28e013da?auto=format&fit=crop&w=600&q=80'),
  ('f3', 'Campus Tech Hub', 4.8, TRUE, 'On Campus (Student Union)', JSON_ARRAY('Laptop Repair', 'Phone Repair', 'Accessories', 'Software & Recovery'), JSON_ARRAY('All Devices', 'Software Help', 'Accessories'), 'https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=600&q=80');
