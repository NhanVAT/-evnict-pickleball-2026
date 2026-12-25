// Mã VĐV của CLB: slug không dấu của họ tên, ví dụ "Nguyễn Trung Hiếu" → "nguyen-trung-hieu".
// Mã sinh một lần rồi giữ nguyên dù tên đổi về sau, nên điểm CLB không bị đứt mạch.
import { normalize } from './util.js';

// Gộp khoảng trắng thừa để "Nguyễn  Văn A " và "Nguyễn Văn A" được coi là một tên
export const chuanHoaTen = name => String(name ?? '').trim().replace(/\s+/g, ' ');

export function taoSlugTuTen(name) {
  const slug = normalize(chuanHoaTen(name)).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'vdv';
}

// dsIdDaCo: mảng, Set hoặc object có khoá là mã đã dùng (vd /clb/players)
export function taoPlayerId(name, dsIdDaCo = []) {
  const idDaDung = dsIdDaCo instanceof Set ? dsIdDaCo
    : new Set(Array.isArray(dsIdDaCo) ? dsIdDaCo : Object.keys(dsIdDaCo ?? {}));
  const slugGoc = taoSlugTuTen(name);
  if (!idDaDung.has(slugGoc)) return slugGoc;
  let hauTo = 2;
  while (idDaDung.has(`${slugGoc}-${hauTo}`)) hauTo++;
  return `${slugGoc}-${hauTo}`;
}
