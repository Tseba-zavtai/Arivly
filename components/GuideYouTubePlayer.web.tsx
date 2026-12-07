import React from 'react';
import { useIsFocused } from '@react-navigation/native';

export default function GuideYouTubePlayer({ embedUrl, watchUrl }: { embedUrl: string; watchUrl: string }) {
  const focused = useIsFocused();
  return <div style={{ display: 'grid', gap: 10 }}>
    {focused && <iframe title="Видео заавар — YouTube" src={embedUrl} referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen style={{ width: '100%', aspectRatio: '16 / 9', minHeight: 200, border: 0, borderRadius: 12 }} />}
    <a href={watchUrl} target="_blank" rel="noopener noreferrer">YouTube дээр нээх ↗</a>
  </div>;
}
