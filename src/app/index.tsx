import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  Switch,
  ActivityIndicator,
  Modal,
  TextInput,
  I18nManager,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';

type TabKey = 'home' | 'quran' | 'qibla' | 'tasbih' | 'settings';
type LangKey = 'ar' | 'tr' | 'en';
type PrayerKey = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';
type PrayerKind = 'mosque' | 'home' | 'alone' | 'qada';

interface LocationItem { id: string; name: string; lat: number; lon: number; }
interface Country { id: string; name: Record<LangKey, string>; cities: LocationItem[]; }
interface SurahMeta { number: number; name: string; englishName: string; numberOfAyahs: number; }
interface AyahWithTafsir { numberInSurah: number; text: string; tafsir: string; }

interface PersistedState {
  prayerLog: Record<PrayerKey, PrayerKind | null>;
  totalHasanat: number;
  tasbihCount: number;
  dhikrIndex: number;
  lang: LangKey;
  cityLabel: string;
  notificationsEnabled: boolean;
  selectedAdhanId?: string;
}

const STORAGE_FILE = `${FileSystem.documentDirectory || ''}praythe5_state.json`;

const DEFAULT_PRAYER_LOG: Record<PrayerKey, PrayerKind | null> = {
  Fajr: null,
  Dhuhr: null,
  Asr: null,
  Maghrib: null,
  Isha: null,
};

const PRAYER_HASANAT: Record<PrayerKind, number> = {
  mosque: 100,
  home: 60,
  alone: 40,
  qada: 0,
};

const COUNTRIES: Country[] = [
  { id: 'tr', name: { ar: 'تركيا', tr: 'Türkiye', en: 'Turkey' }, cities: [
    { id: 'ist', name: 'إسطنبول', lat: 41.0082, lon: 28.9784 },
    { id: 'ank', name: 'أنقرة', lat: 39.9334, lon: 32.8597 },
    { id: 'izm', name: 'إزمير', lat: 38.4237, lon: 27.1428 },
  ]},
  { id: 'sy', name: { ar: 'سوريا', tr: 'Suriye', en: 'Syria' }, cities: [
    { id: 'dam', name: 'دمشق', lat: 33.5138, lon: 36.2765 },
    { id: 'hal', name: 'حلب', lat: 36.2013, lon: 37.1612 },
  ]},
  { id: 'sa', name: { ar: 'السعودية', tr: 'Suudi Arabistan', en: 'Saudi Arabia' }, cities: [
    { id: 'ryd', name: 'الرياض', lat: 24.7136, lon: 46.6753 },
    { id: 'jed', name: 'جدة', lat: 21.4858, lon: 39.1925 },
  ]},
];

const SHAIKHS = [
  { id: 'luhaidan', name: 'محمد اللحيدان', bases: ['https://server8.mp3quran.net/lhdan/', 'https://download.quranicaudio.com/quran/muhammad_al_luhaidan/'] },
  { id: 'muaiqly', name: 'ماهر المعيقلي', bases: ['https://server12.mp3quran.net/maher/', 'https://download.quranicaudio.com/quran/maher_al_muaiqly/'] },
  { id: 'saqeer', name: 'يوسف الصقير', bases: ['https://download.quranicaudio.com/quran/saqeer/'] },
  { id: 'dossari', name: 'ياسر الدوسري', bases: ['https://server11.mp3quran.net/yasser/', 'https://download.quranicaudio.com/quran/yasser_ad-dussary/'] },
  { id: 'basit', name: 'عبد الباسط عبد الصمد', bases: ['https://server7.mp3quran.net/basit/', 'https://download.quranicaudio.com/quran/abdul_basit_murattal/'] },
];

const ADHKAR = [
  { label: 'سبحان الله وبحمده', target: 33, hasanatPerCount: 10 },
  { label: 'الحمد لله', target: 33, hasanatPerCount: 10 },
  { label: 'الله أكبر', target: 34, hasanatPerCount: 10 },
  { label: 'لا إله إلا الله', target: 100, hasanatPerCount: 10 },
  { label: 'اللهم صلِّ على محمد', target: 100, hasanatPerCount: 10 },
];

const ADHAN_VOICES = [
  {
    id: 'alafasy_adhan',
    label: 'مشاري العفاسي',
    trimStart: 0,
    urls: [
      'https://cdn.aladhan.com/audio/adhans/a1.mp3',
      'https://download.quranicaudio.com/adhan/adhan_makkah.mp3',
    ],
  },
  {
    id: 'madinah_adhan',
    label: 'المدينة المنورة',
    trimStart: 0,
    urls: [
      'https://cdn.aladhan.com/audio/adhans/a3.mp3',
      'https://download.quranicaudio.com/adhan/adhan_madinah.mp3',
    ],
  },
  {
    id: 'aqsa_adhan',
    label: 'المسجد الأقصى',
    trimStart: 0,
    urls: [
      'https://cdn.aladhan.com/audio/adhans/a4.mp3',
      'https://cdn.aladhan.com/audio/adhans/a2.mp3',
    ],
  },
  {
    id: 'egypt_adhan',
    label: 'أذان مصر',
    trimStart: 0,
    urls: [
      'https://cdn.aladhan.com/audio/adhans/a5.mp3',
      'https://cdn.aladhan.com/audio/adhans/a1.mp3',
    ],
  },
];

const UI_TEXT: Record<LangKey, any> = {
  ar: { greeting: 'السلام عليكم يا عمر', nextPrayer: 'الصلاة القادمة', prayerLogTitle: 'سجل الصلوات (خيار واحد لكل صلاة)', mosque: 'مسجد', homeKind: 'بيت', alone: 'منفرد', qada: 'قضاء', quranTitle: 'القرآن الكريم (114 سورة)', selectSheikh: 'اختيار الشيخ', selectSurah: 'اختيار السورة', qiblaTitle: 'القبلة', tasbihTitle: 'المسبحة الإلكترونية', reset: 'تصفير', settingsTitle: 'الإعدادات', language: 'لغة التطبيق', notifications: 'تنبيهات الأذان لكل صلاة', testAdhan: 'اختبار صوت الأذان', stopAdhan: 'إيقاف الأذان', statsTitle: 'إحصائيات السجل', homeTab: 'الرئيسية', quranTab: 'القرآن', qiblaTab: 'القبلة', tasbihTab: 'المسبحة', settingsTab: 'الإعدادات', prayers: { Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' } },
  tr: { greeting: 'Selamünaleyküm Ömer', nextPrayer: 'Sıradaki Vakit', prayerLogTitle: 'Namaz Kaydı (Tek Seçim)', mosque: 'Cami', homeKind: 'Ev', alone: 'Bireysel', qada: 'Kaza', quranTitle: 'Kur’an-ı Kerim (114 Sure)', selectSheikh: 'Hafız Seç', selectSurah: 'Sure Seç', qiblaTitle: 'Kıble', tasbihTitle: 'Dijital Tesbih', reset: 'Sıfırla', settingsTitle: 'Ayarlar', language: 'Uygulama Dili', notifications: 'Ezan Bildirimleri', testAdhan: 'Ezan Sesini Test Et', stopAdhan: 'Ezanı Durdur', statsTitle: 'Kayıt İstatistikleri', homeTab: 'Ana Sayfa', quranTab: 'Kur’an', qiblaTab: 'Kıble', tasbihTab: 'Tesbih', settingsTab: 'Ayarlar', prayers: { Fajr: 'İmsak', Dhuhr: 'Öğle', Asr: 'İkindi', Maghrib: 'Akşam', Isha: 'Yatsı' } },
  en: { greeting: 'Peace be upon you, Omar', nextPrayer: 'Next Prayer', prayerLogTitle: 'Prayer Log (One Choice)', mosque: 'Mosque', homeKind: 'Home', alone: 'Alone', qada: 'Makeup', quranTitle: 'Holy Quran (114 Surahs)', selectSheikh: 'Select Reciter', selectSurah: 'Select Surah', qiblaTitle: 'Qibla', tasbihTitle: 'Digital Tasbih', reset: 'Reset', settingsTitle: 'Settings', language: 'App Language', notifications: 'Adhan Notifications', testAdhan: 'Test Adhan Sound', stopAdhan: 'Stop Adhan', statsTitle: 'Log Statistics', homeTab: 'Home', quranTab: 'Quran', qiblaTab: 'Qibla', tasbihTab: 'Tasbih', settingsTab: 'Settings', prayers: { Fajr: 'Fajr', Dhuhr: 'Dhuhr', Asr: 'Asr', Maghrib: 'Maghrib', Isha: 'Isha' } },
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

function parseMinutes(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function formatSec(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function normalizeAngle(deg: number): number { return ((deg % 360) + 360) % 360; }

export default function App() {
  const [lang, setLang] = useState<LangKey>('ar');
  const t = UI_TEXT[lang];
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [cityLabel, setCityLabel] = useState('إسطنبول');
  const [timings, setTimings] = useState<Record<string, string> | null>(null);
  const [hijriDate, setHijriDate] = useState('');
  const [gregorianDate, setGregorianDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [prayerLog, setPrayerLog] = useState<Record<PrayerKey, PrayerKind | null>>(DEFAULT_PRAYER_LOG);
  const [stateLoaded, setStateLoaded] = useState(false);
  const lastSavedRef = useRef<string>('');

  const [surahsMeta, setSurahsMeta] = useState<SurahMeta[]>([]);
  const [surahSearch, setSurahSearch] = useState('');
  const [selectedShaikh, setSelectedShaikh] = useState(SHAIKHS[0]);
  const [sheikhModalVisible, setSheikhModalVisible] = useState(false);
  const [selectedSurahMeta, setSelectedSurahMeta] = useState<SurahMeta>({ number: 1, name: 'سُورَةُ ٱلْفَاتِحَةُ', englishName: 'Al-Fatihah', numberOfAyahs: 7 });
  const [surahModalVisible, setSurahModalVisible] = useState(false);
  const [ayahs, setAyahs] = useState<AyahWithTafsir[]>([]);
  const [loadingSurah, setLoadingSurah] = useState(false);

  const [qiblaAngle, setQiblaAngle] = useState(154);
  const [heading, setHeading] = useState(0);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [dhikrIndex, setDhikrIndex] = useState(0);
  const [tasbihCount, setTasbihCount] = useState(0);
  const [totalHasanat, setTotalHasanat] = useState(0);

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [selectedAdhan, setSelectedAdhan] = useState(ADHAN_VOICES[0]);
  const [audioQueue, setAudioQueue] = useState<string[]>([]);
  const [audioIndex, setAudioIndex] = useState(0);
  const [audioMode, setAudioMode] = useState<'adhan' | 'surah' | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const hasPlayedOnceRef = useRef(false);
  const trimmedUriRef = useRef<string | null>(null);
  const lastSurahTrackRef = useRef<string | null>(null);

  const currentAudioUri = audioQueue[audioIndex] ?? null;
  const player = useAudioPlayer(currentAudioUri ? { uri: currentAudioUri } : null);
  const audioStatus = useAudioPlayerStatus(player);
  const isPlayingAdhan = audioMode === 'adhan' && Boolean(audioStatus?.playing);
  const playingSurah = audioMode === 'surah' && Boolean(audioStatus?.playing);

  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<Country>(COUNTRIES[0]);
  const headingSubRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    (async () => {
      try {
        if (STORAGE_FILE) {
          const info = await FileSystem.getInfoAsync(STORAGE_FILE);
          if (info.exists) {
            const raw = await FileSystem.readAsStringAsync(STORAGE_FILE);
            const saved: PersistedState = JSON.parse(raw);
            if (saved.prayerLog) setPrayerLog({ ...DEFAULT_PRAYER_LOG, ...saved.prayerLog });
            if (typeof saved.totalHasanat === 'number') setTotalHasanat(saved.totalHasanat);
            if (typeof saved.tasbihCount === 'number') setTasbihCount(saved.tasbihCount);
            if (typeof saved.dhikrIndex === 'number') setDhikrIndex(saved.dhikrIndex);
            if (saved.lang) setLang(saved.lang);
            if (saved.cityLabel) setCityLabel(saved.cityLabel);
            if (typeof saved.notificationsEnabled === 'boolean') setNotificationsEnabled(saved.notificationsEnabled);
            if (saved.selectedAdhanId) {
              const found = ADHAN_VOICES.find((v) => v.id === saved.selectedAdhanId);
              if (found) setSelectedAdhan(found);
            }
          }
        }
      } catch {}
      setStateLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!stateLoaded || !STORAGE_FILE) return;
    const payload: PersistedState = {
      prayerLog,
      totalHasanat,
      tasbihCount,
      dhikrIndex,
      lang,
      cityLabel,
      notificationsEnabled,
      selectedAdhanId: selectedAdhan.id,
    };
    const serialized = JSON.stringify(payload);
    if (serialized !== lastSavedRef.current) {
      lastSavedRef.current = serialized;
      FileSystem.writeAsStringAsync(STORAGE_FILE, serialized).catch(() => {});
    }
  }, [stateLoaded, prayerLog, totalHasanat, tasbihCount, dhikrIndex, lang, cityLabel, notificationsEnabled, selectedAdhan]);

  useEffect(() => {
    I18nManager.allowRTL(true);
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'duckOthers' }).catch(() => {});
    loadPrayersAndQibla(41.0082, 28.9784, false);
    fetchSurahsList();
    fetchSurahWithTafsir(1);
    startHeading();
    if (!cameraPermission?.granted) requestCameraPermission();
    return () => { stopAudio(); headingSubRef.current?.remove(); };
  }, []);

  useEffect(() => {
    if (!currentAudioUri) return;
    let cancelled = false;
    hasPlayedOnceRef.current = false;
    const fallbackTimer = setTimeout(() => {
      if (cancelled || hasPlayedOnceRef.current) return;
      if (audioIndex + 1 < audioQueue.length) {
        setAudioIndex((i) => i + 1);
      } else {
        stopAudio();
        if (audioMode === 'adhan') {
          Alert.alert('تنبيه', 'تعذر تشغيل صوت الأذان حالياً، تحقق من الاتصال أو جرّب مؤذناً آخر.');
        }
      }
    }, 6500);
    try {
      player.replace({ uri: currentAudioUri });
      player.play();
    } catch {
      if (!cancelled && audioIndex + 1 < audioQueue.length) {
        setAudioIndex((i) => i + 1);
      } else {
        stopAudio();
      }
    }
    return () => { cancelled = true; clearTimeout(fallbackTimer); };
  }, [currentAudioUri, audioIndex, audioQueue.length]);

  useEffect(() => {
    if (audioStatus?.playing) {
      hasPlayedOnceRef.current = true;
      setAudioLoading(false);
      if (audioMode === 'adhan' && currentAudioUri && trimmedUriRef.current !== currentAudioUri) {
        const offset = selectedAdhan.trimStart || 0;
        trimmedUriRef.current = currentAudioUri;
        if (offset > 0 && (audioStatus?.currentTime ?? 0) < offset - 0.5) {
          try { player.seekTo?.(offset); } catch {}
        }
      }
    }
    if (audioStatus?.didJustFinish && (audioStatus?.duration ?? 0) > 5 && (audioStatus?.currentTime ?? 0) >= (audioStatus?.duration ?? 0) - 2) stopAudio();
  }, [audioStatus?.playing, audioStatus?.didJustFinish, audioStatus?.currentTime, audioStatus?.duration]);

  const pauseAudio = () => { try { player.pause(); } catch {} setAudioLoading(false); };
  const stopAudio = () => {
    try { player.seekTo?.(0); player.pause(); } catch {}
    setAudioQueue([]); setAudioIndex(0); setAudioMode(null); setAudioLoading(false);
    hasPlayedOnceRef.current = false; trimmedUriRef.current = null; lastSurahTrackRef.current = null;
  };

  const fetchSurahsList = async () => { try { const r = await fetch('https://api.alquran.cloud/v1/surah'); const d = await r.json(); if (Array.isArray(d?.data)) setSurahsMeta(d.data); } catch {} };
  const fetchSurahWithTafsir = async (n: number) => {
    setLoadingSurah(true);
    try {
      const r = await fetch(`https://api.alquran.cloud/v1/surah/${n}/editions/quran-uthmani,ar.muyassar`);
      const d = await r.json();
      const q = d?.data?.[0]?.ayahs || []; const tf = d?.data?.[1]?.ayahs || [];
      setAyahs(q.map((a: any, i: number) => ({ numberInSurah: a.numberInSurah, text: a.text, tafsir: tf[i]?.text || '' })));
    } catch { Alert.alert('تنبيه', 'تعذر تحميل السورة أو التفسير.'); } finally { setLoadingSurah(false); }
  };
  const startHeading = async () => {
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.status !== 'granted') return;
      headingSubRef.current = await Location.watchHeadingAsync((d) => {
        const deg = d.trueHeading >= 0 ? d.trueHeading : d.magHeading;
        if (typeof deg === 'number' && !Number.isNaN(deg)) setHeading(normalizeAngle(deg));
      });
    } catch {}
  };
  const loadPrayersAndQibla = async (lat: number, lon: number, useGps: boolean) => {
    setLoading(true);
    try {
      if (useGps) {
        const p = await Location.requestForegroundPermissionsAsync();
        if (p.status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          lat = pos.coords.latitude; lon = pos.coords.longitude;
          const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
          if (geo?.[0]?.subregion || geo?.[0]?.city) setCityLabel(geo[0].subregion || geo[0].city!);
        }
      }
      const r = await fetch(`https://api.aladhan.com/v1/timings?latitude=${lat}&longitude=${lon}&method=13`);
      const d = await r.json();
      if (d?.data?.timings) { setTimings(d.data.timings); schedulePrayerNotifications(d.data.timings); }
      if (d?.data?.date?.hijri) setHijriDate(`${d.data.date.hijri.day} ${d.data.date.hijri.month?.ar || d.data.date.hijri.month?.en} ${d.data.date.hijri.year} هـ`);
      if (d?.data?.date?.gregorian) setGregorianDate(`${d.data.date.gregorian.day}/${d.data.date.gregorian.month?.number}/${d.data.date.gregorian.year} م`);
      const qr = await fetch(`https://api.aladhan.com/v1/qibla/${lat}/${lon}`);
      const qd = await qr.json();
      if (typeof qd?.data?.direction === 'number') setQiblaAngle(Math.round(qd.data.direction));
    } catch { Alert.alert('تنبيه', 'تعذر تحديث المواقيت.'); } finally { setLoading(false); }
  };
  const schedulePrayerNotifications = async (prayerTimes: Record<string, string>) => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!notificationsEnabled) return;
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return;
    for (const key of ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as PrayerKey[]) {
      const raw = prayerTimes[key]; if (!raw) continue;
      const [h, m] = raw.slice(0, 5).split(':').map(Number);
      const triggerDate = new Date(); triggerDate.setHours(h, m, 0, 0);
      if (triggerDate.getTime() <= Date.now()) triggerDate.setDate(triggerDate.getDate() + 1);
      await Notifications.scheduleNotificationAsync({ content: { title: `الله أكبر — حان موعد صلاة ${UI_TEXT.ar.prayers[key]}`, body: 'حي على الصلاة، حي على الفلاح', sound: true }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate } });
    }
  };

  const toggleAdhanTest = () => {
    if (isPlayingAdhan || audioLoading) { stopAudio(); return; }
    stopAudio();
    const backups = ADHAN_VOICES.filter((v) => v.id !== selectedAdhan.id).flatMap((v) => v.urls);
    setAudioMode('adhan');
    setAudioQueue([...selectedAdhan.urls, ...backups]);
    setAudioIndex(0);
    setAudioLoading(true);
  };

  const toggleSurahAudio = () => {
    const surahCode = String(selectedSurahMeta.number).padStart(3, '0');
    const trackKey = `${selectedShaikh.id}:${surahCode}`;
    const urls = selectedShaikh.bases.map((base) => `${base}${surahCode}.mp3`);
    if (audioMode === 'surah' && lastSurahTrackRef.current === trackKey) {
      if (playingSurah || audioLoading) { pauseAudio(); return; }
      try { player.play(); return; } catch {}
    }
    try { player.seekTo?.(0); } catch {}
    lastSurahTrackRef.current = trackKey;
    setAudioMode('surah'); setAudioQueue(urls); setAudioIndex(0); setAudioLoading(true);
  };

  const getNextPrayer = () => {
    if (!timings) return { name: '—', time: '--:--' };
    const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
    for (const k of ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as PrayerKey[]) {
      const m = parseMinutes(timings[k]);
      if (m !== null && m > nowMins) return { name: t.prayers[k], time: timings[k].slice(0, 5) };
    }
    return { name: t.prayers.Fajr, time: (timings.Fajr || '--:--').slice(0, 5) };
  };
  const countKind = (kind: PrayerKind) => Object.values(prayerLog).filter((v) => v === kind).length;
  const nextPrayer = getNextPrayer();
  const arrowRotation = normalizeAngle(qiblaAngle - heading);
  const isAligned = Math.min(arrowRotation, 360 - arrowRotation) <= 8;
  const currentDhikr = ADHKAR[dhikrIndex];
  const progressRatio = Math.min(tasbihCount / currentDhikr.target, 1);
  const filteredSurahs = surahsMeta.filter((s) => s.name.includes(surahSearch.trim()) || s.englishName.toLowerCase().includes(surahSearch.trim().toLowerCase()) || String(s.number) === surahSearch.trim());

  const handleSelectPrayer = (key: PrayerKey, kind: PrayerKind) => {
    const prevKind = prayerLog[key];
    const nextKind = prevKind === kind ? null : kind;
    const prevPoints = prevKind ? PRAYER_HASANAT[prevKind] : 0;
    const nextPoints = nextKind ? PRAYER_HASANAT[nextKind] : 0;
    const delta = nextPoints - prevPoints;

    setPrayerLog((prev) => ({ ...prev, [key]: nextKind }));
    if (delta !== 0) {
      setTotalHasanat((h) => Math.max(0, h + delta));
    }
  };

  return (
    <View style={styles.root}>
      {activeTab === 'home' && (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.hasanatBanner}>
            <View style={styles.hasanatItem}>
              <Text style={styles.hasanatLabel}>الحسنات المحفوظة</Text>
              <Text style={styles.hasanatValue}>{totalHasanat.toLocaleString()}</Text>
            </View>
            <View style={styles.hasanatDivider} />
            <View style={styles.hasanatItem}>
              <Text style={styles.hasanatLabel}>الصلوات المسجلة</Text>
              <Text style={styles.hasanatValue}>{Object.values(prayerLog).filter(Boolean).length} / 5</Text>
            </View>
          </View>

          <View style={styles.headerRow}>
            <View><Text style={styles.greeting}>{t.greeting}</Text><Text style={styles.dateText}>{hijriDate || '—'} • {gregorianDate || '—'}</Text></View>
            <View style={styles.locActions}>
              <TouchableOpacity onPress={() => loadPrayersAndQibla(41.0082, 28.9784, true)} style={styles.iconPill}><Ionicons name="navigate" size={16} color="#0F766E" /></TouchableOpacity>
              <TouchableOpacity onPress={() => setLocationModalVisible(true)} style={styles.locPill}><Ionicons name="location" size={16} color="#0F766E" /><Text style={styles.locPillText}>{cityLabel}</Text></TouchableOpacity>
            </View>
          </View>

          <View style={styles.heroCard}><Text style={styles.heroSub}>{t.nextPrayer}</Text>{loading ? <ActivityIndicator color="#FFF" size="large" style={{ marginVertical: 16 }} /> : <><Text style={styles.heroName}>{nextPrayer.name}</Text><Text style={styles.heroTime}>{nextPrayer.time}</Text></>}</View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.prayerLogTitle}</Text>
            {(Object.keys(prayerLog) as PrayerKey[]).map((key) => (
              <View key={key} style={styles.prayerRow}>
                <Text style={styles.prayerLabel}>{t.prayers[key]}</Text>
                <View style={styles.choicesRow}>
                  {([{ kind: 'mosque', label: t.mosque }, { kind: 'home', label: t.homeKind }, { kind: 'alone', label: t.alone }, { kind: 'qada', label: t.qada, danger: true }] as { kind: PrayerKind; label: string; danger?: boolean }[]).map((opt) => {
                    const active = prayerLog[key] === opt.kind;
                    return (
                      <TouchableOpacity key={opt.kind} onPress={() => handleSelectPrayer(key, opt.kind)} style={[styles.choiceChip, opt.danger && styles.choiceDanger, active && (opt.danger ? styles.choiceDangerActive : styles.choiceActive)]}>
                        <Text style={[styles.choiceText, opt.danger && styles.choiceDangerText, active && styles.choiceTextActive]}>{opt.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {activeTab === 'quran' && (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.pageTitle}>{t.quranTitle}</Text>
          <View style={styles.selectorRow}>
            <TouchableOpacity onPress={() => setSheikhModalVisible(true)} style={styles.selectorBtn}><Text style={styles.selectorLabel}>{t.selectSheikh}</Text><Text style={styles.selectorValue}>{selectedShaikh.name}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setSurahModalVisible(true)} style={styles.selectorBtn}><Text style={styles.selectorLabel}>{t.selectSurah}</Text><Text style={styles.selectorValue}>{selectedSurahMeta.number}. {selectedSurahMeta.name}</Text></TouchableOpacity>
          </View>
          <TouchableOpacity onPress={toggleSurahAudio} style={styles.primaryBtn}>
            <Ionicons name={playingSurah ? 'pause-circle' : 'play-circle'} size={22} color="#FFF" />
            <Text style={styles.primaryBtnText}>{playingSurah ? 'إيقاف مؤقت' : audioLoading && audioMode === 'surah' ? 'جاري التحميل...' : `تشغيل ${selectedSurahMeta.name} — ${selectedShaikh.name}`}</Text>
          </TouchableOpacity>
          {(audioMode === 'surah' || playingSurah) && (
            <View style={styles.seekCard}>
              <View style={styles.seekTimesRow}><Text style={styles.seekTimeText}>{formatSec(audioStatus?.currentTime)}</Text><Text style={styles.seekTimeText}>{formatSec(audioStatus?.duration)}</Text></View>
              <TouchableOpacity activeOpacity={0.9} onPress={(e) => { const dur = audioStatus?.duration || 0; const ratio = Math.min(1, Math.max(0, (e.nativeEvent?.locationX ?? 0) / 280)); if (dur > 0) try { player.seekTo?.(ratio * dur); } catch {} }} style={styles.seekTrack}>
                <View style={[styles.seekFill, { width: `${(audioStatus?.duration || 0) > 0 ? Math.min(100, Math.max(0, ((audioStatus?.currentTime || 0) / (audioStatus?.duration || 1)) * 100)) : 0}%` }]} />
              </TouchableOpacity>
              <View style={styles.seekBtnsRow}>
                <TouchableOpacity onPress={() => { try { player.seekTo?.(Math.max(0, (audioStatus?.currentTime || 0) - 10)); } catch {} }} style={styles.seekStepBtn}><Text style={styles.seekStepText}>-10 ث</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => { const dur = audioStatus?.duration || 0; const next = (audioStatus?.currentTime || 0) + 10; try { player.seekTo?.(dur > 0 ? Math.min(dur, next) : next); } catch {} }} style={styles.seekStepBtn}><Text style={styles.seekStepText}>+10 ث</Text></TouchableOpacity>
                <TouchableOpacity onPress={stopAudio} style={styles.seekResetBtn}><Text style={styles.seekResetText}>إعادة من 0</Text></TouchableOpacity>
              </View>
            </View>
          )}
          {loadingSurah ? <ActivityIndicator color="#0F766E" size="large" style={{ marginTop: 28 }} /> : ayahs.map((ayah) => (
            <View key={ayah.numberInSurah} style={styles.ayahCard}>
              <Text style={styles.ayahText}>{ayah.text} <Text style={styles.ayahNum}>﴿{ayah.numberInSurah}﴾</Text></Text>
              <View style={styles.tafsirBox}><Text style={styles.tafsirLabel}>التفسير الميسر:</Text><Text style={styles.tafsirBody}>{ayah.tafsir}</Text></View>
            </View>
          ))}
        </ScrollView>
      )}

      {activeTab === 'qibla' && (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.pageTitle}>{t.qiblaTitle}</Text>
          <View style={styles.cameraBox}>
            {cameraPermission?.granted ? <CameraView style={StyleSheet.absoluteFillObject} facing="back" /> : <View style={styles.cameraFallback} />}
            <View style={styles.cameraOverlay}>
              <View style={[styles.alignBadge, isAligned && styles.alignBadgeOk]}><Text style={styles.alignText}>{isAligned ? 'مضبوط على القبلة ✓' : 'وجّه السهم نحو القبلة'}</Text></View>
              <View style={[styles.arrowRing, isAligned && styles.arrowRingOk, { transform: [{ rotate: `${arrowRotation}deg` }] }]}><Ionicons name="arrow-up" size={72} color="#FFF" /></View>
              <Text style={styles.qiblaDeg}>{qiblaAngle}° • {cityLabel}</Text>
            </View>
          </View>
          {!cameraPermission?.granted && <TouchableOpacity onPress={requestCameraPermission} style={styles.primaryBtn}><Text style={styles.primaryBtnText}>تفعيل الكاميرا</Text></TouchableOpacity>}
        </ScrollView>
      )}

      {activeTab === 'tasbih' && (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.pageTitle}>{t.tasbihTitle}</Text>
          <View style={styles.hasanatBanner}>
            <View style={styles.hasanatItem}><Text style={styles.hasanatLabel}>الحسنات التقديرية</Text><Text style={styles.hasanatValue}>{totalHasanat.toLocaleString()}</Text></View>
            <View style={styles.hasanatDivider} />
            <View style={styles.hasanatItem}><Text style={styles.hasanatLabel}>الذكر الحالي</Text><Text style={styles.hasanatValue}>{tasbihCount} / {currentDhikr.target}</Text></View>
          </View>
          <View style={styles.tasbihCard}>
            <Text style={styles.dhikrTitle}>{currentDhikr.label}</Text>
            <View style={styles.ringOuter}><View style={styles.ringInner}><Text style={styles.tasbihNum}>{tasbihCount}</Text><Text style={styles.tasbihTarget}>الهدف: {currentDhikr.target}</Text></View></View>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} /></View>
            <View style={styles.tasbihActions}>
              <TouchableOpacity onPress={() => { setTasbihCount((c) => c + 1); setTotalHasanat((h) => h + currentDhikr.hasanatPerCount); }} style={styles.tasbihMainBtn}><Ionicons name="add" size={28} color="#FFF" /><Text style={styles.tasbihMainText}>سبّح</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => setTasbihCount(0)} style={styles.resetBtn}><Text style={styles.resetText}>{t.reset}</Text></TouchableOpacity>
            </View>
            <View style={styles.dhikrChips}>{ADHKAR.map((item, idx) => (<TouchableOpacity key={item.label} onPress={() => { setDhikrIndex(idx); setTasbihCount(0); }} style={[styles.dhikrChip, idx === dhikrIndex && styles.dhikrChipActive]}><Text style={[styles.dhikrChipText, idx === dhikrIndex && styles.dhikrChipTextActive]}>{item.label}</Text></TouchableOpacity>))}</View>
          </View>
        </ScrollView>
      )}

      {activeTab === 'settings' && (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.pageTitle}>{t.settingsTitle}</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.language}</Text>
            <View style={styles.langRow}>{(['ar', 'tr', 'en'] as LangKey[]).map((id) => (<TouchableOpacity key={id} onPress={() => setLang(id)} style={[styles.langBtn, lang === id && styles.langBtnActive]}><Text style={[styles.langBtnText, lang === id && styles.langBtnTextActive]}>{id === 'ar' ? 'العربية' : id === 'tr' ? 'Türkçe' : 'English'}</Text></TouchableOpacity>))}</View>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.notifications}</Text>
            <View style={styles.switchRow}><Text style={styles.rowText}>{t.notifications}</Text><Switch value={notificationsEnabled} onValueChange={(val) => { setNotificationsEnabled(val); if (val && timings) schedulePrayerNotifications(timings); else Notifications.cancelAllScheduledNotificationsAsync(); }} /></View>
            <View style={styles.langRow}>{ADHAN_VOICES.map((voice) => (<TouchableOpacity key={voice.id} onPress={() => { stopAudio(); setSelectedAdhan(voice); }} style={[styles.langBtn, selectedAdhan.id === voice.id && styles.langBtnActive]}><Text style={[styles.langBtnText, selectedAdhan.id === voice.id && styles.langBtnTextActive]}>{voice.label}</Text></TouchableOpacity>))}</View>
            <TouchableOpacity onPress={toggleAdhanTest} style={[styles.primaryBtn, isPlayingAdhan && styles.dangerBtn]}><Ionicons name={isPlayingAdhan ? 'stop' : 'volume-high'} size={20} color="#FFF" /><Text style={styles.primaryBtnText}>{isPlayingAdhan ? t.stopAdhan : audioLoading && audioMode === 'adhan' ? 'جاري تحميل الأذان...' : t.testAdhan}</Text></TouchableOpacity>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.statsTitle}</Text>
            {(['mosque', 'home', 'alone', 'qada'] as PrayerKind[]).map((k) => (<View key={k} style={styles.statRow}><Text>{k === 'mosque' ? t.mosque : k === 'home' ? t.homeKind : k === 'alone' ? t.alone : t.qada}</Text><Text style={styles.statVal}>{countKind(k)}</Text></View>))}
          </View>
        </ScrollView>
      )}

      <Modal visible={sheikhModalVisible} transparent animationType="fade"><View style={styles.modalBg}><View style={styles.modalCard}><Text style={styles.modalTitle}>{t.selectSheikh}</Text>{SHAIKHS.map((s) => (<TouchableOpacity key={s.id} onPress={() => { stopAudio(); setSelectedShaikh(s); setSheikhModalVisible(false); }} style={styles.modalItem}><Text style={styles.modalItemText}>{s.name}</Text>{selectedShaikh.id === s.id && <Ionicons name="checkmark-circle" size={20} color="#0F766E" />}</TouchableOpacity>))}<TouchableOpacity onPress={() => setSheikhModalVisible(false)} style={styles.closeBtn}><Text style={styles.closeBtnText}>إغلاق</Text></TouchableOpacity></View></View></Modal>
      <Modal visible={surahModalVisible} transparent animationType="fade"><View style={styles.modalBg}><View style={[styles.modalCard, { maxHeight: '80%' }]}><Text style={styles.modalTitle}>{t.selectSurah}</Text><TextInput value={surahSearch} onChangeText={setSurahSearch} placeholder="ابحث باسم السورة أو رقمها..." placeholderTextColor="#94A3B8" style={styles.searchInput} /><ScrollView style={{ maxHeight: 360 }}>{filteredSurahs.map((s) => (<TouchableOpacity key={s.number} onPress={() => { stopAudio(); setSelectedSurahMeta(s); fetchSurahWithTafsir(s.number); setSurahModalVisible(false); }} style={styles.modalItem}><Text style={styles.modalItemText}>{s.number}. {s.name} ({s.numberOfAyahs} آية)</Text>{selectedSurahMeta.number === s.number && <Ionicons name="checkmark-circle" size={20} color="#0F766E" />}</TouchableOpacity>))}</ScrollView><TouchableOpacity onPress={() => setSurahModalVisible(false)} style={styles.closeBtn}><Text style={styles.closeBtnText}>إغلاق</Text></TouchableOpacity></View></View></Modal>
      <Modal visible={locationModalVisible} transparent animationType="slide"><View style={styles.modalBg}><View style={styles.modalCard}><Text style={styles.modalTitle}>اختر الدولة والمحافظة</Text><View style={styles.langRow}>{COUNTRIES.map((c) => (<TouchableOpacity key={c.id} onPress={() => setSelectedCountry(c)} style={[styles.langBtn, selectedCountry.id === c.id && styles.langBtnActive]}><Text style={[styles.langBtnText, selectedCountry.id === c.id && styles.langBtnTextActive]}>{c.name[lang]}</Text></TouchableOpacity>))}</View>{selectedCountry.cities.map((city) => (<TouchableOpacity key={city.id} onPress={() => { setCityLabel(city.name); loadPrayersAndQibla(city.lat, city.lon, false); setLocationModalVisible(false); }} style={styles.modalItem}><Text style={styles.modalItemText}>{city.name}</Text><Ionicons name="chevron-back" size={18} color="#0F766E" /></TouchableOpacity>))}<TouchableOpacity onPress={() => setLocationModalVisible(false)} style={styles.closeBtn}><Text style={styles.closeBtnText}>إغلاق</Text></TouchableOpacity></View></View></Modal>

      <View style={styles.dockWrapper}><View style={styles.dock}>{([{ key: 'home', icon: 'home', label: t.homeTab }, { key: 'quran', icon: 'book', label: t.quranTab }, { key: 'qibla', icon: 'compass', label: t.qiblaTab }, { key: 'tasbih', icon: 'radio-button-on', label: t.tasbihTab }, { key: 'settings', icon: 'settings', label: t.settingsTab }] as { key: TabKey; icon: any; label: string }[]).map((tab) => { const active = activeTab === tab.key; return (<TouchableOpacity key={tab.key} onPress={() => setActiveTab(tab.key)} style={[styles.dockItem, active && styles.dockItemActive]}><Ionicons name={tab.icon} size={20} color={active ? '#FFF' : '#64748B'} /><Text style={[styles.dockText, active && styles.dockTextActive]}>{tab.label}</Text></TouchableOpacity>); })}</View></View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F1F5F9', paddingTop: 42, writingDirection: 'rtl' },
  scroll: { padding: 18, paddingBottom: 110 },
  pageTitle: { fontSize: 23, fontWeight: '800', color: '#0F172A', marginBottom: 14, textAlign: 'right' },
  headerRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14, gap: 10 },
  greeting: { fontSize: 20, fontWeight: '800', color: '#0F172A', textAlign: 'right' },
  dateText: { fontSize: 12, color: '#475569', marginTop: 4, textAlign: 'right' },
  locActions: { flexDirection: 'row-reverse', gap: 6, alignItems: 'center' },
  iconPill: { backgroundColor: '#CCFBF1', padding: 8, borderRadius: 14 },
  locPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, backgroundColor: '#CCFBF1', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 14 },
  locPillText: { color: '#0F766E', fontWeight: '700', fontSize: 12 },
  heroCard: { backgroundColor: '#0F766E', borderRadius: 24, padding: 24, alignItems: 'center', marginBottom: 16 },
  heroSub: { color: '#CCFBF1', fontSize: 13, fontWeight: '700' },
  heroName: { color: '#FFF', fontSize: 28, fontWeight: '800', marginTop: 4 },
  heroTime: { color: '#FFF', fontSize: 42, fontWeight: '900', marginTop: 2 },
  card: { backgroundColor: '#FFF', borderRadius: 22, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 12, textAlign: 'right' },
  prayerRow: { marginBottom: 14 },
  prayerLabel: { fontSize: 15, fontWeight: '700', color: '#1E293B', marginBottom: 6, textAlign: 'right' },
  choicesRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  choiceChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, backgroundColor: '#F1F5F9' },
  choiceActive: { backgroundColor: '#0F766E' },
  choiceDanger: { backgroundColor: '#FEF2F2' },
  choiceDangerActive: { backgroundColor: '#DC2626' },
  choiceText: { fontSize: 13, fontWeight: '700', color: '#334155' },
  choiceDangerText: { color: '#DC2626' },
  choiceTextActive: { color: '#FFF' },
  selectorRow: { flexDirection: 'row-reverse', gap: 10, marginBottom: 12 },
  selectorBtn: { flex: 1, backgroundColor: '#FFF', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#CBD5E1' },
  selectorLabel: { fontSize: 11, color: '#64748B', textAlign: 'right' },
  selectorValue: { fontSize: 14, fontWeight: '800', color: '#0F766E', marginTop: 2, textAlign: 'right' },
  primaryBtn: { flexDirection: 'row-reverse', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#0F766E', padding: 14, borderRadius: 16, marginTop: 8 },
  dangerBtn: { backgroundColor: '#DC2626' },
  primaryBtnText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  seekCard: { backgroundColor: '#FFF', borderRadius: 16, padding: 12, marginTop: 10, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  seekTimesRow: { flexDirection: 'row', justifyContent: 'space-between' },
  seekTimeText: { fontSize: 12, fontWeight: '700', color: '#0F766E' },
  seekTrack: { height: 10, backgroundColor: '#E2E8F0', borderRadius: 999, overflow: 'hidden' },
  seekFill: { height: '100%', backgroundColor: '#0F766E' },
  seekBtnsRow: { flexDirection: 'row-reverse', gap: 8, marginTop: 2 },
  seekStepBtn: { flex: 1, backgroundColor: '#F0FDFA', borderWidth: 1, borderColor: '#99F6E4', paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  seekStepText: { color: '#0F766E', fontWeight: '800', fontSize: 12 },
  seekResetBtn: { backgroundColor: '#FEF2F2', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, justifyContent: 'center' },
  seekResetText: { color: '#DC2626', fontWeight: '800', fontSize: 12 },
  ayahCard: { backgroundColor: '#FFF', borderRadius: 18, padding: 16, marginTop: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  ayahText: { fontSize: 21, fontWeight: '700', color: '#0F172A', lineHeight: 38, textAlign: 'right' },
  ayahNum: { color: '#0F766E', fontSize: 16 },
  tafsirBox: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  tafsirLabel: { fontSize: 12, fontWeight: '800', color: '#0F766E', textAlign: 'right' },
  tafsirBody: { fontSize: 13, color: '#475569', marginTop: 4, lineHeight: 22, textAlign: 'right' },
  cameraBox: { height: 430, borderRadius: 24, overflow: 'hidden', backgroundColor: '#0F172A', position: 'relative' },
  cameraFallback: { ...StyleSheet.absoluteFillObject, backgroundColor: '#0F172A' },
  cameraOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: 'transparent' },
  alignBadge: { backgroundColor: 'rgba(15,23,42,0.8)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  alignBadgeOk: { backgroundColor: '#16A34A' },
  alignText: { color: '#FFF', fontWeight: '800' },
  arrowRing: { width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(15,118,110,0.9)', borderWidth: 3, borderColor: '#CCFBF1', alignItems: 'center', justifyContent: 'center' },
  arrowRingOk: { backgroundColor: 'rgba(22,163,74,0.95)', borderColor: '#BBF7D0' },
  qiblaDeg: { color: '#FFF', fontSize: 22, fontWeight: '900' },
  hasanatBanner: { flexDirection: 'row-reverse', backgroundColor: '#0F766E', borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 14, alignItems: 'center' },
  hasanatItem: { flex: 1, alignItems: 'center' },
  hasanatDivider: { width: 1, height: 34, backgroundColor: 'rgba(255,255,255,0.25)' },
  hasanatLabel: { color: '#CCFBF1', fontSize: 12, fontWeight: '700' },
  hasanatValue: { color: '#FFF', fontSize: 20, fontWeight: '900', marginTop: 2 },
  tasbihCard: { backgroundColor: '#FFF', borderRadius: 26, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' },
  dhikrTitle: { fontSize: 18, fontWeight: '800', color: '#0F766E', marginBottom: 18, textAlign: 'center' },
  ringOuter: { width: 170, height: 170, borderRadius: 85, backgroundColor: '#F0FDFA', borderWidth: 6, borderColor: '#0F766E', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  ringInner: { alignItems: 'center' },
  tasbihNum: { fontSize: 44, fontWeight: '900', color: '#0F766E' },
  tasbihTarget: { fontSize: 12, color: '#64748B', marginTop: 2 },
  progressTrack: { width: '100%', height: 8, backgroundColor: '#E2E8F0', borderRadius: 999, overflow: 'hidden', marginBottom: 18 },
  progressFill: { height: '100%', backgroundColor: '#0F766E' },
  tasbihActions: { flexDirection: 'row-reverse', gap: 10, width: '100%', marginBottom: 16 },
  tasbihMainBtn: { flex: 1, flexDirection: 'row-reverse', backgroundColor: '#0F766E', paddingVertical: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tasbihMainText: { color: '#FFF', fontSize: 18, fontWeight: '800' },
  resetBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 18, borderRadius: 16, justifyContent: 'center' },
  resetText: { color: '#334155', fontWeight: '700' },
  dhikrChips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  dhikrChip: { backgroundColor: '#F1F5F9', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  dhikrChipActive: { backgroundColor: '#CCFBF1' },
  dhikrChipText: { fontSize: 12, color: '#334155', fontWeight: '700' },
  dhikrChipTextActive: { color: '#0F766E' },
  langRow: { flexDirection: 'row-reverse', gap: 8, flexWrap: 'wrap', marginBottom: 8 },
  langBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: '#F1F5F9' },
  langBtnActive: { backgroundColor: '#0F766E' },
  langBtnText: { fontWeight: '700', color: '#334155' },
  langBtnTextActive: { color: '#FFF' },
  switchRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  rowText: { fontSize: 15, fontWeight: '700', color: '#1E293B' },
  statRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  statVal: { fontWeight: '800', color: '#0F766E' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#FFF', borderRadius: 22, padding: 20, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A', textAlign: 'center', marginBottom: 6 },
  searchInput: { backgroundColor: '#F1F5F9', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, textAlign: 'right', color: '#0F172A', marginBottom: 4 },
  modalItem: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 12, backgroundColor: '#F8FAFC', marginBottom: 6 },
  modalItemText: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  closeBtn: { marginTop: 6, backgroundColor: '#0F766E', padding: 12, borderRadius: 14, alignItems: 'center' },
  closeBtnText: { color: '#FFF', fontWeight: '800' },
  dockWrapper: { position: 'absolute', left: 12, right: 12, bottom: 14 },
  dock: { flexDirection: 'row-reverse', backgroundColor: '#FFF', borderRadius: 24, padding: 6, borderWidth: 1, borderColor: '#E2E8F0', elevation: 8 },
  dockItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 18, gap: 2 },
  dockItemActive: { backgroundColor: '#0F766E' },
  dockText: { fontSize: 10, fontWeight: '700', color: '#64748B' },
  dockTextActive: { color: '#FFF' },
});
