import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTheme } from '@/contexts/ThemeContext';
import { supabase } from '@/lib/supabase';
import { detectGuideDevice, visibleHelpVideos, guideVideoSource, type GuideDevice, type HelpVideo } from '@/lib/helpVideos';
import GuideYouTubePlayer from '@/components/GuideYouTubePlayer';

function GuidePlayer({ video }: { video: HelpVideo }) {
  const source = guideVideoSource(video.video_url);
  if (!source) return null;
  return source.kind === 'youtube' ? <GuideYouTubePlayer embedUrl={source.embedUrl} watchUrl={source.watchUrl} /> : <FileGuidePlayer video={video} />;
}

function FileGuidePlayer({ video }: { video: HelpVideo }) {
  const player = useVideoPlayer(video.video_url!, instance => { instance.loop = false; });
  const [failed, setFailed] = useState(false);
  useEffect(() => { const listener = player.addListener('statusChange', status => setFailed(status.status === 'error')); return () => listener.remove(); }, [player]);
  useFocusEffect(useCallback(() => () => {
    // The hook can already have released the native player during unmount.
    try { player.pause(); } catch { /* A released player is already stopped. */ }
  }, [player]));
  return <View style={{ gap: 8 }}><VideoView player={player} nativeControls allowsFullscreen style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#111', borderRadius: 12 }} />{failed && <Text accessibilityRole="alert">Видеог тоглуулж чадсангүй. Холболтоо шалгаад өөр заавар сонгох эсвэл дахин нээгээрэй.</Text>}</View>;
}

export default function VideoGuides() {
  const { colors } = useTheme();
  const { category } = useLocalSearchParams<{ category?: string }>();
  const [device, setDevice] = useState<GuideDevice>(() => detectGuideDevice(Platform.OS));
  const [rows, setRows] = useState<HelpVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { if (Platform.OS === 'web' && typeof navigator !== 'undefined') setDevice(detectGuideDevice('web', navigator)); }, []);
  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const result = await supabase.from('help_videos').select('id,title,description,video_url,category,device,sort_order').eq('is_active', true).order('sort_order');
      if (result.error) setError(true); else setRows((result.data ?? []) as HelpVideo[]);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const visible = visibleHelpVideos(rows, device, category === 'pwa' ? 'pwa' : undefined);
  useEffect(() => { setSelected(current => visible.some(row => row.id === current) ? current : visible[0]?.id ?? null); }, [rows, device, category]);
  const video = visible.find(row => row.id === selected);
  return <ScrollView style={{ flex: 1, backgroundColor: colors.backgroundSecondary }} contentContainerStyle={{ padding: 20, gap: 16, width: '100%', maxWidth: 850, alignSelf: 'center' }}>
    <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700' }}>{category === 'pwa' ? 'Нүүр дэлгэцэд нэмэх заавар' : 'Видео заавар'}</Text>
    <Text style={{ color: colors.textSecondary }}>{device === 'ios' ? 'iPhone / iPad' : device === 'android' ? 'Android' : 'Компьютер'} төхөөрөмжид тохирох болон бүх төхөөрөмжийн зааврууд.</Text>
    {loading ? <ActivityIndicator color={colors.primary} /> : error ? <View><Text style={{ color: colors.text }}>Заавруудыг ачаалж чадсангүй.</Text><TouchableOpacity onPress={() => void load()}><Text style={{ color: colors.primary, paddingVertical: 16 }}>Дахин оролдох</Text></TouchableOpacity></View> : !visible.length ? <Text style={{ color: colors.textSecondary }}>Видео заавар удахгүй нэмэгдэнэ.</Text> : <>
      {video && <View style={{ gap: 10 }}><Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{video.title}</Text><GuidePlayer key={video.id + video.video_url} video={video} />{video.description && <Text style={{ color: colors.textSecondary }}>{video.description}</Text>}</View>}
      {visible.map(row => <TouchableOpacity key={row.id} onPress={() => setSelected(row.id)} accessibilityRole="button" accessibilityState={{ selected: row.id === selected }} style={{ padding: 16, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: row.id === selected ? colors.primary : colors.border }}><Text style={{ color: row.id === selected ? colors.primary : colors.text, fontWeight: '600' }}>▶ {row.title}</Text></TouchableOpacity>)}
    </>}
  </ScrollView>;
}
