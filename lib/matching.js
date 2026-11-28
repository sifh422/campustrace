// ---------------------------------------------------------------------------
// Matching engine
//   score (0-100) = category (35) + location (25) + date (20) + keywords (20)
//
//   Location is scored from the place AND the GPS pins:
//     same place 25 · within 100 m 20 · same building 15 · within 300 m 12 · same zone 8
//   Distance is computed inside SQL with the haversine formula.
//   Keyword similarity (colour / brand / description words) is scored in JS.
// ---------------------------------------------------------------------------
const { all, get, run } = require('./db');
const { notify } = require('./notify');

const MIN_SCORE = 45;
const NOTIFY_SCORE = 55;

const CANDIDATE_SQL = (where) => `
SELECT x.*,
       CASE WHEN x.same_place = 1            THEN 25
            WHEN x.distance_m <= 100         THEN 20
            WHEN x.same_building = 1         THEN 15
            WHEN x.distance_m <= 300         THEN 12
            WHEN x.same_zone = 1             THEN 8
            ELSE 0 END AS location_score
FROM (
  SELECT li.lost_id, f.found_id, li.user_id AS owner_id, li.ref_code AS l_ref, f.ref_code AS f_ref,
         li.title AS l_title, li.description AS l_desc, li.color AS l_color, li.brand AS l_brand,
         f.title  AS f_title, f.description  AS f_desc, f.color  AS f_color, f.brand  AS f_brand,
         CASE WHEN f.category_id = li.category_id THEN 35 ELSE 0 END AS category_score,
         CASE WHEN julianday(f.found_date) - julianday(li.lost_date) <= 1  THEN 20
              WHEN julianday(f.found_date) - julianday(li.lost_date) <= 3  THEN 15
              WHEN julianday(f.found_date) - julianday(li.lost_date) <= 7  THEN 10
              WHEN julianday(f.found_date) - julianday(li.lost_date) <= 14 THEN 6
              ELSE 2 END AS date_score,
         (f.location_id = li.location_id) AS same_place,
         (fl.building = ll.building)      AS same_building,
         (fl.zone = ll.zone)              AS same_zone,
         ROUND(6371000 * acos(MIN(1, MAX(-1,
              sin(radians(COALESCE(li.latitude, ll.latitude))) * sin(radians(COALESCE(f.latitude, fl.latitude)))
            + cos(radians(COALESCE(li.latitude, ll.latitude))) * cos(radians(COALESCE(f.latitude, fl.latitude)))
            * cos(radians(COALESCE(f.longitude, fl.longitude) - COALESCE(li.longitude, ll.longitude))))))) AS distance_m
  FROM Lost_Items li
  JOIN Locations ll ON ll.location_id = li.location_id
  JOIN Found_Items f ON f.status IN ('available', 'claim_pending')
  JOIN Locations fl ON fl.location_id = f.location_id
  WHERE li.status IN ('open', 'matched')
    AND li.user_id <> f.user_id
    AND julianday(f.found_date) - julianday(li.lost_date) BETWEEN -1 AND 45
    AND ${where}
) x`;

const STOP = new Set(('the and with for from has have was are this that its near inside some very like one two small big new old '
  + 'item lost found colour color left kept back front side cover my our your got').split(' '));

function tokens(...texts) {
  return new Set(texts.join(' ').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter(t => t.length >= 3 && !STOP.has(t)));
}

const norm = s => String(s || '').trim().toLowerCase();
const sameish = (a, b) => a && b && (a === b || a.includes(b) || b.includes(a));

function keywordScore(c) {
  let score = 0;
  const common = [];
  if (sameish(norm(c.l_color), norm(c.f_color))) { score += 6; common.push(norm(c.f_color)); }
  if (sameish(norm(c.l_brand), norm(c.f_brand))) { score += 6; common.push(norm(c.f_brand)); }
  const a = tokens(c.l_title, c.l_desc), b = tokens(c.f_title, c.f_desc);
  const overlap = [...a].filter(t => b.has(t) && !common.includes(t));
  score += Math.min(8, overlap.length * 2);
  return { score: Math.min(20, score), terms: [...common, ...overlap].slice(0, 8) };
}

function upsert(c) {
  const kw = keywordScore(c);
  if (c.category_score === 0 && kw.score < 12) return null;
  const total = c.category_score + c.location_score + c.date_score + kw.score;
  if (total < MIN_SCORE) return null;

  const existing = get('SELECT match_id, status FROM Match_Records WHERE lost_id = ? AND found_id = ?', c.lost_id, c.found_id);
  if (existing && existing.status !== 'suggested') return null;
  run(`INSERT INTO Match_Records (lost_id, found_id, score, category_score, location_score, date_score, keyword_score, distance_m, matched_terms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (lost_id, found_id) DO UPDATE SET
         score = excluded.score, category_score = excluded.category_score, location_score = excluded.location_score,
         date_score = excluded.date_score, keyword_score = excluded.keyword_score, distance_m = excluded.distance_m,
         matched_terms = excluded.matched_terms`,
    c.lost_id, c.found_id, total, c.category_score, c.location_score, c.date_score, kw.score, c.distance_m, kw.terms.join(','));

  if (!existing && total >= NOTIFY_SCORE) {
    notify(c.owner_id, 'match', `Possible match for ${c.l_ref}`,
      `"${c.f_title}" (${c.f_ref}) looks ${Math.round(total)}% similar to your lost "${c.l_title}".`, `#/lost/${c.lost_id}`);
  }
  return total;
}

const matchLost = id => all(CANDIDATE_SQL('li.lost_id = ?'), id).map(upsert).filter(Boolean).length;
const matchFound = id => all(CANDIDATE_SQL('f.found_id = ?'), id).map(upsert).filter(Boolean).length;

// after an edit, drop stale suggestions and recompute
function rematchLost(id) { run("DELETE FROM Match_Records WHERE lost_id = ? AND status = 'suggested'", id); return matchLost(id); }
function rematchFound(id) { run("DELETE FROM Match_Records WHERE found_id = ? AND status = 'suggested'", id); return matchFound(id); }

module.exports = { matchLost, matchFound, rematchLost, rematchFound, keywordScore };
