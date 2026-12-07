-- Community v1: posts, one vote per user/post, reports, and auditable moderation.

CREATE TABLE IF NOT EXISTS community_categories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  description VARCHAR(240) NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_community_categories_name (name),
  UNIQUE KEY uq_community_categories_slug (slug),
  KEY idx_community_categories_active_order (is_active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS community_posts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  author_id BIGINT UNSIGNED NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  removed_at DATETIME(3) NULL,
  removed_by BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_community_posts_feed (status, created_at, id),
  KEY idx_community_posts_category_feed (category_id, status, created_at, id),
  KEY idx_community_posts_author (author_id, status, created_at),
  CONSTRAINT fk_community_posts_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_community_posts_category FOREIGN KEY (category_id) REFERENCES community_categories(id),
  CONSTRAINT fk_community_posts_removed_by FOREIGN KEY (removed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_community_posts_status CHECK (status IN ('active', 'author_deleted', 'moderator_removed'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS community_votes (
  user_id BIGINT UNSIGNED NOT NULL,
  post_id BIGINT UNSIGNED NOT NULL,
  vote TINYINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, post_id),
  KEY idx_community_votes_post (post_id),
  CONSTRAINT fk_community_votes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_community_votes_post FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
  CONSTRAINT chk_community_votes_value CHECK (vote IN (-1, 1))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS community_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reporter_id BIGINT UNSIGNED NOT NULL,
  post_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(16) NOT NULL,
  details VARCHAR(1000) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_community_reports_queue (status, created_at, id),
  KEY idx_community_reports_post (post_id, status),
  CONSTRAINT fk_community_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_community_reports_post FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_community_reports_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_community_reports_reason CHECK (reason IN ('spam', 'harassment', 'unsafe', 'other')),
  CONSTRAINT chk_community_reports_status CHECK (status IN ('open', 'reviewed', 'dismissed'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS moderation_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id BIGINT UNSIGNED NOT NULL,
  post_id BIGINT UNSIGNED NOT NULL,
  report_id BIGINT UNSIGNED NULL,
  action VARCHAR(24) NOT NULL,
  reason VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_moderation_actions_post (post_id, created_at, id),
  KEY idx_moderation_actions_report (report_id),
  CONSTRAINT fk_moderation_actions_admin FOREIGN KEY (admin_id) REFERENCES users(id),
  CONSTRAINT fk_moderation_actions_post FOREIGN KEY (post_id) REFERENCES community_posts(id),
  CONSTRAINT fk_moderation_actions_report FOREIGN KEY (report_id) REFERENCES community_reports(id) ON DELETE SET NULL,
  CONSTRAINT chk_moderation_actions_action CHECK (action IN ('remove', 'restore', 'review_report'))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

INSERT IGNORE INTO community_categories (name, slug, description, sort_order) VALUES
  ('Academics', 'academics', 'Classes, study groups, and campus learning.', 1),
  ('Campus Life', 'campus-life', 'Student activities and everyday campus life.', 2),
  ('Housing', 'housing', 'Rooms, roommates, and places to stay.', 3),
  ('Marketplace', 'marketplace', 'Buy, sell, and exchange student items.', 4),
  ('Events', 'events', 'Campus events, clubs, and meetups.', 5),
  ('General', 'general', 'Topics that do not fit another category.', 6);
