import type { ReactNode } from 'react';
import { Activity, BarChart3, Bookmark, Bot, Boxes, BookOpen, Clock, Cpu, FolderOpen, Images, KeyRound, LayoutDashboard, LayoutTemplate, MessageSquareText, Network, ScrollText, ShieldCheck, Sparkles, UsersRound, Webhook } from 'lucide-react';

type NavItem = { to: string; label: string; icon: ReactNode; end?: boolean; badge?: boolean };
type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  { label: '开始', items: [
    { to: '/', label: '概览', icon: <LayoutDashboard size={17} />, end: true },
    { to: '/templates', label: '场景模板', icon: <LayoutTemplate size={17} /> },
  ] },
  { label: '智能体平台', items: [
    { to: '/agents', label: '智能体', icon: <Bot size={17} /> },
    { to: '/sessions', label: '会话', icon: <MessageSquareText size={17} />, badge: true },
    { to: '/bookmarks', label: '收藏回答', icon: <Bookmark size={17} /> },
    { to: '/deployments', label: '部署', icon: <Clock size={17} /> },
  ] },
  { label: '资源', items: [
    { to: '/environments', label: '环境', icon: <Boxes size={17} /> },
    { to: '/files', label: '文件', icon: <FolderOpen size={17} /> },
    { to: '/attachments', label: '图片附件', icon: <Images size={17} /> },
    { to: '/skills', label: '技能', icon: <Sparkles size={17} /> },
    { to: '/api-keys', label: 'API Keys', icon: <KeyRound size={17} /> },
    { to: '/memory', label: '记忆', icon: <ScrollText size={17} /> },
  ] },
  { label: '配置', items: [
    { to: '/workspace', label: '工作区与成员', icon: <UsersRound size={17} /> },
    { to: '/account', label: '账号与安全', icon: <ShieldCheck size={17} /> },
    { to: '/webhooks', label: 'Webhooks', icon: <Webhook size={17} /> },
  ] },
  { label: '可观测性', items: [
    { to: '/architecture', label: '架构透视', icon: <Network size={17} /> },
    { to: '/observability', label: '系统可观测', icon: <Activity size={17} /> },
    { to: '/models', label: '模型', icon: <Cpu size={17} /> },
    { to: '/usage', label: '用量与成本', icon: <BarChart3 size={17} /> },
    { to: '/api-reference', label: 'API 参考', icon: <BookOpen size={17} /> },
  ] },
];

export function crumbsFor(pathname: string): string[] {
  if (pathname === '/') return ['工作区', '概览'];
  if (pathname === '/templates') return ['工作区', '场景模板'];
  if (pathname === '/agents') return ['工作区', '智能体'];
  if (pathname === '/agents/new') return ['智能体', '新建智能体'];
  if (pathname.startsWith('/agents/')) return ['智能体', '编辑智能体'];
  if (pathname === '/sessions') return ['工作区', '会话'];
  if (pathname.startsWith('/sessions/')) return ['会话', '会话详情'];
  if (pathname === '/bookmarks') return ['工作区', '收藏回答'];
  if (pathname.startsWith('/bookmarks/')) return ['收藏回答', '已保存的回答'];
  const map: Record<string, string> = { '/architecture': '架构透视', '/observability': '系统可观测', '/environments': '环境', '/files': '文件', '/attachments': '图片附件', '/skills': '技能', '/memory': '记忆', '/api-keys': 'API Keys', '/deployments': '部署', '/workspace': '工作区与成员', '/account': '账号与安全', '/webhooks': 'Webhooks', '/models': '模型', '/usage': '用量与成本', '/api-reference': 'API 参考' };
  return ['工作区', map[pathname] || '未找到页面'];
}
