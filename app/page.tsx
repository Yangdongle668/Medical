import { redirect } from 'next/navigation';
import { mustMe, state, tabsOf } from '@/lib/session';
export default async function Page() { const m = await mustMe(); redirect(m.mustChange ? '/account' : '/' + tabsOf(await state())[0]); }
