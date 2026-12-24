import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata: Metadata = { title: '临研项目管理' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };
export default ({ children }: { children: React.ReactNode }) => <html lang="zh-CN"><body>{children}<div id="toast" role="status" /></body></html>;
