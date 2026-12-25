import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taoPlayerId, taoSlugTuTen, chuanHoaTen } from '../public/js/player-id.js';

test('slug bỏ dấu, chữ đ, khoảng trắng và ký tự lạ', () => {
  assert.equal(taoSlugTuTen('Vận Động Viên Số Một'), 'van-dong-vien-so-mot');
  assert.equal(taoSlugTuTen('VĐV 01'), 'vdv-01');
  assert.equal(taoSlugTuTen('  Đội   thử (mẫu) - Ưu tiên  '), 'doi-thu-mau-uu-tien');
  assert.equal(taoSlugTuTen('Ưng Ửng Ữ'), 'ung-ung-u');
});

test('tên rỗng hoặc toàn ký tự lạ vẫn có mã', () => {
  assert.equal(taoSlugTuTen(''), 'vdv');
  assert.equal(taoSlugTuTen(null), 'vdv');
  assert.equal(taoPlayerId('???', ['vdv']), 'vdv-2');
});

test('chuẩn hoá tên gộp khoảng trắng thừa', () => {
  assert.equal(chuanHoaTen('  VĐV   A01 '), 'VĐV A01');
});

test('trùng mã thì thêm -2, -3; nhận mảng, Set hoặc object', () => {
  assert.equal(taoPlayerId('VĐV 01'), 'vdv-01');
  assert.equal(taoPlayerId('VĐV 01', ['vdv-01']), 'vdv-01-2');
  assert.equal(taoPlayerId('VĐV 01', new Set(['vdv-01', 'vdv-01-2'])), 'vdv-01-3');
  assert.equal(taoPlayerId('VĐV 01', { 'vdv-01': {}, 'vdv-01-2': {}, 'vdv-01-3': {} }), 'vdv-01-4');
  assert.equal(taoPlayerId('VĐV 02', { 'vdv-01': {} }), 'vdv-02');
});
