import { tournamentLevel, type Level } from './tournamentLevels';

// ISO host codes are a fallback for zonal draws without an OrganizerCode.
const regions = {
  AVC: 'AF AS AU BH BD BT BN KH CN CK FJ PF GU HK IN ID IR IQ JP JO KZ KI KP KR KW KG LA LB MO MY MV MH FM MN MM NP NC NZ MP OM PK PW PS PG PH QA WS SA SG SB LK SY TW TJ TH TL TO TM TV AE UZ VU VN YE NR NU TK WF',
  CAVB: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW RE YT',
  CEV: 'AL AD AM AT AZ BY BE BA BG HR CY CZ DK EE FO FI FR GE DE GB GR HU IS IE IL IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH TR UA GI GL',
  CSV: 'AR BO BR CL CO EC GY PY PE UY VE GF',
  NORCECA: 'AI AG AW BS BB BZ BM BQ CA KY CR CU CW DM DO SV GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF VC SX SR TT TC US VG VI',
};

export const confederations = Object.keys(regions);
const byCountry = new Map<string, string>();
for (const [confederation, codes] of Object.entries(regions)) {
  for (const code of codes.split(' ')) byCountry.set(code, confederation);
}
export const nations = Array.from(byCountry.keys());

export interface Classification {
  level: Level;
  organizer: string;
  country: string;
}

export function classifyDraw(name: string, type = '', organizer = '', country = ''): Classification {
  return { level: tournamentLevel(name, type, organizer), organizer, country };
}

export function matchesGeography(
  info: Classification, host: string, zonal: readonly string[], national: readonly string[]
) {
  const country = (host || info.country).toUpperCase();
  if (info.level === 'national') return !national.length || national.includes(country);
  if (info.level !== 'zonal' || !zonal.length) return true;
  const organizer = info.organizer.toUpperCase();
  const region = confederations.includes(organizer) ? organizer : byCountry.get(country);
  return !!region && zonal.includes(region);
}
