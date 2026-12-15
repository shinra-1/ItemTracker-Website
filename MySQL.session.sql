-- ItemTrack schema for MySQL / MariaDB (XAMPP). Run the whole file once.
CREATE DATABASE IF NOT EXISTS itemtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE itemtrack;

CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  id_number     VARCHAR(40)  NOT NULL UNIQUE,          -- case-insensitive because of the collation
  email         VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role          ENUM('Student','Teacher','Admin') NOT NULL DEFAULT 'Student',
  first_name    VARCHAR(60)  NOT NULL,
  last_name     VARCHAR(60)  NOT NULL,
  contact_no    VARCHAR(30)  NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS items (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  code          VARCHAR(20) NULL UNIQUE,               -- ITM-2026-001
  type          ENUM('Lost','Found') NOT NULL,
  category      VARCHAR(60)  NOT NULL,
  name          VARCHAR(100) NOT NULL,
  color         VARCHAR(40)  NOT NULL,
  location      VARCHAR(120) NOT NULL,
  incident_date DATE NOT NULL,                         -- date lost / found
  description   TEXT NOT NULL,
  image_path    VARCHAR(80) NOT NULL DEFAULT '',
  status        ENUM('Pending','Matched','Claimed','Returned') NOT NULL DEFAULT 'Pending',
  reported_by   INT NOT NULL,
  returned_at   DATETIME NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_items_status (status),
  INDEX idx_items_by (reported_by),
  FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS claims (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  item_id       INT NOT NULL,
  claimant_id   INT NOT NULL,
  claimant_name VARCHAR(120) NOT NULL,
  student_id    VARCHAR(40)  NOT NULL,
  proof         TEXT NOT NULL,
  status        ENUM('Pending','Approved','Rejected') NOT NULL DEFAULT 'Pending',
  reviewed_by   INT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_claims_status (status),
  FOREIGN KEY (item_id)     REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Matches the administrator confirmed (possible matches themselves are computed live)
CREATE TABLE IF NOT EXISTS confirmed_matches (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  lost_item_id  INT NOT NULL,
  found_item_id INT NOT NULL,
  confirmed_by  INT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_match (lost_item_id, found_item_id),
  FOREIGN KEY (lost_item_id)  REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY (found_item_id) REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY (confirmed_by)  REFERENCES users(id) ON DELETE SET NULL
);

-- "Monitor system activities" from the paper
CREATE TABLE IF NOT EXISTS activity_log (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  actor_id   INT NULL,
  actor_name VARCHAR(120) NOT NULL,
  message    VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);