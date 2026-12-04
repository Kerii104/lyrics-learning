/**
 * Làm sạch metadata của LRCLIB. Rất nhiều bản ghi được đặt tên theo kiểu
 * "米津玄師  MV「Lemon」", "YOASOBI「アイドル」 Official Music Video" hoặc
 * "米津玄師  Kenshi Yonezu  - Lemon" (tên ca sĩ bị nhét vào tên bài).
 * Hàm này tách tên bài thật và tên ca sĩ để kết quả tìm kiếm dễ đọc và bớt trùng.
 */

const NOISE =
  /\b(official\s*(music\s*)?video|official\s*audio|official|lyric\s*video|lyrics?|mv|pmv|audio|visualizer|full|hd|hq|4k)\b/gi;

/** Chỉ dùng cho phần "thừa" quanh tên bài, không áp dụng lên tên bài thật. */
function tidy(value: string): string {
  return value
    .normalize("NFKC")
    .replace(NOISE, " ")
    .replace(/\s*[-–—・|/]\s*$/g, "")
    .replace(/^\s*[-–—・|/]\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function canonical(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

function same(a: string, b: string): boolean {
  return canonical(a) === canonical(b);
}

const BRACKET_RE = /[「『]([^」』]+)[」』]/;
const DASH_RE = /^(.*?)\s+[-–—]\s+(.*)$/;
const LEADING_TRACK_NUMBER_RE = /^\d{1,2}[.)]\s+/;
const TRAILING_NOISE_TAG_RE =
  /\s*[[(（【]\s*(official\s*(music\s*)?video|official\s*audio|lyrics?|lyric\s*video|mv|audio)\s*[\])）】]\s*$/i;

/** "米津玄師/未知/米津玄師" hoặc "米津玄師 Kenshi Yonezu" có chứa ca sĩ không? */
function mentions(left: string, artist: string): boolean {
  if (!artist) return false;
  const tokens = left.split(/[\s/,、&×・]+/).filter(Boolean);
  return tokens.some((token) => same(token, artist));
}

export function cleanTrack(rawTrack: string, rawArtist: string): { title: string; artist: string } {
  const track = rawTrack.normalize("NFKC").trim();
  let artist = rawArtist.normalize("NFKC").trim();
  let title = track;
  let hint = "";

  const bracket = track.match(BRACKET_RE);
  if (bracket && bracket.index !== undefined) {
    // "Ca sĩ  MV「Tên bài」" → tên bài nằm trong ngoặc, phần trước là ca sĩ.
    title = bracket[1].trim();
    hint = tidy(track.slice(0, bracket.index)) || tidy(track.slice(bracket.index + bracket[0].length));
  } else {
    // "Ca sĩ - Tên bài" hoặc "Tên bài - Ca sĩ".
    const dash = track.match(DASH_RE);
    if (dash) {
      const left = dash[1].trim();
      const right = dash[2].trim();
      if (artist && (same(left, artist) || mentions(left, artist))) {
        title = right;
        if (!same(left, artist)) hint = artist;
      } else if (artist && same(right, artist)) {
        title = left;
      }
    }
  }

  title = title
    .replace(LEADING_TRACK_NUMBER_RE, "")
    .replace(TRAILING_NOISE_TAG_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const messyArtist = !artist || same(artist, track) || BRACKET_RE.test(artist);
  if (messyArtist) {
    if (!hint && artist) {
      const artistBracket = artist.match(BRACKET_RE);
      if (artistBracket && artistBracket.index !== undefined) {
        hint = tidy(artist.slice(0, artistBracket.index));
      }
    }
    artist = hint || (same(artist, track) ? "" : artist);
  }

  return { title, artist };
}
