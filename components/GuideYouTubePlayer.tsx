import React from 'react';
import { Alert, Linking, Text, TouchableOpacity, View } from 'react-native';
import WebView from 'react-native-webview';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '@/contexts/ThemeContext';
import { applicationId } from 'expo-application';
import { nativeYouTubeRequest } from '@/lib/helpVideos';

export default function GuideYouTubePlayer({ embedUrl, watchUrl }: { embedUrl: string; watchUrl: string }) {
  const focused = useIsFocused();
  const { colors } = useTheme();
  return <View style={{ gap: 10 }}>
    {focused && <WebView source={nativeYouTubeRequest(embedUrl, applicationId || 'mn.tureestei.app')} originWhitelist={['https://www.youtube-nocookie.com','https://www.youtube.com']} allowsFullscreenVideo allowsInlineMediaPlayback mediaPlaybackRequiresUserAction style={{ width: '100%', height: 240, backgroundColor: '#111' }} />}
    <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(watchUrl).catch(() => Alert.alert('YouTube нээгдсэнгүй', 'Холболтоо шалгаад дахин оролдоно уу.'))}><Text style={{ color: colors.primary }}>YouTube дээр нээх ↗</Text></TouchableOpacity>
  </View>;
}
