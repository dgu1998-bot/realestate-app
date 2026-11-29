const UPSTREAM = 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade';
const field = (xml, name) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1]?.trim() || '';
const xmlErrors = { '04': '공공데이터 API가 HTTP 오류를 반환했습니다. 제공기관 상태와 호출 환경 확인이 필요합니다.', '05': '공공데이터 API의 응답 시간이 초과되었습니다.', '20': '공공데이터 API 이용 승인 상태를 확인해 주세요.', '22': '공공데이터 API의 일일 조회 한도를 초과했습니다.', '30': '공공데이터 인증키 등록 상태를 확인해 주세요.', '31': '공공데이터 API 이용 기간을 확인해 주세요.' };
export function normalizeKey(value) {
  const key = value.trim();
  try { return decodeURIComponent(key); } catch { return key; }
}
export function upstreamError(xml) {
  const code = field(xml, 'returnReasonCode') || field(xml, 'resultCode');
  if (code && !['0', '00', '000'].includes(code)) return { code, message: xmlErrors[code] || '공공데이터 API가 오류를 반환했습니다.' };
  if (/<OpenAPI_ServiceResponse[\s>]/.test(xml)) return { code: code || 'UNKNOWN', message: '공공데이터 API가 오류 응답을 반환했습니다.' };
  return null;
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (status, message, extra = {}) => res.status(status).json({ message, ...extra });
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return fail(405, '조회 요청은 POST 방식만 허용됩니다.'); }
  let input;
  try { input = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return fail(400, '조회 조건을 읽지 못했습니다.'); }
  const { code, month, pageNo = 1 } = input || {};
  if (!/^\d{5}$/.test(String(code)) || !/^\d{4}(0[1-9]|1[0-2])$/.test(String(month)) || !Number.isInteger(pageNo) || pageNo < 1 || pageNo > 100) return fail(400, '지역코드·계약월·페이지를 확인해 주세요.');
  const secret = process.env.PUBLIC_DATA_SERVICE_KEY;
  if (!secret?.trim()) return fail(503, '테스트 서버에 공공데이터 인증키 설정이 필요합니다.', { errorCode: 'MISSING_SERVICE_KEY' });
  const target = new URL(UPSTREAM);
  target.search = new URLSearchParams({ serviceKey: normalizeKey(secret), LAWD_CD: code, DEAL_YMD: month, pageNo: String(pageNo), numOfRows: '1000' }).toString();
  try {
    const upstream = await fetch(target, { headers: { Accept: 'application/xml, text/xml' }, signal: AbortSignal.timeout(20000) });
    const body = await upstream.text();
    if (!upstream.ok) return fail(502, `공공데이터 API 연결 오류 (HTTP ${upstream.status})`);
    const error = upstreamError(body);
    if (error) return fail(502, `${error.message} (코드 ${error.code})`, { upstreamCode: error.code });
    if (!/<response[\s>]/i.test(body) || !/<items(?:\s|>|\/)/i.test(body)) return fail(502, '공공데이터 API 응답 형식을 확인할 수 없습니다.');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send(body);
  } catch (err) {
    return fail(502, ['TimeoutError', 'AbortError'].includes(err.name) ? '공공데이터 API 응답 시간이 초과되었습니다. 다시 시도해 주세요.' : '공공데이터 API에 연결하지 못했습니다. 다시 시도해 주세요.');
  }
}
