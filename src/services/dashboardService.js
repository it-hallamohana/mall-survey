import { supabase } from '../lib/supabase';
import { distributePctTenths } from '../utils/percentage';

// Helper to fetch ALL rows, bypassing Supabase's 1000-row default limit.
// Uses deterministic id ordering so multi-page pagination never skips or duplicates rows.
const fetchAllRows = async (tableName, selectColumns, filters) => {
  const PAGE_SIZE = 1000;
  let allData = [];
  let from = 0;
  let hasMore = true;

  while (hasMore) {
    let query = supabase
      .from(tableName)
      .select(selectColumns)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    query = applyFilters(query, filters);

    const { data, error } = await query;
    if (error) throw error;

    allData = allData.concat(data);

    if (data.length < PAGE_SIZE) {
      hasMore = false;
    } else {
      from += PAGE_SIZE;
    }
  }

  return allData;
};

const applyFilters = (query, filters) => {
  if (!filters) return query;
  
  let filteredQuery = query;
  
  // Batas tanggal memakai zona WIB (+07:00) agar sinkron dengan pengelompokan bulan di browser
  if (filters.dateFrom) {
    filteredQuery = filteredQuery.gte('created_at', `${filters.dateFrom}T00:00:00+07:00`);
  }
  if (filters.dateTo) {
    filteredQuery = filteredQuery.lte('created_at', `${filters.dateTo}T23:59:59.999+07:00`);
  }
  if (filters.ageGroup) {
    filteredQuery = filteredQuery.eq('age_group', filters.ageGroup);
  }
  if (filters.gender) {
    filteredQuery = filteredQuery.eq('gender', filters.gender);
  }
  if (filters.city) {
    filteredQuery = filteredQuery.ilike('city', `%${filters.city}%`);
  }
  if (filters.satisfactionLevel) {
    filteredQuery = filteredQuery.eq('satisfaction_level', filters.satisfactionLevel);
  }
  if (filters.visitPurpose) {
    filteredQuery = filteredQuery.eq('visit_purpose', filters.visitPurpose);
  }
  
  return filteredQuery;
};

// Normalisasi item JSONB array yang duplikat karena beda spasi/kapitalisasi/typo.
const JSONB_CANONICAL = {
  'cafe & coffee shop': 'Cafe & Coffee Shop',
  'spanduk/banner': 'Spanduk/Banner',
  'koran,majalah,radio/tv': 'Koran, Majalah, Radio/TV',
  'koran,majalah/radio/tv': 'Koran, Majalah, Radio/TV',
  'koran/majalah/radio/tv': 'Koran, Majalah, Radio/TV',
  'koran majalah/radio/tv': 'Koran, Majalah, Radio/TV',
  'koran majalan/radio/tv': 'Koran, Majalah, Radio/TV',
  'koran majalah radio/tv': 'Koran, Majalah, Radio/TV',
  'koran majalah radio tv': 'Koran, Majalah, Radio/TV',
  'teman/keluarga': 'Teman/Keluarga',
  'led/signage mall': 'LED/Signage Mall',
};

const normalizeJsonbItem = (item) => {
  if (!item) return item;
  const trimmed = item.trim();
  const key = trimmed.toLowerCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*,\s*/g, ',')
    .replace(/\s+/g, ' ');
  return JSONB_CANONICAL[key] || trimmed;
};

const processJsonbArray = (data, field) => {
  const counts = {};
  data.forEach(row => {
    if (row[field] && Array.isArray(row[field])) {
      row[field].forEach(item => {
        const normalized = normalizeJsonbItem(item);
        counts[normalized] = (counts[normalized] || 0) + 1;
      });
    }
  });
  return Object.keys(counts).map(name => ({ name, value: counts[name] })).sort((a, b) => b.value - a.value);
};

const normalizeCity = (city) => {
  if (!city) return 'Lainnya';
  const c = city.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim().toLowerCase();
  
  // Deteksi variasi & typo Pekanbaru
  if (
    c === 'pku' ||
    c === 'pkku' ||
    c.includes('pekanbaru') ||
    c.includes('pekannbaru') ||
    c.includes('pekanbru') ||
    c.includes('pekanabru') ||
    c.includes('pekanbatu') ||
    c.includes('pekanbatru') ||
    c.includes('pekanbabatu') ||
    c.includes('pekanbarh') ||
    c.includes('pekabaru') ||
    c.includes('pkanbaru') ||
    c.includes('prkanbaru') ||
    c.includes('perkanbaru') ||
    c.includes('peikanbaru') ||
    c.includes('pelanbaru') ||
    c.includes('pekan baru') ||
    c.includes('panam') ||
    c.includes('rumbai') ||
    c.includes('marpoyan') ||
    c.includes('tampang') ||
    c.includes('sukajadi') ||
    c.includes('harapan raya') ||
    c.includes('pasir putih') ||
    c.includes('jalan ') ||
    c.includes('jln ') ||
    c.includes('jl.') ||
    c.includes('jl ')
  ) {
    return 'Pekanbaru';
  }

  // Deteksi variasi Kampar / Bangkinang
  if (c.includes('kampar') || c.includes('bangkinang') || c.includes('siak hulu') || c.includes('kubang') || c.includes('tapung') || c.includes('petapahan')) {
    return 'Kampar';
  }

  // Deteksi variasi Dumai
  if (c.includes('dumai')) {
    return 'Dumai';
  }

  // Deteksi variasi Duri / Bengkalis
  if ((c.includes('duri') && !c.includes('durian')) || c.includes('bengkalis') || c.includes('mandau')) {
    return 'Duri / Bengkalis';
  }

  // Deteksi Siak
  if ((c.includes('siak') && !c.includes('siak hulu')) || c.includes('perawang')) {
    return 'Siak';
  }

  // Deteksi Pelalawan / Pangkalan Kerinci
  if (c.includes('pelalawan') || c.includes('kerinci')) {
    return 'Pelalawan';
  }

  // Deteksi Kuansing / Teluk Kuantan
  if (c.includes('kuansing') || c.includes('kuantan')) {
    return 'Kuantan Singingi';
  }

  // Deteksi Rohul / Pasir Pengaraian
  if (c.includes('rohul') || c.includes('rokan hulu') || c.includes('pasir')) {
    return 'Rokan Hulu';
  }

  // Deteksi Rohil / Bagan
  if (c.includes('rohil') || c.includes('rokan hilir') || c.includes('bagan')) {
    return 'Rokan Hilir';
  }

  // Deteksi Inhu / Rengat
  if (c.includes('inhu') || c.includes('indragiri hulu') || c.includes('rengat')) {
    return 'Indragiri Hulu';
  }

  // Deteksi Inhil / Tembilahan
  if (c.includes('inhil') || c.includes('indragiri hilir') || c.includes('tembilahan')) {
    return 'Indragiri Hilir';
  }

  // Title Case untuk kota lainnya
  return city
    .trim()
    .split(' ')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
};

const ORDINAL_ORDERS = {
  age_group: ['< 17 Tahun', '17–24 Tahun', '25–34 Tahun', '35–54 Tahun', '> 55 Tahun'],
  visit_frequency: ['Pertama kali', '1–2 kali per bulan', '1 kali per minggu', '> 2 kali per minggu'],
  visit_duration: ['< 1 jam', '1–2 jam', '2–3 jam', '> 3 jam'],
  estimated_spending: ['< Rp100.000', 'Rp100.000–Rp500.000', '> Rp500.000'],
  satisfaction_level: ['Kurang Puas', 'Cukup', 'Puas', 'Sangat Puas'],
  revisit_intention: ['Ya', 'Mungkin', 'Tidak'],
  family_entertainment_importance: ['Tidak penting', 'Biasa saja', 'Penting', 'Sangat penting'],
  event_visit_interest: ['Kurang tertarik', 'Tertarik', 'Sangat tertarik'],
  food_variety: ['Kurang beragam', 'Cukup lengkap', 'Sangat lengkap'],
};

const processField = (data, field) => {
  const counts = {};
  data.forEach(row => {
    if (row[field]) {
      counts[row[field]] = (counts[row[field]] || 0) + 1;
    }
  });
  return Object.keys(counts).map(name => ({ name, value: counts[name] })).sort((a, b) => b.value - a.value);
};

const processFieldOrdered = (data, field) => {
  const counts = {};
  data.forEach(row => {
    if (row[field]) {
      const val = field === 'revisit_intention' && row[field] === 'Yes' ? 'Ya' : row[field];
      counts[val] = (counts[val] || 0) + 1;
    }
  });

  if (ORDINAL_ORDERS[field]) {
    return ORDINAL_ORDERS[field].map(name => ({
      name,
      value: counts[name] || 0
    }));
  }

  return Object.keys(counts).map(name => ({ name, value: counts[name] })).sort((a, b) => b.value - a.value);
};

// Hitung persentase Puas+Sangat Puas dan Kembali (Ya) dari distribusi yang persis sama dengan Donut chart
// menggunakan Largest Remainder Method (0,1%) agar KPI card dan Donut chart 100% sinkron.
const computeSyncedSatisfactionAndRevisit = (data) => {
  const satDist = processFieldOrdered(data, 'satisfaction_level');
  const satTenths = distributePctTenths(satDist.map(d => d.value));
  let satPosTenths = 0;
  satDist.forEach((d, idx) => {
    if (d.name === 'Puas' || d.name === 'Sangat Puas') satPosTenths += satTenths[idx];
  });

  const revDist = processFieldOrdered(data, 'revisit_intention');
  const revTenths = distributePctTenths(revDist.map(d => d.value));
  let revYesTenths = 0;
  revDist.forEach((d, idx) => {
    if (d.name === 'Ya') revYesTenths += revTenths[idx];
  });

  return {
    satDist,
    revDist,
    satisfiedPercentage: satPosTenths / 10,
    revisitPercentage: revYesTenths / 10,
  };
};

const buildStatsFromRows = (data) => {
  const totalResponses = data.length;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  let todayResponses = 0;
  let monthResponses = 0;
  data.forEach(row => {
    const d = new Date(row.created_at);
    if (d >= today) todayResponses++;
    if (d >= monthStart) monthResponses++;
  });

  const { satDist, satisfiedPercentage, revisitPercentage } = computeSyncedSatisfactionAndRevisit(data);

  return {
    totalResponses,
    todayResponses,
    monthResponses,
    revisitPercentage,
    satisfiedPercentage,
    satisfactionDistribution: satDist,
  };
};

const buildDemographicsFromRows = (data) => {
  const cityCounts = {};
  data.forEach(row => {
    if (row.city) {
      const normalized = normalizeCity(row.city);
      cityCounts[normalized] = (cityCounts[normalized] || 0) + 1;
    }
  });
  const normalizedCities = Object.keys(cityCounts)
    .map(name => ({ name, value: cityCounts[name] }))
    .sort((a, b) => b.value - a.value);

  return {
    ageGroups: processFieldOrdered(data, 'age_group'),
    genders: processField(data, 'gender'),
    cities: normalizedCities.slice(0, 10),
  };
};

const buildBehaviorFromRows = (data) => ({
  visitFrequency: processFieldOrdered(data, 'visit_frequency'),
  visitPurpose: processField(data, 'visit_purpose'),
  companions: processField(data, 'companions'),
  visitDuration: processFieldOrdered(data, 'visit_duration'),
  estimatedSpending: processFieldOrdered(data, 'estimated_spending'),
});

const buildFnbFromRows = (data) => ({
  foodVariety: processFieldOrdered(data, 'food_variety'),
  desiredFnbTenants: processJsonbArray(data, 'desired_fnb_tenants'),
  diningFactors: processJsonbArray(data, 'dining_factors'),
  requestedTenants: data.map(r => r.requested_tenants).filter(t => t && t.trim() !== ''),
});

const buildEntertainmentFromRows = (data) => ({
  entertainmentAreas: processJsonbArray(data, 'entertainment_areas'),
  familyEntertainmentImportance: processFieldOrdered(data, 'family_entertainment_importance'),
  desiredEvents: processJsonbArray(data, 'desired_events'),
  eventVisitInterest: processFieldOrdered(data, 'event_visit_interest'),
});

const buildPromoFromRows = (data) => ({
  preferredPromotions: processJsonbArray(data, 'preferred_promotions'),
  promotionInfoSources: processJsonbArray(data, 'promotion_information_sources'),
  effectiveMediaChannels: processJsonbArray(data, 'effective_media_channels'),
});

const buildExperienceFromRows = (data) => ({
  satisfactionLevel: processFieldOrdered(data, 'satisfaction_level'),
  revisitIntention: processFieldOrdered(data, 'revisit_intention'),
  visitorSuggestions: data.map(r => r.visitor_suggestions).filter(t => t && t.trim() !== ''),
});

// Fetch satu snapshot data utuh agar semua section & KPI card 100% sinkron tanpa race condition
export const fetchDashboardBundle = async (filters) => {
  const cols = [
    'id', 'created_at', 'age_group', 'gender', 'city',
    'visit_frequency', 'visit_purpose', 'companions', 'visit_duration', 'estimated_spending',
    'food_variety', 'desired_fnb_tenants', 'dining_factors', 'requested_tenants',
    'entertainment_areas', 'family_entertainment_importance', 'desired_events', 'event_visit_interest',
    'preferred_promotions', 'promotion_information_sources', 'effective_media_channels',
    'satisfaction_level', 'revisit_intention', 'visitor_suggestions',
  ].join(', ');
  const data = await fetchAllRows('survey_responses', cols, filters);
  return {
    stats: buildStatsFromRows(data),
    demographics: buildDemographicsFromRows(data),
    behavior: buildBehaviorFromRows(data),
    fnb: buildFnbFromRows(data),
    entertainment: buildEntertainmentFromRows(data),
    promo: buildPromoFromRows(data),
    experience: buildExperienceFromRows(data),
  };
};

export const fetchSurveyStats = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, created_at, revisit_intention, satisfaction_level', filters);
  return buildStatsFromRows(data);
};

const pad2 = (n) => String(n).padStart(2, '0');
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// Tren bulanan: abaikan filter tanggal, tapi hormati filter lain (usia, gender, dll).
export const fetchMonthlyTrend = async (filters) => {
  const nonDateFilters = { ...(filters || {}), dateFrom: '', dateTo: '' };
  const data = await fetchAllRows('survey_responses', 'id, created_at, satisfaction_level, revisit_intention', nonDateFilters);

  const buckets = {};
  let minDate = null;

  data.forEach(row => {
    const d = new Date(row.created_at);
    if (isNaN(d)) return;
    if (!minDate || d < minDate) minDate = d;
    const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    if (!buckets[key]) buckets[key] = { rows: [], days: {} };
    const b = buckets[key];
    b.rows.push(row);
    const day = d.getDate();
    b.days[day] = (b.days[day] || 0) + 1;
  });

  if (!minDate) return [];

  const now = new Date();
  const months = [];
  let y = minDate.getFullYear();
  let m = minDate.getMonth();
  while (y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth())) {
    const key = `${y}-${pad2(m + 1)}`;
    const b = buckets[key] || { rows: [], days: {} };
    const total = b.rows.length;
    const { satisfiedPercentage, revisitPercentage } = total
      ? computeSyncedSatisfactionAndRevisit(b.rows)
      : { satisfiedPercentage: 0, revisitPercentage: 0 };
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const daily = Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1, value: b.days[i + 1] || 0 }));
    months.push({
      key,
      year: y,
      month: m,
      label: `${MONTH_SHORT[m]} ${String(y).slice(2)}`,
      longLabel: `${MONTH_LONG[m]} ${y}`,
      dateFrom: `${y}-${pad2(m + 1)}-01`,
      dateTo: `${y}-${pad2(m + 1)}-${pad2(daysInMonth)}`,
      total,
      satisfiedPct: satisfiedPercentage,
      revisitPct: revisitPercentage,
      daily,
    });
    m++;
    if (m > 11) { m = 0; y++; }
  }
  return months;
};

export const fetchDemographicsData = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, age_group, gender, city', filters);
  return buildDemographicsFromRows(data);
};

export const fetchBehaviorData = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, visit_frequency, visit_purpose, companions, visit_duration, estimated_spending', filters);
  return buildBehaviorFromRows(data);
};

export const fetchFnbData = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, food_variety, desired_fnb_tenants, dining_factors, requested_tenants', filters);
  return buildFnbFromRows(data);
};

export const fetchEntertainmentData = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, entertainment_areas, family_entertainment_importance, desired_events, event_visit_interest', filters);
  return buildEntertainmentFromRows(data);
};

export const fetchPromoData = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, preferred_promotions, promotion_information_sources, effective_media_channels', filters);
  return buildPromoFromRows(data);
};

export const fetchExperienceData = async (filters) => {
  const data = await fetchAllRows('survey_responses', 'id, satisfaction_level, revisit_intention, visitor_suggestions', filters);
  return buildExperienceFromRows(data);
};

export const fetchResponses = async (filters, page = 1, pageSize = 10, sortField = 'created_at', sortDirection = 'desc', searchTerm = '') => {
  let query = supabase
    .from('survey_responses')
    .select('id, created_at, visitor_name, age_group, gender, city, visit_purpose, satisfaction_level, revisit_intention', { count: 'exact' });
    
  query = applyFilters(query, filters);
  
  if (searchTerm) {
    query = query.or(`visitor_name.ilike.%${searchTerm}%,city.ilike.%${searchTerm}%`);
  }
  
  if (sortField) {
    query = query.order(sortField, { ascending: sortDirection === 'asc' });
  }
  
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  query = query.range(from, to);
  
  const { data, count, error } = await query;
  if (error) throw error;
  
  return { data, count };
};

export const fetchResponseDetail = async (id) => {
  const { data, error } = await supabase
    .from('survey_responses')
    .select('*')
    .eq('id', id)
    .single();
    
  if (error) throw error;
  return data;
};

export const exportResponses = async (filters) => {
  const data = await fetchAllRows('survey_responses', '*', filters);
  data.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return data;
};
