import type { Role } from './rules.ts';
export type Tab = 'home' | 'tasks' | 'projects' | 'cash' | 'visits' | 'monitor' | 'people' | 'profit' | 'reports' | 'log' | 'accounts' | 'sponsor';
export const NAV: Record<Tab, [string, string]> = {
  home: ['首页', '首页'], tasks: ['待办', '待办'], projects: ['项目', '项目'], cash: ['合同回款', '回款'], visits: ['受试者访视', '访视'], monitor: ['监查问题', '监查'],
  people: ['人员派工', '人员'], profit: ['毛利', '毛利'], reports: ['周报预测', '周报'], log: ['操作记录', '记录'], accounts: ['账号管理', '账号'], sponsor: ['项目进展', '进展'],
};
export const TABS: Record<Role, Tab[]> = {
  boss: ['home', 'projects', 'cash', 'visits', 'tasks', 'monitor', 'people', 'profit', 'reports', 'accounts', 'log'],
  finance: ['cash', 'projects', 'tasks', 'profit'], crc: ['tasks', 'visits', 'projects', 'people'], intern: ['tasks', 'visits', 'projects'],
  cra: ['tasks', 'monitor', 'projects', 'visits'], sponsor: ['sponsor'],
};
