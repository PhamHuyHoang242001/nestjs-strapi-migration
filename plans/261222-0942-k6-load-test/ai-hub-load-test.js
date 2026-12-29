// Giả lập người dùng AI-HUB: mở danh sách -> xem chi tiết -> thỉnh thoảng tìm kiếm.
// Chỉ gọi API đọc (GET), không tạo hay sửa dữ liệu.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || '').replace(/\/+$/, '');
const PROFILE = __ENV.PROFILE || 'smoke';
const MAX = Number(__ENV.USERS || 100); // số user ảo cao nhất

// tokens.txt: mỗi dòng 1 token, nằm cùng thư mục với file này
const TOKENS = open('./tokens.txt')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)
  .map((t) => t.trim().replace(/^Bearer\s+/i, ''))
  .filter(Boolean);

if (!BASE_URL) throw new Error('Thieu BASE_URL, vi du: -e BASE_URL=https://ten-mien/api');
if (!TOKENS.length) throw new Error('File tokens.txt dang rong');

const PROFILES = {
  // Kiểm tra script và token có chạy không
  smoke: [{ duration: '30s', target: 1 }],
  // Tải dự kiến hằng ngày
  load: [
    { duration: '2m', target: MAX },
    { duration: '5m', target: MAX },
    { duration: '1m', target: 0 },
  ],
  // Tăng từng nấc để tìm điểm bắt đầu chậm / lỗi
  stress: [
    { duration: '1m', target: Math.ceil(MAX * 0.25) },
    { duration: '2m', target: Math.ceil(MAX * 0.25) },
    { duration: '1m', target: Math.ceil(MAX * 0.5) },
    { duration: '2m', target: Math.ceil(MAX * 0.5) },
    { duration: '1m', target: Math.ceil(MAX * 0.75) },
    { duration: '2m', target: Math.ceil(MAX * 0.75) },
    { duration: '1m', target: MAX },
    { duration: '2m', target: MAX },
    { duration: '1m', target: 0 },
  ],
  // User vào ồ ạt trong 10 giây
  spike: [
    { duration: '1m', target: Math.ceil(MAX * 0.1) },
    { duration: '10s', target: MAX },
    { duration: '1m', target: MAX },
    { duration: '10s', target: Math.ceil(MAX * 0.1) },
    { duration: '2m', target: Math.ceil(MAX * 0.1) },
  ],
  // Chạy lâu để tìm rò RAM / cạn kết nối DB
  soak: [
    { duration: '5m', target: MAX },
    { duration: '1h', target: MAX },
    { duration: '2m', target: 0 },
  ],
};
if (!PROFILES[PROFILE]) throw new Error(`PROFILE phai la: ${Object.keys(PROFILES).join(', ')}`);

export const options = {
  scenarios: {
    users: { executor: 'ramping-vus', startVUs: 1, stages: PROFILES[PROFILE], gracefulRampDown: '30s' },
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    // Lỗi quá 10% thì tự dừng, tránh làm sập hệ thống
    http_req_failed: ['rate<0.01', { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '20s' }],
    http_req_duration: ['p(95)<1000'],
    // Khai báo riêng để bảng kết quả hiện thời gian của từng loại API
    'http_req_duration{name:list}': ['p(95)<1000'],
    'http_req_duration{name:detail}': ['p(95)<1000'],
    'http_req_duration{name:search}': ['p(95)<2000'],
    'http_req_duration{name:latest}': ['p(95)<1000'],
  },
};

const rateLimited = new Counter('loi_429_rate_limit');
const unauthorized = new Counter('loi_401_403_token');
const serverError = new Counter('loi_5xx_server');

const MODULES = ['/v1/ai-hub/api-catalog/items', '/v1/ai-hub/coworker/items', '/v1/prompt/items', '/v1/skill/items'];
const KEYWORDS = ['api', 'data', 'report', 'khach hang', 'tin dung', 'ai', 'test', 'bao cao'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const think = (min, max) => sleep(min + Math.random() * (max - min)); // user dừng lại để đọc

function get(path, name) {
  const res = http.get(BASE_URL + path, {
    headers: { Authorization: `Bearer ${TOKENS[(__VU - 1) % TOKENS.length]}` },
    tags: { name },
    timeout: '30s',
  });
  if (res.status === 429) rateLimited.add(1);
  else if (res.status === 401 || res.status === 403) unauthorized.add(1);
  else if (res.status >= 500) serverError.add(1);
  check(res, { 'status 200': (r) => r.status === 200 });
  if (PROFILE === 'smoke') console.log(`${res.status}  ${Math.round(res.timings.duration)}ms  ${path}`);
  return res;
}

export default function () {
  if (__ITER === 0) get('/v1/asset-hub/latest', 'latest'); // trang chủ, gọi 1 lần khi mới vào

  const base = pick(MODULES);
  const page = 1 + Math.floor(Math.random() * 3);
  const list = get(`${base}?page=${page}&limit=20`, 'list');
  think(2, 5);

  let rows = [];
  if (list.status === 200) {
    try {
      rows = list.json('data') || [];
    } catch (e) {
      rows = [];
    }
  }
  if (rows.length) {
    get(`${base}/${pick(rows).id}`, 'detail');
    think(3, 8);
  }

  if (Math.random() < 0.3) {
    get(`${base}?page=1&limit=20&search=${encodeURIComponent(pick(KEYWORDS))}`, 'search');
    think(2, 5);
  }
}
