import { ImageResponse } from 'next/og';
import { siteConfig } from '@/lib/site-config';

export const runtime = 'edge';
export const alt = siteConfig.name;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 50%, #312e81 100%)',
          color: 'white',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ fontSize: 48, fontWeight: 700 }}>{siteConfig.name}</div>
        <div style={{ fontSize: 24, marginTop: 16, opacity: 0.85 }}>{siteConfig.tagline}</div>
        <div style={{ fontSize: 18, marginTop: 32, opacity: 0.7 }}>
          Create hundreds of Meta ads in minutes
        </div>
      </div>
    ),
    { ...size },
  );
}
