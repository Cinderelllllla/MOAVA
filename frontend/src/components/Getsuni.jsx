/* 캐릭터 '곗순이' (MOA-49) — 밝은 테마(v9)는 light, 어두운 테마(v9meeting)는 dark 이미지를 쓴다.
   - 테마 버튼을 누르면 store 의 theme 이 바뀌어 바로 다른 그림으로 바뀐다
   - 관리자 화면(/admin/**)에는 넣지 않기로 해서, 그곳에서는 아무것도 그리지 않는다
   - 꾸밈용 그림이라 화면 낭독기는 읽지 않는다(alt="" · aria-hidden) */
import { useLocation } from 'react-router-dom';
import { useAppStore } from '../common/store';

// '../assets/getsuni/light/01_wave.webp' → { light: { wave: url }, dark: { ... } }
const files = import.meta.glob('../assets/getsuni/*/*.webp', { eager: true, import: 'default' });
const IMAGES = { light: {}, dark: {} };
Object.entries(files).forEach(([path, url]) => {
  const m = path.match(/getsuni\/(light|dark)\/\d+_(\w+)\.webp$/);
  if (m) IMAGES[m[1]][m[2]] = url;
});

export const GETSUNI_POSES = ['wave', 'deposit', 'waiting', 'payday', 'settle', 'stay', 'leader', 'checkin'];

export default function Getsuni({ pose = 'wave', size = 96, className = '' }) {
  const theme = useAppStore((s) => s.theme);
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin')) return null;
  const set = IMAGES[theme === 'v9meeting' ? 'dark' : 'light'];
  const src = set[pose] || set.wave;
  if (!src) return null;
  return <img src={src} alt="" aria-hidden="true" width={size} height={size} loading="lazy" decoding="async"
    draggable={false} className={`getsuni ${className}`.trim()} />;
}
