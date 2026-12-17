CREATE TABLE communities (
  id          SERIAL PRIMARY KEY,
  slug        TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  admin_tg_id BIGINT NOT NULL,
  split_pct   INT NOT NULL DEFAULT 60,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  tg_id        BIGINT PRIMARY KEY,
  username     TEXT,
  first_name   TEXT,
  community_id INT REFERENCES communities(id),
  referred_by  BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX users_community_idx ON users(community_id);

CREATE TABLE cards (
  id         SERIAL PRIMARY KEY,
  slug       TEXT UNIQUE NOT NULL,
  name       TEXT NOT NULL,
  rarity     TEXT NOT NULL CHECK (rarity IN ('common','uncommon','rare','epic','legendary')),
  image_path TEXT NOT NULL
);
CREATE INDEX cards_rarity_idx ON cards(rarity);

CREATE TABLE inventory (
  id          SERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(tg_id),
  card_id     INT NOT NULL REFERENCES cards(id),
  source      TEXT NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  burned_at   TIMESTAMPTZ
);
CREATE INDEX inventory_user_live_idx ON inventory(user_id) WHERE burned_at IS NULL;

CREATE TABLE pity (
  user_id    BIGINT PRIMARY KEY REFERENCES users(tg_id),
  counter    INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE openings (
  id           SERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(tg_id),
  tier         INT NOT NULL,
  card_id      INT NOT NULL REFERENCES cards(id),
  inventory_id INT REFERENCES inventory(id),
  rolled_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX openings_user_idx ON openings(user_id, rolled_at DESC);

CREATE TABLE payments (
  id                         SERIAL PRIMARY KEY,
  telegram_payment_charge_id TEXT UNIQUE NOT NULL,
  user_id                    BIGINT NOT NULL REFERENCES users(tg_id),
  amount                     INT NOT NULL,
  purpose                    TEXT NOT NULL,
  meta                       JSONB NOT NULL DEFAULT '{}',
  community_id               INT REFERENCES communities(id),
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX payments_user_idx ON payments(user_id);
CREATE INDEX payments_community_idx ON payments(community_id);

CREATE TABLE listings (
  id           SERIAL PRIMARY KEY,
  seller_id    BIGINT NOT NULL REFERENCES users(tg_id),
  inventory_id INT UNIQUE NOT NULL REFERENCES inventory(id),
  price        INT NOT NULL CHECK (price > 0),
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','sold','cancelled')),
  buyer_id     BIGINT REFERENCES users(tg_id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sold_at      TIMESTAMPTZ
);
CREATE INDEX listings_open_idx ON listings(status) WHERE status = 'open';

CREATE TABLE upgrades (
  id                   SERIAL PRIMARY KEY,
  user_id              BIGINT NOT NULL REFERENCES users(tg_id),
  burned_inventory_ids INT[] NOT NULL,
  result_inventory_id  INT,
  success              BOOLEAN NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vip_passes (
  user_id    BIGINT PRIMARY KEY REFERENCES users(tg_id),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE referrals (
  invitee_id      BIGINT PRIMARY KEY REFERENCES users(tg_id),
  referrer_id     BIGINT NOT NULL REFERENCES users(tg_id),
  cases_remaining INT NOT NULL DEFAULT 3,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX referrals_referrer_idx ON referrals(referrer_id);

CREATE TABLE daily_claims (
  user_id     BIGINT NOT NULL REFERENCES users(tg_id),
  claimed_day DATE NOT NULL,
  streak      INT NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, claimed_day)
);

CREATE TABLE payout_ledger (
  id           SERIAL PRIMARY KEY,
  community_id INT NOT NULL REFERENCES communities(id),
  amount_stars INT NOT NULL,
  reason       TEXT NOT NULL,
  period_start DATE,
  period_end   DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX payout_community_idx ON payout_ledger(community_id);
