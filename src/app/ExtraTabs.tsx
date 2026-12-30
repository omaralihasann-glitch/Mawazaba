import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, FlatList, Modal,
  ScrollView, ActivityIndicator, TextInput, Vibration,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface SurahMeta {
  number: number;
  name: string;
  englishName: string;
  numberOfAyahs: number;
  revelationType: string;
}

const TASBIH_LIST = [
  'سبحان الله',
  'الحمد لله',
  'لا إله إلا الله',
  'الله أكبر',
  'أستغفر الله',
  'اللهم صلِّ على سيدنا محمد',
];

const TASBIH_STORAGE = '@praythe5_tasbih_v1';

export function QuranTab() {
  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedSurah, setSelectedSurah] = useState<SurahMeta | null>(null);
  const [ayahs, setAyahs] = useState<{ numberInSurah: number; text: string }[]>([]);
  const [loadingText, setLoadingText] = useState(false);
  const [fontSize, setFontSize] = useState(22);

  useEffect(() => {
    (async () => {
      try {
        const cached = await AsyncStorage.getItem('@praythe5_surah_list');
        if (cached) {
          setSurahs(JSON.parse(cached));
          setLoading(false);
          return;
        }
        const res = await fetch('https://api.alquran.cloud/v1/surah');
        const json = await res.json();
        if (Array.isArray(json?.data)) {
          setSurahs(json.data);
          await AsyncStorage.setItem('@praythe5_surah_list', JSON.stringify(json.data));
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  const openSurah = async (surah: SurahMeta) => {
    setSelectedSurah(surah);
    setLoadingText(true);
    setAyahs([]);
    try {
      const key = `@praythe5_surah_${surah.number}`;
      const cached = await AsyncStorage.getItem(key);
      if (cached) {
        setAyahs(JSON.parse(cached));
        setLoadingText(false);
        return;
      }
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${surah.number}/quran-uthmani`);
      const json = await res.json();
      if (Array.isArray(json?.data?.ayahs)) {
        setAyahs(json.data.ayahs);
        await AsyncStorage.setItem(key, JSON.stringify(json.data.ayahs));
      }
    } catch {}
    setLoadingText(false);
  };

  const filtered = surahs.filter(
    (s) => s.name.includes(search.trim()) || s.englishName.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <View style={{ flex: 1 }}>
      <Text style={st.title}>القرآن الكريم</Text>
      <TextInput
        style={st.search}
        placeholder="ابحث عن اسم السورة..."
        value={search}
        onChangeText={setSearch}
      />
      {loading ? (
        <ActivityIndicator color="#0F5132" size="large" style={{ marginTop: 20 }} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.number)}
          scrollEnabled={false}
          renderItem={({ item }) => (
            <TouchableOpacity style={st.surahRow} onPress={() => openSurah(item)}>
              <View style={st.numBadge}>
                <Text style={st.numTxt}>{item.number}</Text>
              </View>
              <View style={{ flex: 1, marginHorizontal: 10 }}>
                <Text style={st.surahName}>{item.name}</Text>
                <Text style={st.surahSub}>{item.numberOfAyahs} آية</Text>
              </View>
              <Text style={st.openArrow}>اقرأ ←</Text>
            </TouchableOpacity>
          )}
        />
      )}

      <Modal visible={!!selectedSurah} animationType="slide">
        <View style={st.readerSafe}>
          <View style={st.readerHeader}>
            <TouchableOpacity onPress={() => setSelectedSurah(null)} style={st.hdrBtn}>
              <Text style={st.hdrBtnTxt}>رجوع</Text>
            </TouchableOpacity>
            <Text style={st.readerTitle}>{selectedSurah?.name}</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity onPress={() => setFontSize((f) => Math.max(16, f - 2))} style={st.hdrBtn}>
                <Text style={st.hdrBtnTxt}>A-</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setFontSize((f) => Math.min(34, f + 2))} style={st.hdrBtn}>
                <Text style={st.hdrBtnTxt}>A+</Text>
              </TouchableOpacity>
            </View>
          </View>
          {loadingText ? (
            <ActivityIndicator color="#0F5132" size="large" style={{ marginTop: 40 }} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
              {selectedSurah?.number !== 1 && selectedSurah?.number !== 9 && (
                <Text style={[st.bismillah, { fontSize }]}>بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</Text>
              )}
              <Text style={[st.ayahBlock, { fontSize, lineHeight: fontSize * 1.9 }]}>
                {ayahs.map((a) => `${a.text} ﴿${a.numberInSurah}﴾ `).join('')}
              </Text>
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

export function TasbihTab() {
  const [dhikrIdx, setDhikrIdx] = useState(0);
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [target, setTarget] = useState(33);

  useEffect(() => {
    AsyncStorage.getItem(TASBIH_STORAGE).then((raw) => {
      if (raw) {
        const p = JSON.parse(raw);
        setTotal(p.total || 0);
      }
    }).catch(() => {});
  }, []);

  const handlePress = () => {
    Vibration.vibrate(25);
    const next = count + 1;
    const nextTotal = total + 1;
    setCount(target > 0 && next > target ? 1 : next);
    setTotal(nextTotal);
    AsyncStorage.setItem(TASBIH_STORAGE, JSON.stringify({ total: nextTotal })).catch(() => {});
  };

  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <Text style={st.title}>المسبحة الإلكترونية</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {TASBIH_LIST.map((item, idx) => (
          <TouchableOpacity
            key={item}
            style={[st.chip, dhikrIdx === idx && st.chipActive]}
            onPress={() => { setDhikrIdx(idx); setCount(0); }}
          >
            <Text style={[st.chipTxt, dhikrIdx === idx && { color: '#FFF' }]}>{item}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={st.targetRow}>
        {[33, 100, 0].map((tVal) => (
          <TouchableOpacity
            key={tVal}
            style={[st.tBtn, target === tVal && st.chipActive]}
            onPress={() => { setTarget(tVal); setCount(0); }}
          >
            <Text style={[st.chipTxt, target === tVal && { color: '#FFF' }]}>
              {tVal === 0 ? 'مفتوح' : `الهدف: ${tVal}`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={st.dhikrCard}>
        <Text style={st.dhikrText}>{TASBIH_LIST[dhikrIdx]}</Text>
        <Text style={st.counterNum}>{count}{target > 0 ? ` / ${target}` : ''}</Text>
        <Text style={st.totalTxt}>المجموع الكلي: {total}</Text>
      </View>

      <TouchableOpacity style={st.bigBead} onPress={handlePress} activeOpacity={0.8}>
        <Text style={st.bigBeadTxt}>سبّح</Text>
      </TouchableOpacity>

      <TouchableOpacity style={st.resetBtn} onPress={() => setCount(0)}>
        <Text style={st.resetTxt}>تصفير العداد الحالي</Text>
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  title: { color: '#0F172A', fontSize: 22, fontWeight: '900', marginBottom: 6, alignSelf: 'flex-start' },
  search: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1',
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10,
  },
  surahRow: {
    backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12, marginBottom: 8,
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0',
  },
  numBadge: {
    width: 34, height: 34, borderRadius: 999, backgroundColor: '#D1FAE5',
    alignItems: 'center', justifyContent: 'center',
  },
  numTxt: { color: '#0F5132', fontWeight: '900', fontSize: 13 },
  surahName: { color: '#0F172A', fontSize: 16, fontWeight: '800' },
  surahSub: { color: '#64748B', fontSize: 12 },
  openArrow: { color: '#0F5132', fontWeight: '800', fontSize: 13 },
  readerSafe: { flex: 1, backgroundColor: '#FFFDF7' },
  readerHeader: {
    backgroundColor: '#0F5132', padding: 14, flexDirection: 'row',
    justifyContent: 'space-between', alignItems: 'center',
  },
  readerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  hdrBtn: { backgroundColor: '#146C43', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  hdrBtnTxt: { color: '#FFFFFF', fontWeight: '800' },
  bismillah: { textAlign: 'center', color: '#0F5132', fontWeight: '800', marginBottom: 16 },
  ayahBlock: { textAlign: 'right', color: '#1E293B', fontWeight: '600' },
  chip: {
    backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 9,
    borderRadius: 14, marginRight: 8, borderWidth: 1, borderColor: '#CBD5E1',
  },
  chipActive: { backgroundColor: '#0F5132', borderColor: '#0F5132' },
  chipTxt: { color: '#1E2937', fontWeight: '700', fontSize: 13 },
  targetRow: { flexDirection: 'row', gap: 8 },
  tBtn: {
    backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1',
  },
  dhikrCard: {
    backgroundColor: '#FFFFFF', width: '100%', borderRadius: 20, padding: 20,
    alignItems: 'center', borderWidth: 1, borderColor: '#D1FAE5', gap: 6,
  },
  dhikrText: { color: '#0F5132', fontSize: 22, fontWeight: '900', textAlign: 'center' },
  counterNum: { color: '#0F172A', fontSize: 36, fontWeight: '900' },
  totalTxt: { color: '#B45309', fontSize: 14, fontWeight: '800' },
  bigBead: {
    width: 150, height: 150, borderRadius: 999, backgroundColor: '#0F5132',
    alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: '#F59E0B',
  },
  bigBeadTxt: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  resetBtn: { backgroundColor: '#E2E8F0', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12 },
  resetTxt: { color: '#334155', fontWeight: '700' },
});
