// Order-independent name search. A keyword such as "Nam Tran" matches the name "Tran Van Nam": the keyword is split into
// words and the column must contain every word, in any order. Single-word keywords behave like a plain substring match.
const MAX_WORDS = 6;

function escapeLike(word) {
  return word.replace(/[\\%_]/g, '\\$&');
}

function nameWords(keyword) {
  if (typeof keyword !== 'string') return [];
  return keyword.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
}

// Pushes one LIKE pattern per word onto `values` and returns the SQL predicate (never empty for a non-blank keyword).
function nameMatchSql(column, keyword, values) {
  const words = nameWords(keyword);
  if (!words.length) return null;
  const parts = words.map((word) => {
    values.push(`%${escapeLike(word)}%`);
    return `${column} ILIKE $${values.length} ESCAPE '\\'`;
  });
  return parts.length === 1 ? parts[0] : `(${parts.join(' AND ')})`;
}

module.exports = { nameMatchSql, nameWords, escapeLike };
